import { randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  BatchGetCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb'

const COLLECTIONS = ['users', 'projects', 'tasks', 'attachments', 'workspaces', 'bookings', 'notes']
const MAX_TRANSACTION_ITEMS = 100

function emptyState() {
  return Object.fromEntries(COLLECTIONS.map((collection) => [collection, []]))
}

function projectKey(id) {
  return { PK: `PROJECT#${id}`, SK: 'META' }
}

function userKey(id) {
  return { PK: `USER#${id}`, SK: 'PROFILE' }
}

function entityItem(collection, entity) {
  if (collection === 'users') {
    return { ...userKey(entity.id), entityType: 'USER', GSI1PK: 'ALL_USERS', GSI1SK: `USER#${entity.id}`, ...entity }
  }
  if (collection === 'projects') return { ...projectKey(entity.id), entityType: 'PROJECT', ...entity }
  if (collection === 'tasks') return { PK: `PROJECT#${entity.projectId}`, SK: `TASK#${entity.id}`, entityType: 'TASK', ...entity }
  if (collection === 'attachments') return { PK: `PROJECT#${entity.projectId}`, SK: `ATTACHMENT#${entity.taskId}#${entity.id}`, entityType: 'ATTACHMENT', ...entity }
  if (collection === 'notes') return { PK: `PROJECT#${entity.projectId}`, SK: `MEETING#${entity.id}`, entityType: 'MEETING', ...entity }
  if (collection === 'workspaces') return { PK: 'WORKSPACES', SK: `WORKSPACE#${entity.id}`, entityType: 'WORKSPACE', ...entity }
  return { PK: `USER#${entity.userId}`, SK: `BOOKING#${entity.date}#${entity.id}`, entityType: 'BOOKING', ...entity }
}

function membershipItems(project) {
  return [...new Set([project.ownerId, ...(project.members || [])])].map((userId) => ({
    PK: `USER#${userId}`,
    SK: `PROJECT#${project.id}`,
    GSI1PK: `USER#${userId}`,
    GSI1SK: `PROJECT#${project.id}`,
    entityType: 'MEMBERSHIP',
    projectId: project.id,
    userId,
    createdAt: project.createdAt,
  }))
}

function reservationItems(booking) {
  const start = Number(booking.startTime.slice(0, 2)) * 60 + Number(booking.startTime.slice(3, 5))
  const end = Number(booking.endTime.slice(0, 2)) * 60 + Number(booking.endTime.slice(3, 5))
  const items = []
  for (let minute = start; minute < end; minute += 15) {
    const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}${String(minute % 60).padStart(2, '0')}`
    items.push({
      PK: `RESOURCE#${booking.workspaceId}#${booking.date}`,
      SK: `SLOT#${booking.resourceId}#${time}`,
      entityType: 'RESERVATION',
      id: booking.id,
      userId: booking.userId,
      workspaceId: booking.workspaceId,
      type: booking.type,
      resourceId: booking.resourceId,
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      status: booking.status,
    })
  }
  return items
}

function itemKey(item) {
  return `${item.PK}\u0000${item.SK}`
}

function recordsByKey(state) {
  const records = new Map()
  for (const collection of COLLECTIONS) {
    for (const entity of state[collection] || []) {
      if (collection === 'bookings' && entity._reservationOnly) continue
      const item = entityItem(collection, entity)
      records.set(itemKey(item), { collection, entity, item })
      if (collection === 'projects') {
        for (const membership of membershipItems(entity)) {
          records.set(itemKey(membership), { collection: 'memberships', entity: membership, item: membership })
        }
      }
      if (collection === 'bookings' && entity.status !== 'Cancelled') {
        for (const reservation of reservationItems(entity)) {
          records.set(itemKey(reservation), { collection: 'reservations', entity: reservation, item: reservation })
        }
      }
    }
  }
  return records
}

function changed(before, after) {
  return JSON.stringify(before) !== JSON.stringify(after)
}

function conditionFor(oldItem) {
  if (!oldItem) return { ConditionExpression: 'attribute_not_exists(PK)' }
  if (!oldItem.updatedAt) return { ConditionExpression: 'attribute_exists(PK)' }
  return {
    ConditionExpression: 'attribute_exists(PK) AND #updatedAt = :updatedAt',
    ExpressionAttributeNames: { '#updatedAt': 'updatedAt' },
    ExpressionAttributeValues: { ':updatedAt': oldItem.updatedAt },
  }
}

async function* queryPages(client, input) {
  let ExclusiveStartKey
  do {
    const result = await client.send(new QueryCommand({ ...input, ExclusiveStartKey }))
    yield result.Items || []
    ExclusiveStartKey = result.LastEvaluatedKey
  } while (ExclusiveStartKey)
}

function cleanEntity(item) {
  const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, entityType, ...entity } = item
  return entity
}

export class DynamoStore {
  constructor({ client, tableName = process.env.HUB_TABLE_NAME } = {}) {
    if (!tableName) throw new Error('HUB_TABLE_NAME is required when DB_ADAPTER=dynamodb.')
    this.tableName = tableName
    this.client = client || DynamoDBDocumentClient.from(new DynamoDBClient({
      region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION,
    }), { marshallOptions: { removeUndefinedValues: true } })
  }

  async #query(partitionKey, sortPrefix) {
    const items = []
    const query = {
      TableName: this.tableName,
      KeyConditionExpression: sortPrefix ? 'PK = :pk AND begins_with(SK, :sk)' : 'PK = :pk',
      ExpressionAttributeValues: sortPrefix ? { ':pk': partitionKey, ':sk': sortPrefix } : { ':pk': partitionKey },
    }
    for await (const page of queryPages(this.client, query)) items.push(...page)
    return items
  }

  async #batchGet(keys) {
    if (!keys.length) return []
    const output = []
    let remaining = keys
    for (let attempt = 0; remaining.length && attempt < 5; attempt += 1) {
      const result = await this.client.send(new BatchGetCommand({
        RequestItems: { [this.tableName]: { Keys: remaining } },
      }))
      output.push(...(result.Responses?.[this.tableName] || []))
      remaining = result.UnprocessedKeys?.[this.tableName]?.Keys || []
    }
    if (remaining.length) throw new Error('DynamoDB did not process all profile lookups after five attempts.')
    return output
  }

  async readState({ userId, includeWorkspaces = false, resourceScope, bookingId } = {}) {
    if (!userId) throw new Error('A verified user ID is required for DynamoDB state reads.')
    const state = emptyState()
    const [profileResult, userPartition, workspaces] = await Promise.all([
      this.client.send(new GetCommand({ TableName: this.tableName, Key: userKey(userId) })),
      this.#query(`USER#${userId}`, ''),
      includeWorkspaces ? this.#query('WORKSPACES', 'WORKSPACE#') : Promise.resolve([]),
    ])
    const ownBookings = userPartition.filter((item) => item.entityType === 'BOOKING')
    const projectIds = [...new Set(userPartition.filter((item) => item.entityType === 'MEMBERSHIP').map((item) => item.projectId))]
    const projectPartitions = await Promise.all(projectIds.map((id) => this.#query(`PROJECT#${id}`, '')))
    const projectItems = projectPartitions.flat()
    const projects = projectItems.filter((item) => item.entityType === 'PROJECT')
    const tasks = projectItems.filter((item) => item.entityType === 'TASK')
    const attachments = projectItems.filter((item) => item.entityType === 'ATTACHMENT')
    const notes = projectItems.filter((item) => item.entityType === 'MEETING')
    const userIds = new Set([userId, ...projects.flatMap((project) => project.members || []), ...tasks.map((task) => task.assignee)])
    const users = await this.#batchGet([...userIds].filter((id) => id !== userId).map(userKey))

    state.users = [profileResult.Item, ...users].filter(Boolean).map(cleanEntity)
    state.projects = projects.map(cleanEntity)
    state.tasks = tasks.map(cleanEntity)
    state.attachments = attachments.map(cleanEntity)
    state.notes = notes.map(cleanEntity)
    state.bookings = ownBookings.map(cleanEntity)
    state.workspaces = workspaces.map(cleanEntity)

    if (resourceScope) {
      const scopes = new Map()
      scopes.set(`${resourceScope.workspaceId}#${resourceScope.date}`, resourceScope)
      const currentBooking = bookingId && ownBookings.map(cleanEntity).find((booking) => booking.id === bookingId)
      if (currentBooking) scopes.set(`${currentBooking.workspaceId}#${currentBooking.date}`, { workspaceId: currentBooking.workspaceId, date: currentBooking.date })
      const reservations = (await Promise.all([...scopes.values()].map(({ workspaceId, date }) => this.#query(`RESOURCE#${workspaceId}#${date}`, 'SLOT#')))).flat()
      const ownIds = new Set(state.bookings.map((booking) => booking.id))
      state.bookings.push(...reservations.filter((item) => !ownIds.has(item.id)).map((item) => ({ ...cleanEntity(item), _reservationOnly: true })))
    }
    if (state.users.some((user) => user.id === userId && user.role === 'admin')) {
      const allUsers = []
      for await (const page of queryPages(this.client, {
        TableName: this.tableName,
        IndexName: 'GSI1',
        KeyConditionExpression: 'GSI1PK = :pk',
        ExpressionAttributeValues: { ':pk': 'ALL_USERS' },
      })) allUsers.push(...page.filter((item) => item.entityType === 'USER'))
      const existing = new Set(state.users.map((user) => user.id))
      state.users.push(...allUsers.filter((item) => !existing.has(item.id)).map(cleanEntity))
    }
    return state
  }

  async updateState(mutator, context = {}) {
    const before = await this.readState(context)
    const after = structuredClone(before)
    const result = await mutator(after)
    const previous = recordsByKey(before)
    const next = recordsByKey(after)
    const transactions = []

    for (const [key, record] of next) {
      const prior = previous.get(key)
      if (!prior || changed(prior.entity, record.entity)) {
        const condition = conditionFor(prior?.entity)
        transactions.push({ Put: { TableName: this.tableName, Item: record.item, ...condition } })
      }
    }
    for (const [key, record] of previous) {
      if (!next.has(key)) {
        const condition = conditionFor(record.entity)
        transactions.push({ Delete: { TableName: this.tableName, Key: { PK: record.item.PK, SK: record.item.SK }, ...condition } })
      }
    }

    if (!transactions.length) return result
    if (transactions.length > MAX_TRANSACTION_ITEMS) {
      throw new Error(`This change needs ${transactions.length} DynamoDB transaction items; the limit is ${MAX_TRANSACTION_ITEMS}. Reduce the number of related records and retry.`)
    }
    await this.client.send(new TransactWriteCommand({ TransactItems: transactions }))
    return result
  }

  async ensureUserProfile(profile) {
    const result = await this.client.send(new GetCommand({ TableName: this.tableName, Key: userKey(profile.id) }))
    if (result.Item) {
      if (result.Item.role !== profile.role) {
        const updated = { ...result.Item, role: profile.role, updatedAt: profile.updatedAt }
        await this.client.send(new PutCommand({
          TableName: this.tableName,
          Item: updated,
          ConditionExpression: '#updatedAt = :updatedAt',
          ExpressionAttributeNames: { '#updatedAt': 'updatedAt' },
          ExpressionAttributeValues: { ':updatedAt': result.Item.updatedAt },
        }))
        return updated
      }
      return result.Item
    }
    const item = entityItem('users', profile)
    try {
      await this.client.send(new PutCommand({
        TableName: this.tableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(PK)',
      }))
      return profile
    } catch (error) {
      if (error.name !== 'ConditionalCheckFailedException') throw error
      const current = await this.client.send(new GetCommand({ TableName: this.tableName, Key: userKey(profile.id) }))
      if (!current.Item) throw error
      return cleanEntity(current.Item)
    }
  }

  async writeState(state) {
    return this.updateState((current) => {
      for (const collection of COLLECTIONS) current[collection] = state[collection] || []
    }, { userId: state.users?.[0]?.id })
  }

  async resetDatabase() {
    throw new Error('resetDatabase is available only with DB_ADAPTER=json.')
  }
}

export function dynamoEntityItem(collection, entity) {
  return entityItem(collection, entity)
}

export function dynamoReservationItem(booking) {
  return reservationItems(booking)
}

export function dynamoMembershipItems(project) {
  return membershipItems(project)
}

export function newDynamoId(prefix) {
  return `${prefix}_${randomUUID()}`
}

export function dynamoConditionFor(oldItem) {
  return conditionFor(oldItem)
}
