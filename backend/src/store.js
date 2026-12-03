import * as jsonStore from './json-store.js'
import { DynamoStore } from './dynamodb-store.js'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'

let dynamoStore
const ensuredProfiles = new Map()

function adapterName() {
  const configured = process.env.DB_ADAPTER || 'json'
  if (configured !== 'json' && configured !== 'dynamodb') {
    throw new Error(`Unsupported DB_ADAPTER "${configured}". Use "json" or "dynamodb".`)
  }
  return configured
}

async function getDynamoStore() {
  if (!dynamoStore) {
    dynamoStore = new DynamoStore({ client: DynamoDBDocumentClient.from(new DynamoDBClient({
      region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION,
    }), { marshallOptions: { removeUndefinedValues: true } }) })
  }
  return dynamoStore
}

export function newId(prefix) {
  return jsonStore.newId(prefix)
}

export function now() {
  return jsonStore.now()
}

export async function readState(context) {
  return adapterName() === 'json' ? jsonStore.readState() : (await getDynamoStore()).readState(context)
}

export async function writeState(state, context) {
  return adapterName() === 'json' ? jsonStore.writeState(state) : (await getDynamoStore()).writeState(state, context)
}

export async function updateState(mutator, context) {
  return adapterName() === 'json' ? jsonStore.updateState(mutator) : (await getDynamoStore()).updateState(mutator, context)
}

export async function resetDatabase() {
  if (adapterName() !== 'json') {
    throw new Error('resetDatabase is available only with DB_ADAPTER=json.')
  }
  return jsonStore.updateState((state) => {
    for (const key of Object.keys(state)) state[key] = []
  })
}

export async function ensureUserProfile(caller) {
  if (caller.localDemo) return
  const adminIds = new Set((process.env.ADMIN_USER_IDS || '').split(',').map((id) => id.trim()).filter(Boolean))
  const role = adminIds.has(caller.userId) || caller.isAdmin ? 'admin' : 'member'
  if (ensuredProfiles.get(caller.userId) === role) return
  const profile = {
    id: caller.userId,
    name: caller.username || 'New member',
    email: '',
    title: 'Team member',
    role,
    createdAt: now(),
    updatedAt: now(),
  }
  if (adapterName() === 'json') {
    await jsonStore.updateState((state) => {
      const current = state.users.find((user) => user.id === caller.userId)
      if (!current) state.users.push(profile)
      else if (current.role !== profile.role) {
        current.role = profile.role
        current.updatedAt = profile.updatedAt
      }
    })
    ensuredProfiles.set(caller.userId, role)
    return
  }
  const store = await getDynamoStore()
  await store.ensureUserProfile(profile)
  ensuredProfiles.set(caller.userId, role)
}
