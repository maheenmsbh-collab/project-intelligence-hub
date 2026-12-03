import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BatchGetCommand,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb'
import {
  DynamoStore,
  dynamoEntityItem,
  dynamoMembershipItems,
  dynamoReservationItem,
} from '../src/dynamodb-store.js'

class MemoryDynamoClient {
  items = new Map()
  commands = []

  async send(command) {
    this.commands.push(command)
    if (command instanceof GetCommand) return { Item: this.items.get(this.key(command.input.Key)) }
    if (command instanceof BatchGetCommand) {
      const keys = command.input.RequestItems.HubTable.Keys
      return { Responses: { HubTable: keys.map((key) => this.items.get(this.key(key))).filter(Boolean) } }
    }
    if (command instanceof QueryCommand) {
      const { ExpressionAttributeValues: values, IndexName } = command.input
      const items = [...this.items.values()].filter((item) => {
        if (IndexName) return item.GSI1PK === values[':pk']
        return item.PK === values[':pk'] && (values[':sk'] === undefined || item.SK.startsWith(values[':sk']))
      })
      return { Items: items }
    }
    if (command instanceof TransactWriteCommand) {
      const operations = command.input.TransactItems
      for (const operation of operations) {
        const action = operation.Put || operation.Delete
        const key = operation.Put?.Item || action.Key
        const current = this.items.get(this.key(key))
        if (action.ConditionExpression === 'attribute_not_exists(PK)' && current) {
          const error = new Error('Conditional check failed')
          error.name = 'TransactionCanceledException'
          throw error
        }
        if (action.ConditionExpression === 'attribute_exists(PK)' && !current) {
          const error = new Error('Conditional check failed')
          error.name = 'TransactionCanceledException'
          throw error
        }
      }
      for (const operation of operations) {
        if (operation.Put) this.items.set(this.key(operation.Put.Item), operation.Put.Item)
        else if (operation.Delete) this.items.delete(this.key(operation.Delete.Key))
      }
      return {}
    }
    throw new Error(`Unexpected DynamoDB command ${command.constructor.name}.`)
  }

  key(item) {
    return `${item.PK}\u0000${item.SK}`
  }
}

function seed(client, collection, entity) {
  const item = dynamoEntityItem(collection, entity)
  client.items.set(client.key(item), item)
  if (collection === 'projects') {
    for (const membership of dynamoMembershipItems(entity)) client.items.set(client.key(membership), membership)
  }
  if (collection === 'bookings' && entity.status !== 'Cancelled') {
    for (const reservation of dynamoReservationItem(entity)) client.items.set(client.key(reservation), reservation)
  }
}

function fixture(client) {
  seed(client, 'users', { id: 'u1', name: 'User One', email: 'u1@example.test', role: 'member', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' })
  seed(client, 'users', { id: 'u2', name: 'User Two', email: 'u2@example.test', role: 'member', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' })
  seed(client, 'projects', { id: 'p1', ownerId: 'u1', name: 'One project', members: ['u1'], createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' })
  seed(client, 'projects', { id: 'p2', ownerId: 'u2', name: 'Other project', members: ['u2'], createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z' })
  seed(client, 'tasks', { id: 't1', projectId: 'p1', title: 'Private task', assignee: 'u1', updatedAt: '2026-11-01T00:00:00.000Z' })
  seed(client, 'tasks', { id: 't2', projectId: 'p2', title: 'Other task', assignee: 'u2', updatedAt: '2026-11-01T00:00:00.000Z' })
  seed(client, 'workspaces', { id: 'w1', name: 'Foundry', desks: 2, rooms: 1, updatedAt: '2026-11-01T00:00:00.000Z' })
}

test('DynamoDB reads only the caller project partitions and persists targeted changes', async () => {
  const client = new MemoryDynamoClient()
  fixture(client)
  const store = new DynamoStore({ client, tableName: 'HubTable' })

  const state = await store.readState({ userId: 'u1' })
  assert.deepEqual(state.projects.map((project) => project.id), ['p1'])
  assert.deepEqual(state.tasks.map((task) => task.id), ['t1'])
  assert.equal(state.users.some((user) => user.id === 'u2'), false)
  assert.equal(client.commands.some((command) => command.constructor.name.includes('Scan')), false)

  await store.updateState((draft) => {
    draft.projects[0].name = 'Updated project'
    draft.projects[0].updatedAt = '2026-11-02T00:00:00.000Z'
  }, { userId: 'u1' })

  const updated = await store.readState({ userId: 'u1' })
  assert.equal(updated.projects[0].name, 'Updated project')
})

test('DynamoDB stores task attachments in the authorized project partition', async () => {
  const client = new MemoryDynamoClient()
  fixture(client)
  const store = new DynamoStore({ client, tableName: 'HubTable' })
  const attachment = {
    id: 'file_123',
    originalFilename: 'brief.pdf',
    objectKey: 'projects/p1/tasks/t1/file_123',
    contentType: 'application/pdf',
    fileSize: 512,
    uploadedAt: '2026-11-02T00:00:00.000Z',
    userId: 'u1',
    projectId: 'p1',
    taskId: 't1',
  }

  await store.updateState((state) => { state.attachments.push(attachment) }, { userId: 'u1' })
  const saved = await store.readState({ userId: 'u1' })
  assert.deepEqual(saved.attachments, [attachment])
  assert.equal(client.items.has(client.key({
    PK: 'PROJECT#p1',
    SK: 'ATTACHMENT#t1#file_123',
  })), true)
  assert.equal((await store.readState({ userId: 'u2' })).attachments.length, 0)
})

test('DynamoDB booking locks are written atomically and reject a conflicting reservation', async () => {
  const client = new MemoryDynamoClient()
  fixture(client)
  const store = new DynamoStore({ client, tableName: 'HubTable' })
  const booking = {
    id: 'b1',
    userId: 'u1',
    workspaceId: 'w1',
    type: 'Desk',
    resourceId: 'desk-1',
    date: '2026-11-09',
    startTime: '09:00',
    endTime: '12:00',
    status: 'Confirmed',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  }
  await store.updateState((state) => { state.bookings.push(booking) }, {
    userId: 'u1',
    includeWorkspaces: true,
    resourceScope: { workspaceId: 'w1', date: booking.date },
  })

  assert.equal(dynamoReservationItem(booking).every((item) => client.items.has(client.key(item))), true)
  await assert.rejects(() => store.updateState((state) => {
    state.bookings.push({ ...booking, id: 'b2', userId: 'u2' })
  }, {
    userId: 'u2',
    resourceScope: { workspaceId: 'w1', date: booking.date },
  }), { name: 'TransactionCanceledException' })
  assert.equal(client.items.has(client.key({ PK: 'USER#u2', SK: `BOOKING#${booking.date}#b2` })), false)
})
