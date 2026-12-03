import test from 'node:test'
import assert from 'node:assert/strict'
import { handler } from '../src/handlers/api.js'
import { tmpdir } from 'node:os'
import { mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { resetDatabase } from '../src/api.js'

const testDirectory = await mkdtemp(path.join(tmpdir(), 'cloudwork-api-test-'))
process.env.DB_PATH = path.join(testDirectory, 'db.json')
process.env.ALLOW_DEMO_AUTH = 'true'
process.env.NODE_ENV = 'test'

test.after(async () => {
  await rm(testDirectory, { recursive: true, force: true })
})

function request(path, method = 'GET', userId = 'm1', body = undefined) {
  const url = new URL(path, 'http://localhost')
  return handler({
    rawPath: url.pathname,
    rawQueryString: url.searchParams.toString(),
    body,
    headers: userId ? { 'x-demo-user-id': userId } : {},
    requestContext: { http: { method } },
  })
}

function data(response) {
  return JSON.parse(response.body).data
}

test('GET /health returns service status and a timestamp', async () => {
  const response = await request('/health')

  assert.equal(response.statusCode, 200)
  assert.match(response.headers['content-type'], /^application\/json/)

  const body = data(response)
  assert.equal(body.ok, true)
  assert.equal(body.service, 'cloudwork-hub-api')
  assert.doesNotThrow(() => new Date(body.timestamp).toISOString())
})

test('unauthenticated requests are denied and health stays public', async () => {
  const protectedResponse = await request('/projects', 'GET', null)
  const healthResponse = await request('/health', 'GET', null)

  assert.equal(protectedResponse.statusCode, 401)
  assert.deepEqual(data(healthResponse), {
    ok: true,
    service: 'cloudwork-hub-api',
    timestamp: data(healthResponse).timestamp,
  })
})

test('unknown paths return a consistent 404 response', async () => {
  const response = await request('/not-a-route')

  assert.equal(response.statusCode, 404)
  assert.deepEqual(JSON.parse(response.body), {
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found.',
    },
  })
})

test('projects and tasks enforce membership and update analytics', async () => {
  await resetDatabase()
  const outsiderResponse = await request('/projects/p1', 'GET', 'unknown-user')
  assert.equal(outsiderResponse.statusCode, 403)

  const createdProjectResponse = await request('/projects', 'POST', 'm1', JSON.stringify({
    name: 'Local API project',
    description: 'Project CRUD test.',
    start: '2026-11-06',
    deadline: '2026-12-01',
    members: ['m2'],
  }))
  assert.equal(createdProjectResponse.statusCode, 201)
  const project = data(createdProjectResponse)

  const createdTaskResponse = await request(`/projects/${project.id}/tasks`, 'POST', 'm1', JSON.stringify({
    title: 'Verify API state',
    description: 'Create a real persisted task.',
    assignee: 'm2',
    priority: 'High',
    dueDate: '2026-11-20',
    status: 'To Do',
  }))
  assert.equal(createdTaskResponse.statusCode, 201)
  const task = data(createdTaskResponse)
  assert.equal(task.projectId, project.id)

  const completeResponse = await request(`/tasks/${task.id}`, 'PUT', 'm2', JSON.stringify({ status: 'Completed' }))
  assert.equal(completeResponse.statusCode, 200)
  assert.equal(data(completeResponse).status, 'Completed')

  const analyticsResponse = await request('/analytics/dashboard')
  assert.equal(analyticsResponse.statusCode, 200)
  assert.equal(data(analyticsResponse).totalProjects, 5)
  assert.equal(data(analyticsResponse).completedTasks, 3)

  const invalidProjectResponse = await request('/projects', 'POST', 'm1', JSON.stringify({
    name: 'Bad date range',
    start: '2026-12-02',
    deadline: '2026-12-01',
  }))
  assert.equal(invalidProjectResponse.statusCode, 400)
})

test('bookings prevent resource overlap and expose time-aware availability', async () => {
  await resetDatabase()
  const bookingDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const mismatchedResource = await request('/bookings', 'POST', 'm1', JSON.stringify({
    workspaceId: 'w1',
    type: 'Desk',
    resourceId: 'room-1',
    date: bookingDate,
    startTime: '17:00',
    endTime: '18:00',
    people: 1,
  }))
  assert.equal(mismatchedResource.statusCode, 400)

  const existingBooking = await request('/bookings', 'POST', 'm1', JSON.stringify({
    workspaceId: 'w1',
    type: 'Desk',
    resourceId: 'desk-1',
    date: bookingDate,
    startTime: '09:00',
    endTime: '17:00',
    people: 1,
  }))
  assert.equal(existingBooking.statusCode, 201)

  const overlap = await request('/bookings', 'POST', 'm1', JSON.stringify({
    workspaceId: 'w1',
    type: 'Desk',
    resourceId: 'desk-1',
    date: bookingDate,
    startTime: '12:00',
    endTime: '14:00',
    people: 1,
  }))
  assert.equal(overlap.statusCode, 409)

  const freeSlot = await request('/bookings', 'POST', 'm1', JSON.stringify({
    workspaceId: 'w1',
    type: 'Desk',
    resourceId: 'desk-1',
    date: bookingDate,
    startTime: '17:00',
    endTime: '18:00',
    people: 1,
  }))
  assert.equal(freeSlot.statusCode, 201)

  const available = await request(`/workspaces/w1/availability?date=${bookingDate}&type=Desk&startTime=12%3A00&endTime=14%3A00`)
  assert.equal(available.statusCode, 200)
  assert.equal(data(available).availableCount, 17)

  const cancelled = await request(`/bookings/${data(freeSlot).id}`, 'DELETE', 'm1')
  assert.equal(cancelled.statusCode, 200)
  assert.equal(data(cancelled).status, 'Cancelled')

  const nonAdmin = await request('/workspaces', 'POST', 'm2', JSON.stringify({ name: 'Unauthorized' }))
  assert.equal(nonAdmin.statusCode, 403)
})

test('meeting notes link to tasks and support deletion', async () => {
  await resetDatabase()
  const created = await request('/projects/p1/meetings', 'POST', 'm1', JSON.stringify({
    title: 'API test meeting',
    date: '2026-11-06',
    attendees: ['m1', 'm2'],
    summary: 'Reviewed the API.',
    decisions: 'Continue testing.',
    actionItems: ['t1'],
  }))
  assert.equal(created.statusCode, 201)
  const note = data(created)
  assert.deepEqual(note.actionItems, ['t1'])

  const invalid = await request('/projects/p1/meetings', 'POST', 'm1', JSON.stringify({
    title: 'Broken note',
    date: '2026-11-06',
    summary: 'Invalid task reference.',
    actionItems: ['t999'],
  }))
  assert.equal(invalid.statusCode, 400)

  const deleted = await request(`/meetings/${note.id}`, 'DELETE', 'm1')
  assert.equal(deleted.statusCode, 204)
})

test('profile updates, teammate visibility, and admin roles are protected', async () => {
  await resetDatabase()
  const updated = await request('/users/me', 'PUT', 'm1', JSON.stringify({
    name: 'Olivia R.',
    email: 'olivia.changed@orbit.team',
    role: 'Product Designer',
  }))
  assert.equal(updated.statusCode, 200)
  assert.equal(data(updated).role, 'admin')
  assert.equal(data(updated).title, 'Product Designer')

  const invited = await request('/users', 'POST', 'm1', JSON.stringify({
    name: 'Sam Lee',
    email: 'sam@orbit.team',
    role: 'Researcher',
  }))
  assert.equal(invited.statusCode, 201)
  assert.equal(data(invited).role, 'member')

  const unauthorizedInvite = await request('/users', 'POST', 'm2', JSON.stringify({
    name: 'Not allowed',
    email: 'nope@orbit.team',
  }))
  assert.equal(unauthorizedInvite.statusCode, 403)
})

test('CORS allows local origins and rejects unknown origins', async () => {
  const { handler: corsHandler } = await import('../src/handlers/api.js')
  const allowed = await corsHandler({
    rawPath: '/health',
    headers: { origin: 'http://localhost:5173' },
    requestContext: { http: { method: 'OPTIONS' } },
  })
  assert.equal(allowed.statusCode, 204)
  assert.equal(allowed.headers['access-control-allow-origin'], 'http://localhost:5173')

  const rejected = await corsHandler({
    rawPath: '/health',
    headers: { origin: 'https://not-my-app.example' },
    requestContext: { http: { method: 'OPTIONS' } },
  })
  assert.equal(rejected.statusCode, 403)
})

test('local demo identity is refused when demo auth is disabled', async () => {
  await resetDatabase()
  process.env.ALLOW_DEMO_AUTH = 'false'
  try {
    const response = await request('/projects', 'GET', 'm1')
    assert.equal(response.statusCode, 401)
  } finally {
    process.env.ALLOW_DEMO_AUTH = 'true'
  }
})
