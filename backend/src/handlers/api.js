import { handler as apiHandler } from '../api.js'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const localOrigins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173'])
const baseDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function allowedOrigins() {
  const configured = process.env.ALLOWED_ORIGIN
  if (!configured) return localOrigins
  return new Set(configured.split(',').map((origin) => origin.trim()).filter(Boolean))
}

export async function handler(event = {}) {
  const method = event.requestContext?.http?.method || event.httpMethod || 'GET'
  const requestOrigin = Object.entries(event.headers || {}).find(([name]) => name.toLowerCase() === 'origin')?.[1]
  const origins = allowedOrigins()

  if (method === 'OPTIONS') {
    if (!requestOrigin || !origins.has(requestOrigin)) {
      return { statusCode: 403, headers: { 'cache-control': 'no-store' }, body: '' }
    }
    return {
      statusCode: 204,
      headers: {
        'access-control-allow-origin': requestOrigin,
        'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
        'access-control-allow-headers': 'content-type,authorization,x-demo-user-id',
        'access-control-max-age': '600',
        vary: 'Origin',
      },
      body: '',
    }
  }

  const result = await apiHandler(event)
  if (requestOrigin && origins.has(requestOrigin)) {
    result.headers = {
      ...result.headers,
      'access-control-allow-origin': requestOrigin,
      vary: 'Origin',
    }
  }
  return result
}

export async function ensureSeedData() {
  if (process.env.NODE_ENV === 'production' || process.env.DB_SEED === 'false' || process.env.DB_ADAPTER === 'dynamodb') return
  const database = process.env.DB_PATH || path.join(baseDirectory, 'data', 'db.json')
  try {
    await readFile(database, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const { resetDatabase } = await import('../api.js')
    await resetDatabase()
  }
}
