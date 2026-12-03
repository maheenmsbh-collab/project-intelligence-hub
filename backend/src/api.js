import { ensureUserProfile, readState as readStoredState, updateState as updateStoredState, newId, now } from './store.js'
import { seedState } from './data/seed.js'
import { authenticateRequest } from './auth.js'
import * as defaultAttachmentStorage from './attachment-storage.js'

const projectStatuses = new Set(['On track', 'At risk', 'Planning', 'Completed'])
const taskStatuses = new Set(['To Do', 'In Progress', 'Completed'])
const priorities = new Set(['Low', 'Medium', 'High'])
const bookingTypes = new Set(['Desk', 'Meeting room'])
const bookingStatuses = new Set(['Confirmed', 'Pending', 'Completed', 'Cancelled'])
const attachmentTypes = new Map([
  ['.pdf', 'application/pdf'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
])
const maxAttachmentSize = 5 * 1024 * 1024
const pdfSignature = Buffer.from('%PDF-')
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const jpegSignature = Buffer.from([0xff, 0xd8, 0xff])
const idPattern = /^[a-zA-Z0-9_-]{1,100}$/

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function assert(condition, status, code, message) {
  if (!condition) throw new HttpError(status, code, message)
}

function validId(value, label) {
  assert(typeof value === 'string' && idPattern.test(value), 400, 'INVALID_ID', `${label} is invalid.`)
  return value
}

function cleanText(value, label, { required = false, max = 2000 } = {}) {
  if (value === undefined && !required) return undefined
  assert(typeof value === 'string', 400, 'INVALID_INPUT', `${label} must be a string.`)
  const cleaned = value.trim()
  assert(!required || cleaned.length > 0, 400, 'INVALID_INPUT', `${label} is required.`)
  assert(cleaned.length <= max, 400, 'INVALID_INPUT', `${label} must be ${max} characters or fewer.`)
  return cleaned
}

function enumValue(value, allowed, label, required = false) {
  if (value === undefined && !required) return undefined
  assert(allowed.has(value), 400, 'INVALID_INPUT', `${label} is not valid.`)
  return value
}

function parseDate(value, label) {
  assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), 400, 'INVALID_INPUT', `${label} must use YYYY-MM-DD format.`)
  const parsed = new Date(`${value}T00:00:00.000Z`)
  assert(Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value, 400, 'INVALID_INPUT', `${label} is not a real calendar date.`)
  return value
}

function requireBody(event) {
  if (event.body && typeof event.body === 'object') return event.body
  try {
    return JSON.parse(event.body || '{}')
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must contain valid JSON.')
  }
}

function projectForUser(state, projectId, userId) {
  const project = state.projects.find((item) => item.id === projectId)
  assert(project, 404, 'NOT_FOUND', 'Project not found.')
  assert(project.ownerId === userId || project.members.includes(userId), 403, 'FORBIDDEN', 'You do not have access to this project.')
  return project
}

function taskForUser(state, projectId, taskId, userId) {
  projectForUser(state, projectId, userId)
  const task = state.tasks.find((item) => item.id === taskId && item.projectId === projectId)
  assert(task, 404, 'NOT_FOUND', 'Task not found in this project.')
  return task
}

function attachmentFilename(value) {
  const filename = cleanText(value, 'Filename', { required: true, max: 255 })
  assert(!/[\\/\u0000-\u001f\u007f]/.test(filename), 400, 'INVALID_INPUT', 'Filename must not contain path separators or control characters.')
  return filename
}

function validateAttachmentDetails(filenameValue, contentType, fileSize) {
  const filename = attachmentFilename(filenameValue)
  const extension = filename.slice(filename.lastIndexOf('.')).toLowerCase()
  assert(attachmentTypes.get(extension) === contentType, 400, 'INVALID_INPUT', 'Choose a PDF, PNG, JPG, or JPEG file with a matching file type.')
  assert(Number.isInteger(fileSize) && fileSize > 0 && fileSize <= maxAttachmentSize, 400, 'INVALID_INPUT', 'File size must be greater than zero and no more than 5 MB.')
  return filename
}

function validateAttachmentSignature(filename, signatureBytes) {
  assert(signatureBytes instanceof Uint8Array, 400, 'INVALID_FILE_CONTENT', 'The uploaded file content could not be validated.')
  const bytes = Buffer.from(signatureBytes)
  const extension = filename.slice(filename.lastIndexOf('.')).toLowerCase()
  const matches = extension === '.pdf'
    ? bytes.subarray(0, 1024).includes(pdfSignature)
    : extension === '.png'
      ? bytes.subarray(0, pngSignature.length).equals(pngSignature)
      : extension === '.jpg' || extension === '.jpeg'
        ? bytes.subarray(0, jpegSignature.length).equals(jpegSignature)
        : false
  assert(matches, 400, 'INVALID_FILE_CONTENT', 'The file contents do not match the selected PDF, PNG, or JPEG format.')
}

function requireAdmin(state, userId, caller) {
  if (process.env.DB_ADAPTER === 'dynamodb') {
    const adminIds = new Set((process.env.ADMIN_USER_IDS || '').split(',').map((id) => id.trim()).filter(Boolean))
    assert(caller.isAdmin || adminIds.has(userId), 403, 'FORBIDDEN', 'Administrator access is required.')
    return
  }
  const user = state.users.find((item) => item.id === userId)
  assert(user?.role === 'admin', 403, 'FORBIDDEN', 'Administrator access is required.')
}

function timestamped(item, existing) {
  return { ...existing, ...item, createdAt: existing?.createdAt || now(), updatedAt: now() }
}

function resourceAvailable(state, booking, excludeId) {
  return !state.bookings.some((existing) => (
    existing.id !== excludeId &&
    existing.status !== 'Cancelled' &&
    existing.workspaceId === booking.workspaceId &&
    existing.date === booking.date &&
    existing.type === booking.type &&
    existing.resourceId === booking.resourceId &&
    existing.startTime < booking.endTime &&
    booking.startTime < existing.endTime
  ))
}

function updateProjectProgress(state, projectId) {
  const projectTasks = state.tasks.filter((task) => task.projectId === projectId)
  const project = state.projects.find((item) => item.id === projectId)
  if (project && projectTasks.length) {
    project.progress = Math.round((projectTasks.filter((task) => task.status === 'Completed').length / projectTasks.length) * 100)
    project.updatedAt = now()
  }
}

function validateBooking(input, existing = {}) {
  const booking = {
    workspaceId: validId(input.workspaceId ?? existing.workspaceId, 'Workspace ID'),
    type: enumValue(input.type ?? existing.type, bookingTypes, 'Booking type', true),
    resourceId: cleanText(input.resourceId ?? existing.resourceId, 'Resource ID', { required: true, max: 100 }),
    date: parseDate(input.date ?? existing.date, 'Booking date'),
    startTime: input.startTime ?? existing.startTime,
    endTime: input.endTime ?? existing.endTime,
    people: input.people ?? existing.people,
    status: enumValue(input.status ?? existing.status ?? 'Confirmed', bookingStatuses, 'Booking status'),
  }
  const resourcePrefix = booking.type === 'Desk' ? 'desk' : 'room'
  assert(new RegExp(`^${resourcePrefix}-\\d+$`).test(booking.resourceId), 400, 'INVALID_INPUT', `Resource ID must identify a ${booking.type.toLowerCase()}.`)
  assert(typeof booking.startTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(booking.startTime), 400, 'INVALID_INPUT', 'Start time must use HH:MM format.')
  assert(typeof booking.endTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(booking.endTime), 400, 'INVALID_INPUT', 'End time must use HH:MM format.')
  assert(booking.startTime < booking.endTime, 400, 'INVALID_INPUT', 'End time must be later than start time.')
  assert([booking.startTime, booking.endTime].every((time) => Number(time.slice(3, 5)) % 15 === 0), 400, 'INVALID_INPUT', 'Booking times must align to 15-minute intervals.')
  assert(Number.isInteger(booking.people) && booking.people >= 1 && booking.people <= 20, 400, 'INVALID_INPUT', 'People must be a whole number from 1 to 20.')
  return booking
}

function enrichProjects(state, items) {
  return items.map((project) => ({
    ...project,
    members: project.members.filter((id) => state.users.some((user) => user.id === id)),
  }))
}

function routeMatch(path, expression) {
  return path.match(expression)
}

async function handleRequest(event, { attachmentStorage = defaultAttachmentStorage } = {}) {
  const method = event.requestContext?.http?.method || event.httpMethod || 'GET'
  let path = event.rawPath || event.path || '/'
  const stage = event.requestContext?.stage
  if (stage && stage !== '$default' && (path === `/${stage}` || path.startsWith(`/${stage}/`))) {
    path = path.slice(stage.length + 1) || '/'
  }
  path = path.replace(/\/+$/, '') || '/'
  const query = event.queryStringParameters || event.rawQueryString
    ? event.queryStringParameters || Object.fromEntries(new URLSearchParams(event.rawQueryString))
    : {}

  if (path === '/health' && method === 'GET') {
    return { status: 200, data: { ok: true, service: 'cloudwork-hub-api', timestamp: now() } }
  }
  if (path === '/health') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Use GET for this endpoint.')

  const caller = await authenticateRequest(event)
  const { userId } = caller
  validId(userId, 'User ID')
  if (!caller.localDemo) await ensureUserProfile(caller)
  const body = method === 'GET' || method === 'DELETE' ? {} : requireBody(event)
  const availabilityMatch = path.match(/^\/workspaces\/([^/]+)\/availability$/)
  const bookingMatch = path.match(/^\/bookings\/([^/]+)$/)
  const resourceScope = availabilityMatch
    ? { workspaceId: availabilityMatch[1], date: query.date }
    : body.workspaceId && body.date
      ? { workspaceId: body.workspaceId, date: body.date }
      : undefined
  const storeContext = {
    userId,
    includeWorkspaces: path.startsWith('/workspaces') || path === '/bookings' || path.startsWith('/bookings/'),
    resourceScope,
    bookingId: bookingMatch?.[1],
  }
  const readState = () => readStoredState(storeContext)
  const updateState = (mutator) => updateStoredState(mutator, storeContext)

  const attachmentsRoute = routeMatch(path, /^\/projects\/([^/]+)\/tasks\/([^/]+)\/attachments(?:\/([^/]+)(?:\/([^/]+))?)?$/)
  if (attachmentsRoute) {
    const projectId = validId(attachmentsRoute[1], 'Project ID')
    const taskId = validId(attachmentsRoute[2], 'Task ID')
    const attachmentId = attachmentsRoute[3]
    const action = attachmentsRoute[4]

    if (!attachmentId && method === 'GET') {
      const state = await readState()
      taskForUser(state, projectId, taskId, userId)
      return {
        status: 200,
        data: state.attachments
          .filter((attachment) => attachment.projectId === projectId && attachment.taskId === taskId)
          .sort((left, right) => right.uploadedAt.localeCompare(left.uploadedAt))
          .map(({ objectKey, ...attachment }) => attachment),
      }
    }

    if (attachmentId === 'upload-url' && method === 'POST' && !action) {
      const filename = validateAttachmentDetails(body.filename, body.contentType, body.fileSize)
      const state = await readState()
      taskForUser(state, projectId, taskId, userId)
      const id = newId('file')
      const objectKey = `pending/projects/${projectId}/tasks/${taskId}/${userId}/${id}`
      const filenameMetadata = Buffer.from(filename, 'utf8').toString('base64url')
      const signed = await attachmentStorage.createUploadUrl({
        objectKey,
        contentType: body.contentType,
        fileSize: body.fileSize,
        filenameMetadata,
      })
      return { status: 200, data: { id, ...signed } }
    }

    if (!attachmentId && method === 'POST' && !action) {
      const id = validId(body.fileId, 'File ID')
      const state = await readState()
      taskForUser(state, projectId, taskId, userId)
      const existing = state.attachments.find((attachment) => attachment.id === id)
      assert(!existing, 409, 'ATTACHMENT_ALREADY_CONFIRMED', 'This attachment has already been confirmed.')
      const pendingObjectKey = `pending/projects/${projectId}/tasks/${taskId}/${userId}/${id}`
      const objectKey = `projects/${projectId}/tasks/${taskId}/${userId}/${id}/${newId('object')}`
      let uploaded
      try {
        uploaded = await attachmentStorage.getUploadedObject(pendingObjectKey)
      } catch (error) {
        if (error.$metadata?.httpStatusCode === 404 || error.name === 'NotFound' || error.name === 'NoSuchKey') {
          throw new HttpError(409, 'UPLOAD_NOT_FOUND', 'The uploaded file was not found. The upload link may have expired; try uploading again.')
        }
        throw error
      }
      const filenameEncoded = uploaded.filenameMetadata
      assert(typeof filenameEncoded === 'string' && filenameEncoded.length <= 1024, 400, 'INVALID_UPLOAD', 'The uploaded file is missing valid filename metadata.')
      const filename = Buffer.from(filenameEncoded, 'base64url').toString('utf8')
      assert(Buffer.from(filename, 'utf8').toString('base64url') === filenameEncoded, 400, 'INVALID_UPLOAD', 'The uploaded file has invalid filename metadata.')
      const fileSize = uploaded.fileSize
      const contentType = uploaded.contentType
      const originalFilename = validateAttachmentDetails(filename, contentType, fileSize)
      validateAttachmentSignature(originalFilename, uploaded.signatureBytes)
      await attachmentStorage.promoteUploadedObject({ sourceKey: pendingObjectKey, destinationKey: objectKey })
      const attachment = {
        id,
        originalFilename,
        objectKey,
        contentType,
        fileSize,
        uploadedAt: now(),
        userId,
        projectId,
        taskId,
      }
      let result
      try {
        result = await updateState((current) => {
          taskForUser(current, projectId, taskId, userId)
          assert(!current.attachments.some((item) => item.id === id), 409, 'ATTACHMENT_ALREADY_CONFIRMED', 'This attachment has already been confirmed.')
          current.attachments.push(attachment)
          return { status: 201, data: { ...attachment, objectKey: undefined } }
        })
      } catch (error) {
        if (error instanceof HttpError || error.name === 'TransactionCanceledException' || error.name === 'ConditionalCheckFailedException') {
          try {
            await attachmentStorage.deleteObject(objectKey)
          } catch (cleanupError) {
            console.error('Unable to remove an unrecorded task attachment object:', cleanupError)
          }
        } else if (!(error instanceof HttpError)) {
          console.error('Task attachment confirmation failed after promotion; the object was retained to avoid deleting a possibly committed attachment:', error)
        }
        throw error
      }

      try {
        await attachmentStorage.deleteObject(pendingObjectKey)
      } catch (cleanupError) {
        console.error('Unable to remove a promoted task attachment staging object; lifecycle expiration will clean it up:', cleanupError)
      }
      return result
    }

    if (attachmentId && action === 'download-url' && method === 'GET') {
      const id = validId(attachmentId, 'File ID')
      const state = await readState()
      taskForUser(state, projectId, taskId, userId)
      const attachment = state.attachments.find((item) =>
        item.id === id && item.projectId === projectId && item.taskId === taskId)
      assert(attachment, 404, 'NOT_FOUND', 'Attachment not found.')
      const downloadUrl = await attachmentStorage.createDownloadUrl({
        objectKey: attachment.objectKey,
        filename: attachment.originalFilename,
      })
      return { status: 200, data: { downloadUrl, expiresIn: 300 } }
    }

    throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
  }

  if (path === '/users/me' && method === 'GET') {
    const state = await readState()
    const user = state.users.find((item) => item.id === userId)
    assert(user, 404, 'NOT_FOUND', 'User profile not found.')
    return { status: 200, data: user }
  }

  if (path === '/users/me') {
    return updateState((state) => {
      const user = state.users.find((item) => item.id === userId)
      assert(user, 404, 'NOT_FOUND', 'User profile not found.')
      if (method === 'PUT') {
        const name = cleanText(body.name, 'Name', { required: true, max: 100 })
        const email = cleanText(body.email, 'Email', { required: true, max: 254 }).toLowerCase()
        assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'INVALID_INPUT', 'Email address is invalid.')
        assert(!state.users.some((item) => item.id !== userId && item.email.toLowerCase() === email), 409, 'EMAIL_IN_USE', 'That email address is already associated with another account.')
        const title = cleanText(body.role ?? user.title ?? 'Team member', 'Role', { required: true, max: 80 })
        Object.assign(user, { name, email, title, updatedAt: now() })
        return { status: 200, data: user }
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    })
  }

  if (path === '/users') {
    if (method === 'GET') {
      const state = await readState()
      const projectIds = new Set(state.projects.filter((project) => project.ownerId === userId || project.members.includes(userId)).map((project) => project.id))
      const teammateIds = new Set(state.projects.filter((project) => projectIds.has(project.id)).flatMap((project) => project.members))
      const currentUser = state.users.find((user) => user.id === userId)
      const isAdmin = process.env.DB_ADAPTER === 'dynamodb' ? caller.isAdmin : currentUser?.role === 'admin'
      const visibleUsers = isAdmin
        ? state.users
        : state.users.filter((user) => teammateIds.has(user.id))
      if (currentUser && !visibleUsers.some((user) => user.id === userId)) visibleUsers.unshift(currentUser)
      return { status: 200, data: visibleUsers.map((user) => ({
        ...user,
        assignedProjects: state.projects.filter((project) => projectIds.has(project.id) && project.members.includes(user.id)).map((project) => project.id),
        assignedTasks: state.tasks.filter((task) => projectIds.has(task.projectId) && task.assignee === user.id).length,
      })) }
    }
    if (method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    assert(process.env.DB_ADAPTER !== 'dynamodb', 501, 'INVITATION_NOT_CONFIGURED', 'Cloud invitations require Cognito user provisioning. Ask users to register, then add them to projects.')
    return updateState((state) => {
      requireAdmin(state, userId, caller)
      const name = cleanText(body.name, 'Name', { required: true, max: 100 })
      const email = cleanText(body.email, 'Email', { required: true, max: 254 }).toLowerCase()
      assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'INVALID_INPUT', 'Email address is invalid.')
      assert(!state.users.some((user) => user.email.toLowerCase() === email), 409, 'EMAIL_IN_USE', 'That email address is already associated with another account.')
      const title = cleanText(body.role ?? 'Team member', 'Role', { required: true, max: 80 })
      const member = timestamped({ id: newId('u'), name, email, title, role: 'member' })
      state.users.push(member)
      return { status: 201, data: member }
    })
  }

  if (path === '/workspaces' && method === 'GET') {
    const state = await readState()
    const maxPrice = query.maxPrice === undefined ? undefined : Number(query.maxPrice)
    assert(maxPrice === undefined || (Number.isFinite(maxPrice) && maxPrice >= 0), 400, 'INVALID_INPUT', 'Maximum price must be a non-negative number.')
    const workspaces = state.workspaces.filter((workspace) => {
      const location = query.location
      const type = query.type
      return (!location || workspace.location.toLowerCase().includes(String(location).toLowerCase())) &&
        (!type || workspace.type === type) &&
        (maxPrice === undefined || workspace.price <= maxPrice)
    })
    return { status: 200, data: workspaces }
  }

  if (path === '/workspaces') {
    return updateState((state) => {
      requireAdmin(state, userId, caller)
      if (method === 'POST') {
        const workspace = {
          id: newId('w'),
          name: cleanText(body.name, 'Name', { required: true, max: 120 }),
          location: cleanText(body.location, 'Location', { required: true, max: 200 }),
          type: cleanText(body.type, 'Type', { required: true, max: 60 }),
          desks: Number(body.desks ?? 0),
          rooms: Number(body.rooms ?? 0),
          price: Number(body.price ?? 0),
          unit: cleanText(body.unit ?? 'day', 'Price unit', { required: true, max: 20 }),
          image: cleanText(body.image ?? '', 'Image URL', { max: 2000 }),
          facilities: Array.isArray(body.facilities) ? body.facilities : [],
          description: cleanText(body.description ?? '', 'Description', { max: 2000 }),
          ownerId: userId,
        }
        assert(workspace.image === '' || /^https:\/\//i.test(workspace.image), 400, 'INVALID_INPUT', 'Image URL must use HTTPS.')
        assert(Number.isInteger(workspace.desks) && workspace.desks >= 0 && Number.isInteger(workspace.rooms) && workspace.rooms >= 0 && Number.isFinite(workspace.price) && workspace.price >= 0, 400, 'INVALID_INPUT', 'Desk count, room count, and price must be non-negative numbers.')
        assert(Array.isArray(workspace.facilities) && workspace.facilities.every((facility) => typeof facility === 'string' && facility.length <= 80), 400, 'INVALID_INPUT', 'Facilities must be a list of short text values.')
        const saved = timestamped(workspace)
        state.workspaces.unshift(saved)
        return { status: 201, data: saved }
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    })
  }

  const availability = routeMatch(path, /^\/workspaces\/([^/]+)\/availability$/)
  if (availability && method === 'GET') {
    const workspaceId = validId(availability[1], 'Workspace ID')
    const date = parseDate(query.date, 'Availability date')
    const type = enumValue(query.type, bookingTypes, 'Booking type', true)
    const startTime = query.startTime || '00:00'
    const endTime = query.endTime || '23:59'
    assert(/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) && /^([01]\d|2[0-3]):[0-5]\d$/.test(endTime) && startTime < endTime, 400, 'INVALID_INPUT', 'Availability time range is invalid.')
    const state = await readState()
    const workspace = state.workspaces.find((item) => item.id === workspaceId)
    assert(workspace, 404, 'NOT_FOUND', 'Workspace not found.')
    const capacity = type === 'Desk' ? workspace.desks : workspace.rooms
    const active = state.bookings.filter((booking) => booking.workspaceId === workspaceId && booking.date === date && booking.type === type && booking.status !== 'Cancelled' && booking.startTime < endTime && startTime < booking.endTime)
    const resources = Array.from({ length: capacity }, (_, index) => `${type === 'Desk' ? 'desk' : 'room'}-${index + 1}`)
    const unavailable = new Set(active.map((booking) => booking.resourceId))
    return { status: 200, data: { workspaceId, date, type, availableCount: Math.max(0, capacity - unavailable.size), availableResources: resources.filter((resource) => !unavailable.has(resource)) } }
  }

  const workspaceMatch = routeMatch(path, /^\/workspaces\/([^/]+)$/)
  if (workspaceMatch) {
    const workspaceId = validId(workspaceMatch[1], 'Workspace ID')
    if (method === 'GET') {
      const state = await readState()
      const workspace = state.workspaces.find((item) => item.id === workspaceId)
      assert(workspace, 404, 'NOT_FOUND', 'Workspace not found.')
      return { status: 200, data: workspace }
    }
    return updateState((state) => {
      const index = state.workspaces.findIndex((item) => item.id === workspaceId)
      assert(index >= 0, 404, 'NOT_FOUND', 'Workspace not found.')
      requireAdmin(state, userId, caller)
      if (method === 'DELETE') {
        state.workspaces.splice(index, 1)
        return { status: 204 }
      }
      if (method === 'PUT') {
        const existing = state.workspaces[index]
        const merged = { ...existing, ...body }
        const desks = Number(merged.desks)
        const rooms = Number(merged.rooms)
        const price = Number(merged.price)
        assert(Number.isInteger(desks) && desks >= 0 && Number.isInteger(rooms) && rooms >= 0 && Number.isFinite(price) && price >= 0, 400, 'INVALID_INPUT', 'Desk count, room count, and price must be non-negative numbers.')
        if (body.facilities !== undefined) assert(Array.isArray(body.facilities) && body.facilities.every((facility) => typeof facility === 'string' && facility.length <= 80), 400, 'INVALID_INPUT', 'Facilities must be a list of short text values.')
        assert(merged.image === undefined || merged.image === '' || /^https:\/\//i.test(merged.image), 400, 'INVALID_INPUT', 'Image URL must use HTTPS.')
        Object.assign(existing, {
          name: cleanText(merged.name, 'Name', { required: true, max: 120 }),
          location: cleanText(merged.location, 'Location', { required: true, max: 200 }),
          type: cleanText(merged.type, 'Type', { required: true, max: 60 }),
          image: cleanText(merged.image ?? '', 'Image URL', { max: 2000 }),
          description: cleanText(merged.description ?? '', 'Description', { max: 2000 }),
          facilities: merged.facilities ?? [],
          unit: cleanText(merged.unit ?? 'day', 'Price unit', { required: true, max: 20 }),
          desks,
          rooms,
          price,
          updatedAt: now(),
        })
        return { status: 200, data: existing }
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    })
  }

  if (path === '/projects') {
    if (method === 'GET') {
      const state = await readState()
      return { status: 200, data: enrichProjects(state, state.projects.filter((project) => project.ownerId === userId || project.members.includes(userId))) }
    }
    return updateState((state) => {
      if (method === 'POST') {
        const memberIds = body.members ?? [userId]
        assert(Array.isArray(memberIds), 400, 'INVALID_INPUT', 'Project members must be a list.')
        const membersSet = [...new Set([userId, ...memberIds.map((id) => validId(id, 'Member ID'))])]
        assert(membersSet.every((id) => state.users.some((user) => user.id === id)), 400, 'INVALID_INPUT', 'Project members must be existing users.')
        const start = parseDate(body.start, 'Start date')
        const deadline = parseDate(body.deadline, 'Deadline')
        assert(deadline >= start, 400, 'INVALID_INPUT', 'Deadline must be on or after the project start date.')
        const progress = Number(body.progress ?? 0)
        assert(Number.isInteger(progress) && progress >= 0 && progress <= 100, 400, 'INVALID_INPUT', 'Progress must be a whole number from 0 to 100.')
        const project = timestamped({
          id: newId('p'),
          ownerId: userId,
          name: cleanText(body.name, 'Project name', { required: true, max: 160 }),
          description: cleanText(body.description ?? '', 'Description', { max: 2000 }),
          status: enumValue(body.status ?? 'Planning', projectStatuses, 'Project status', true),
          progress,
          start,
          deadline,
          color: cleanText(body.color ?? 'bg-indigo-500', 'Color', { max: 40 }),
          members: membersSet,
        })
        state.projects.unshift(project)
        return { status: 201, data: project }
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    })
  }

  const projectRoute = routeMatch(path, /^\/projects\/([^/]+)$/)
  if (projectRoute) {
    const projectId = validId(projectRoute[1], 'Project ID')
    if (method === 'GET') {
      const state = await readState()
      return { status: 200, data: projectForUser(state, projectId, userId) }
    }
    return updateState((state) => {
      const existing = projectForUser(state, projectId, userId)
      assert(existing.ownerId === userId, 403, 'FORBIDDEN', 'Only the project owner can edit or delete this project.')
      if (method === 'DELETE') {
        state.projects = state.projects.filter((project) => project.id !== projectId)
        state.tasks = state.tasks.filter((task) => task.projectId !== projectId)
        state.notes = state.notes.filter((note) => note.projectId !== projectId)
        return { status: 204 }
      }
      if (method === 'PUT') {
        const merged = { ...existing, ...body }
        const start = parseDate(merged.start, 'Start date')
        const deadline = parseDate(merged.deadline, 'Deadline')
        assert(deadline >= start, 400, 'INVALID_INPUT', 'Deadline must be on or after the project start date.')
        const progress = Number(merged.progress)
        assert(Number.isInteger(progress) && progress >= 0 && progress <= 100, 400, 'INVALID_INPUT', 'Progress must be a whole number from 0 to 100.')
        if (body.members !== undefined) {
          assert(Array.isArray(body.members) && body.members.every((id) => typeof id === 'string'), 400, 'INVALID_INPUT', 'Project members must be a list of user IDs.')
          const members = [...new Set([existing.ownerId, ...body.members.map((id) => validId(id, 'Member ID'))])]
          assert(members.every((id) => state.users.some((user) => user.id === id)), 400, 'INVALID_INPUT', 'Project members must be existing users.')
          existing.members = members
        }
        Object.assign(existing, {
          name: cleanText(merged.name, 'Project name', { required: true, max: 160 }),
          description: cleanText(merged.description ?? '', 'Description', { max: 2000 }),
          status: enumValue(merged.status, projectStatuses, 'Project status', true),
          progress,
          start,
          deadline,
          updatedAt: now(),
        })
        return { status: 200, data: existing }
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    })
  }

  const projectTasks = routeMatch(path, /^\/projects\/([^/]+)\/tasks$/)
  if (projectTasks) {
    const projectId = validId(projectTasks[1], 'Project ID')
    if (method === 'GET') {
      const state = await readState()
      projectForUser(state, projectId, userId)
      const filtered = state.tasks.filter((task) =>
        task.projectId === projectId &&
        (!query.assignee || task.assignee === query.assignee) &&
        (!query.status || task.status === query.status) &&
        (!query.priority || task.priority === query.priority))
      return { status: 200, data: filtered }
    }
    return updateState((state) => {
      const project = projectForUser(state, projectId, userId)
      if (method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
      const assignee = validId(body.assignee ?? userId, 'Assignee ID')
      assert(project.members.includes(assignee), 400, 'INVALID_INPUT', 'Task assignee must be a member of this project.')
      const task = timestamped({
        id: newId('t'),
        projectId,
        title: cleanText(body.title, 'Task title', { required: true, max: 200 }),
        description: cleanText(body.description ?? '', 'Description', { max: 2000 }),
        assignee,
        priority: enumValue(body.priority ?? 'Medium', priorities, 'Priority', true),
        dueDate: parseDate(body.dueDate, 'Due date'),
        status: enumValue(body.status ?? 'To Do', taskStatuses, 'Task status', true),
      })
      state.tasks.unshift(task)
      updateProjectProgress(state, projectId)
      return { status: 201, data: task }
    })
  }

  const taskRoute = routeMatch(path, /^\/tasks\/([^/]+)$/)
  if (taskRoute) {
    const taskId = validId(taskRoute[1], 'Task ID')
    return updateState((state) => {
      const task = state.tasks.find((item) => item.id === taskId)
      assert(task, 404, 'NOT_FOUND', 'Task not found.')
      projectForUser(state, task.projectId, userId)
      const project = state.projects.find((item) => item.id === task.projectId)
      assert(project.ownerId === userId || task.assignee === userId, 403, 'FORBIDDEN', 'Only the project owner or task assignee can edit this task.')
      if (method === 'DELETE') {
        state.tasks = state.tasks.filter((item) => item.id !== taskId)
        state.notes.forEach((note) => { note.actionItems = note.actionItems.filter((id) => id !== taskId) })
        updateProjectProgress(state, task.projectId)
        return { status: 204 }
      }
      if (method === 'PUT') {
        const merged = { ...task, ...body }
        const assignee = validId(merged.assignee, 'Assignee ID')
        assert(project.members.includes(assignee), 400, 'INVALID_INPUT', 'Task assignee must be a member of this project.')
        Object.assign(task, {
          title: cleanText(merged.title, 'Task title', { required: true, max: 200 }),
          description: cleanText(merged.description ?? '', 'Description', { max: 2000 }),
          assignee,
          priority: enumValue(merged.priority, priorities, 'Priority', true),
          status: enumValue(merged.status, taskStatuses, 'Task status', true),
          dueDate: parseDate(merged.dueDate, 'Due date'),
          updatedAt: now(),
        })
        updateProjectProgress(state, task.projectId)
        return { status: 200, data: task }
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    })
  }

  if (path === '/tasks' && method === 'GET') {
    const state = await readState()
    const accessibleIds = new Set(state.projects.filter((project) => project.ownerId === userId || project.members.includes(userId)).map((project) => project.id))
    const filtered = state.tasks.filter((task) =>
      accessibleIds.has(task.projectId) &&
      (!query.projectId || task.projectId === query.projectId) &&
      (!query.assignee || task.assignee === query.assignee) &&
      (!query.status || task.status === query.status) &&
      (!query.priority || task.priority === query.priority))
    return { status: 200, data: filtered }
  }

  if (path === '/bookings') {
    if (method === 'GET') {
      const state = await readState()
      const filtered = state.bookings.filter((booking) =>
        booking.userId === userId &&
        (!query.status || booking.status === query.status) &&
        (!query.upcoming || (booking.date >= new Date().toISOString().slice(0, 10) && booking.status !== 'Cancelled')))
      return { status: 200, data: filtered.sort((a, b) => a.date.localeCompare(b.date)) }
    }
    if (method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    return updateState((state) => {
      const booking = validateBooking(body)
      const workspace = state.workspaces.find((item) => item.id === booking.workspaceId)
      assert(workspace, 404, 'NOT_FOUND', 'Workspace not found.')
      const capacity = booking.type === 'Desk' ? workspace.desks : workspace.rooms
      assert(Number.isInteger(capacity) && capacity > 0, 409, 'UNAVAILABLE', `No ${booking.type.toLowerCase()}s are available at this workspace.`)
      assert(Number(booking.resourceId.match(/-(\d+)$/)?.[1]) <= capacity, 400, 'INVALID_INPUT', 'Selected resource does not exist in this workspace.')
      assert(booking.date >= new Date().toISOString().slice(0, 10), 400, 'INVALID_INPUT', 'Bookings must be made for today or a future date.')
      assert(resourceAvailable(state, booking), 409, 'BOOKING_CONFLICT', 'That resource is already booked during this time.')
      const created = timestamped({ id: newId('b'), userId, ...booking })
      state.bookings.unshift(created)
      return { status: 201, data: created }
    })
  }

  const bookingRoute = routeMatch(path, /^\/bookings\/([^/]+)$/)
  if (bookingRoute) {
    const bookingId = validId(bookingRoute[1], 'Booking ID')
    return updateState((state) => {
      const booking = state.bookings.find((item) => item.id === bookingId)
      assert(booking, 404, 'NOT_FOUND', 'Booking not found.')
      assert(booking.userId === userId || state.users.find((item) => item.id === userId)?.role === 'admin', 403, 'FORBIDDEN', 'You do not have access to this booking.')
      if (method === 'DELETE') {
        booking.status = 'Cancelled'
        booking.updatedAt = now()
        return { status: 200, data: booking }
      }
      if (method === 'PUT') {
        const merged = validateBooking(body, booking)
        const workspace = state.workspaces.find((item) => item.id === merged.workspaceId)
        assert(workspace, 404, 'NOT_FOUND', 'Workspace not found.')
        const capacity = merged.type === 'Desk' ? workspace.desks : workspace.rooms
        assert(Number.isInteger(capacity) && capacity > 0, 409, 'UNAVAILABLE', `No ${merged.type.toLowerCase()}s are available at this workspace.`)
        assert(Number(merged.resourceId.match(/-(\d+)$/)?.[1]) <= capacity, 400, 'INVALID_INPUT', 'Selected resource does not exist in this workspace.')
        assert(merged.date >= new Date().toISOString().slice(0, 10), 400, 'INVALID_INPUT', 'Bookings must be made for today or a future date.')
        assert(resourceAvailable(state, merged, booking.id), 409, 'BOOKING_CONFLICT', 'That resource is already booked during this time.')
        Object.assign(booking, merged, { updatedAt: now() })
        return { status: 200, data: booking }
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    })
  }

  const meetingsRoute = routeMatch(path, /^\/projects\/([^/]+)\/meetings$/)
  if (meetingsRoute) {
    const projectId = validId(meetingsRoute[1], 'Project ID')
    if (method === 'GET') {
      const state = await readState()
      projectForUser(state, projectId, userId)
      return { status: 200, data: state.notes.filter((note) => note.projectId === projectId).sort((a, b) => b.date.localeCompare(a.date)) }
    }
    if (method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    return updateState((state) => {
      const project = projectForUser(state, projectId, userId)
      const attendees = body.attendees ?? [userId]
      const actionItems = body.actionItems ?? []
      assert(Array.isArray(attendees) && attendees.every((id) => project.members.includes(validId(id, 'Attendee ID'))), 400, 'INVALID_INPUT', 'Attendees must belong to this project.')
      assert(Array.isArray(actionItems) && actionItems.every((id) => state.tasks.some((task) => task.id === id && task.projectId === projectId)), 400, 'INVALID_INPUT', 'Action items must be existing tasks from this project.')
      const note = timestamped({
        id: newId('n'),
        ownerId: userId,
        projectId,
        title: cleanText(body.title, 'Meeting title', { required: true, max: 200 }),
        date: parseDate(body.date, 'Meeting date'),
        attendees: [...new Set(attendees)],
        summary: cleanText(body.summary, 'Summary', { required: true, max: 4000 }),
        decisions: cleanText(body.decisions ?? '', 'Decisions', { max: 4000 }),
        actionItems: [...new Set(actionItems.map((id) => validId(id, 'Task ID')))],
      })
      state.notes.unshift(note)
      return { status: 201, data: note }
    })
  }

  const meetingRoute = routeMatch(path, /^\/meetings\/([^/]+)$/)
  if (meetingRoute) {
    const noteId = validId(meetingRoute[1], 'Meeting ID')
    return updateState((state) => {
      const note = state.notes.find((item) => item.id === noteId)
      assert(note, 404, 'NOT_FOUND', 'Meeting notes not found.')
      const project = projectForUser(state, note.projectId, userId)
      assert(note.ownerId === userId || project.ownerId === userId, 403, 'FORBIDDEN', 'Only the note author or project owner can edit or delete these notes.')
      if (method === 'DELETE') {
        state.notes = state.notes.filter((item) => item.id !== noteId)
        return { status: 204 }
      }
      if (method === 'PUT') {
        const merged = { ...note, ...body }
        const attendees = merged.attendees
        const actionItems = merged.actionItems
        assert(Array.isArray(attendees) && attendees.every((id) => project.members.includes(validId(id, 'Attendee ID'))), 400, 'INVALID_INPUT', 'Attendees must belong to this project.')
        assert(Array.isArray(actionItems) && actionItems.every((id) => state.tasks.some((task) => task.id === id && task.projectId === note.projectId)), 400, 'INVALID_INPUT', 'Action items must be existing tasks from this project.')
        Object.assign(note, {
          title: cleanText(merged.title, 'Meeting title', { required: true, max: 200 }),
          date: parseDate(merged.date, 'Meeting date'),
          attendees: [...new Set(attendees)],
          summary: cleanText(merged.summary, 'Summary', { required: true, max: 4000 }),
          decisions: cleanText(merged.decisions ?? '', 'Decisions', { max: 4000 }),
          actionItems: [...new Set(actionItems)],
          updatedAt: now(),
        })
        return { status: 200, data: note }
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.')
    })
  }

  if (path === '/meetings' && method === 'GET') {
    const state = await readState()
    const accessibleIds = new Set(state.projects.filter((project) => project.ownerId === userId || project.members.includes(userId)).map((project) => project.id))
    return { status: 200, data: state.notes.filter((note) => accessibleIds.has(note.projectId)).sort((a, b) => b.date.localeCompare(a.date)) }
  }

  if (path === '/analytics/dashboard' && method === 'GET') {
    const state = await readState()
    const projects = state.projects.filter((project) => project.ownerId === userId || project.members.includes(userId))
    const projectIds = new Set(projects.map((project) => project.id))
    const tasks = state.tasks.filter((task) => projectIds.has(task.projectId))
    const bookings = state.bookings.filter((booking) => booking.userId === userId)
    const completedTasks = tasks.filter((task) => task.status === 'Completed').length
    const openTasks = tasks.filter((task) => task.status !== 'Completed')
    const today = new Date().toISOString().slice(0, 10)
    return { status: 200, data: {
      totalProjects: projects.length,
      activeProjects: projects.filter((project) => project.status !== 'Planning' && project.status !== 'Completed').length,
      completedProjects: projects.filter((project) => project.status === 'Completed').length,
      totalTasks: tasks.length,
      completedTasks,
      pendingTasks: openTasks.length,
      overdueTasks: openTasks.filter((task) => task.dueDate < today).length,
      completionPercentage: tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0,
      upcomingDeadlines: projects.filter((project) => project.deadline >= today).sort((a, b) => a.deadline.localeCompare(b.deadline)),
      workload: state.users.filter((user) => projects.some((project) => project.members.includes(user.id))).map((user) => ({
        userId: user.id,
        name: user.name,
        tasks: tasks.filter((task) => task.assignee === user.id && task.status !== 'Completed').length,
      })),
      bookings: {
        total: bookings.length,
        confirmed: bookings.filter((booking) => booking.status === 'Confirmed').length,
        cancelled: bookings.filter((booking) => booking.status === 'Cancelled').length,
        upcoming: bookings.filter((booking) => booking.date >= today && booking.status !== 'Cancelled').length,
      },
    } }
  }

  if (path === '/analytics/projects' && method === 'GET') {
    const state = await readState()
    return { status: 200, data: enrichProjects(state, state.projects.filter((project) => project.ownerId === userId || project.members.includes(userId))) }
  }

  if (path === '/analytics/workload' && method === 'GET') {
    const state = await readState()
    const accessibleProjects = state.projects.filter((project) => project.ownerId === userId || project.members.includes(userId))
    const projectIds = new Set(accessibleProjects.map((project) => project.id))
    return { status: 200, data: state.users.filter((user) => accessibleProjects.some((project) => project.members.includes(user.id))).map((user) => ({
      userId: user.id,
      name: user.name,
      tasks: state.tasks.filter((task) => projectIds.has(task.projectId) && task.assignee === user.id && task.status !== 'Completed').length,
    })) }
  }

  if (path === '/analytics/bookings' && method === 'GET') {
    const state = await readState()
    const bookings = state.bookings.filter((booking) => booking.userId === userId)
    return { status: 200, data: { total: bookings.length, confirmed: bookings.filter((booking) => booking.status === 'Confirmed').length, cancelled: bookings.filter((booking) => booking.status === 'Cancelled').length, upcoming: bookings.filter((booking) => booking.date >= new Date().toISOString().slice(0, 10) && booking.status !== 'Cancelled').length } }
  }

  throw new HttpError(404, 'NOT_FOUND', 'Route not found.')
}

function response(status, data, error, headers = {}) {
  return {
    statusCode: status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
    body: status === 204 ? '' : JSON.stringify(error ? { error } : { data }),
  }
}

export async function handler(event = {}, dependencies) {
  try {
    const result = await handleRequest(event, dependencies)
    return response(result.status, result.data, undefined, result.headers)
  } catch (error) {
    if (error instanceof HttpError) {
      return response(error.status, undefined, { code: error.code, message: error.message })
    }
    if (error.status === 401 && error.code) {
      return response(401, undefined, { code: error.code, message: error.message })
    }
    if (error.code === 'ATTACHMENTS_NOT_CONFIGURED') {
      return response(503, undefined, { code: error.code, message: 'Task attachments are not configured on this backend.' })
    }
    if (error.name === 'TransactionCanceledException' || error.name === 'ConditionalCheckFailedException') {
      return response(409, undefined, { code: 'CONCURRENT_UPDATE', message: 'This data changed while you were saving. Refresh and try again.' })
    }
    console.error('Unhandled API error:', error)
    return response(500, undefined, { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' })
  }
}

export async function resetDatabase() {
  if (process.env.DB_ADAPTER === 'dynamodb') {
    throw new Error('resetDatabase is available only with DB_ADAPTER=json.')
  }
  const initial = structuredClone(seedState)
  const timestamp = now()
  for (const collection of Object.keys(initial)) {
    initial[collection] = initial[collection].map((record) => ({ ...record, createdAt: record.createdAt || timestamp, updatedAt: timestamp }))
  }
  await updateStoredState((state) => {
    for (const key of Object.keys(state)) state[key] = initial[key]
  })
}
