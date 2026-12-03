import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { handler, resetDatabase } from '../src/api.js'

test('task attachments require project access and persist verified object metadata', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'cloudwork-attachments-'))
  const previous = {
    allow: process.env.ALLOW_DEMO_AUTH,
    environment: process.env.NODE_ENV,
    adapter: process.env.DB_ADAPTER,
    database: process.env.DB_PATH,
  }
  process.env.ALLOW_DEMO_AUTH = 'true'
  process.env.NODE_ENV = 'test'
  process.env.DB_ADAPTER = 'json'
  process.env.DB_PATH = path.join(directory, 'db.json')

  const objects = new Map()
  const storageCalls = []
  const validSignatures = new Map([
    ['application/pdf', Buffer.from('%PDF-1.7\n')],
    ['image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ['image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xe0])],
  ])
  let nextSignatureBytes
  const attachmentStorage = {
    async createUploadUrl(request) {
      storageCalls.push({ operation: 'upload-url', request })
      objects.set(request.objectKey, {
        fileSize: request.fileSize,
        contentType: request.contentType,
        filenameMetadata: request.filenameMetadata,
        signatureBytes: nextSignatureBytes || validSignatures.get(request.contentType),
      })
      nextSignatureBytes = undefined
      return {
        uploadUrl: 'https://private-bucket.example.test/signed-upload',
        uploadHeaders: {
          'content-type': request.contentType,
          'x-amz-meta-original-filename-b64': request.filenameMetadata,
        },
      }
    },
    async getUploadedObject(objectKey) {
      storageCalls.push({ operation: 'head-object', objectKey })
      const object = objects.get(objectKey)
      if (!object) {
        const error = new Error('Object not found')
        error.name = 'NotFound'
        throw error
      }
      return { ...object }
    },
    async promoteUploadedObject({ sourceKey, destinationKey }) {
      storageCalls.push({ operation: 'promote-object', sourceKey, destinationKey })
      const object = objects.get(sourceKey)
      if (!object) throw new Error('Pending object not found')
      objects.set(destinationKey, object)
    },
    async deleteObject(objectKey) {
      storageCalls.push({ operation: 'delete-object', objectKey })
      objects.delete(objectKey)
    },
    async createDownloadUrl(request) {
      storageCalls.push({ operation: 'download-url', request })
      return 'https://private-bucket.example.test/signed-download'
    },
  }

  async function apiRequest(urlPath, method, userId, body) {
    const url = new URL(urlPath, 'http://localhost')
    return handler({
      rawPath: url.pathname,
      headers: { 'x-demo-user-id': userId },
      body: body === undefined ? undefined : JSON.stringify(body),
      requestContext: { http: { method } },
    }, { attachmentStorage })
  }

  try {
    await resetDatabase()
    const root = '/projects/p1/tasks/t1/attachments'
    const uploaded = await apiRequest(`${root}/upload-url`, 'POST', 'm1', {
      filename: 'brief.pdf',
      contentType: 'application/pdf',
      fileSize: 1024,
    })
    assert.equal(uploaded.statusCode, 200)
    const uploadData = JSON.parse(uploaded.body).data
    assert.match(uploadData.id, /^file_/)
    assert.equal(uploadData.uploadUrl, 'https://private-bucket.example.test/signed-upload')
    assert.equal(storageCalls[0].request.objectKey, `pending/projects/p1/tasks/t1/m1/${uploadData.id}`)
    assert.equal(storageCalls[0].request.objectKey.includes('brief.pdf'), false)

    const oversized = await apiRequest(`${root}/upload-url`, 'POST', 'm1', {
      filename: 'brief.pdf',
      contentType: 'application/pdf',
      fileSize: 5 * 1024 * 1024 + 1,
    })
    assert.equal(oversized.statusCode, 400)
    assert.equal(JSON.parse(oversized.body).error.code, 'INVALID_INPUT')

    const unsupported = await apiRequest(`${root}/upload-url`, 'POST', 'm1', {
      filename: 'script.html',
      contentType: 'text/html',
      fileSize: 10,
    })
    assert.equal(unsupported.statusCode, 400)

    const spoofedMime = await apiRequest(`${root}/upload-url`, 'POST', 'm1', {
      filename: 'image.png',
      contentType: 'image/jpeg',
      fileSize: 1024,
    })
    assert.equal(spoofedMime.statusCode, 400)

    const outsiderUpload = await apiRequest(`${root}/upload-url`, 'POST', 'm4', {
      filename: 'brief.pdf',
      contentType: 'application/pdf',
      fileSize: 1024,
    })
    assert.equal(outsiderUpload.statusCode, 403)

    const mismatchedTask = await apiRequest('/projects/p2/tasks/t1/attachments', 'GET', 'm1')
    assert.equal(mismatchedTask.statusCode, 404)

    const anotherMemberConfirm = await apiRequest(root, 'POST', 'm3', { fileId: uploadData.id })
    assert.equal(anotherMemberConfirm.statusCode, 409)
    assert.equal(JSON.parse(anotherMemberConfirm.body).error.code, 'UPLOAD_NOT_FOUND')

    const confirmed = await apiRequest(root, 'POST', 'm1', { fileId: uploadData.id })
    assert.equal(confirmed.statusCode, 201)
    const metadata = JSON.parse(confirmed.body).data
    assert.equal(metadata.id, uploadData.id)
    assert.equal(metadata.originalFilename, 'brief.pdf')
    assert.equal(metadata.contentType, 'application/pdf')
    assert.equal(metadata.fileSize, 1024)
    assert.equal(metadata.userId, 'm1')
    assert.equal(metadata.projectId, 'p1')
    assert.equal(metadata.taskId, 't1')
    assert.equal(Object.hasOwn(metadata, 'objectKey'), false)
    assert.equal(metadata.objectKey, undefined)
    assert.equal(objects.has(`pending/projects/p1/tasks/t1/m1/${uploadData.id}`), false)
    assert.equal(metadata.fileSize, 1024)
    assert.equal(storageCalls.some((call) => call.operation === 'promote-object' &&
      call.destinationKey.startsWith(`projects/p1/tasks/t1/m1/${uploadData.id}/`)), true)
    assert.equal(storageCalls.some((call) => call.operation === 'delete-object' && call.objectKey.startsWith('pending/')), true)

    const duplicateConfirm = await apiRequest(root, 'POST', 'm1', { fileId: uploadData.id })
    assert.equal(duplicateConfirm.statusCode, 409)
    assert.equal(storageCalls.filter((call) => call.operation === 'promote-object').length, 1)

    const listed = await apiRequest(root, 'GET', 'm1')
    assert.deepEqual(JSON.parse(listed.body).data.map((item) => item.id), [uploadData.id])
    assert.equal((await apiRequest(root, 'GET', 'm4')).statusCode, 403)

    const download = await apiRequest(`${root}/${uploadData.id}/download-url`, 'GET', 'm1')
    assert.equal(download.statusCode, 200)
    assert.equal(JSON.parse(download.body).data.downloadUrl, 'https://private-bucket.example.test/signed-download')
    assert.equal((await apiRequest(`${root}/${uploadData.id}/download-url`, 'GET', 'm4')).statusCode, 403)
    assert.equal(storageCalls.some((call) => call.operation === 'head-object'), true)

    for (const [filename, contentType] of [['image.png', 'image/png'], ['image.jpg', 'image/jpeg']]) {
      const uploadUrl = await apiRequest(`${root}/upload-url`, 'POST', 'm1', { filename, contentType, fileSize: 32 })
      assert.equal(uploadUrl.statusCode, 200)
      const fileId = JSON.parse(uploadUrl.body).data.id
      const confirmation = await apiRequest(root, 'POST', 'm1', { fileId })
      assert.equal(confirmation.statusCode, 201)
      assert.equal(JSON.parse(confirmation.body).data.originalFilename, filename)
    }

    nextSignatureBytes = Buffer.from('<html>not an image</html>')
    const invalidContentUrl = await apiRequest(`${root}/upload-url`, 'POST', 'm1', {
      filename: 'spoofed.png',
      contentType: 'image/png',
      fileSize: 1024,
    })
    assert.equal(invalidContentUrl.statusCode, 200)
    const invalidContentId = JSON.parse(invalidContentUrl.body).data.id
    const invalidPendingKey = `pending/projects/p1/tasks/t1/m1/${invalidContentId}`
    const promoteCount = storageCalls.filter((call) => call.operation === 'promote-object').length
    const invalidConfirmation = await apiRequest(root, 'POST', 'm1', { fileId: invalidContentId })
    assert.equal(invalidConfirmation.statusCode, 400)
    assert.equal(JSON.parse(invalidConfirmation.body).error.code, 'INVALID_FILE_CONTENT')
    assert.equal(storageCalls.filter((call) => call.operation === 'promote-object').length, promoteCount)
    assert.equal(objects.has(invalidPendingKey), true)

    nextSignatureBytes = Buffer.from('not a PDF payload')
    const invalidPdfUrl = await apiRequest(`${root}/upload-url`, 'POST', 'm1', {
      filename: 'spoofed.pdf',
      contentType: 'application/pdf',
      fileSize: 40,
    })
    assert.equal(invalidPdfUrl.statusCode, 200)
    const invalidPdfId = JSON.parse(invalidPdfUrl.body).data.id
    const invalidPdfKey = `pending/projects/p1/tasks/t1/m1/${invalidPdfId}`
    const invalidPdfConfirmation = await apiRequest(root, 'POST', 'm1', { fileId: invalidPdfId })
    assert.equal(invalidPdfConfirmation.statusCode, 400)
    assert.equal(JSON.parse(invalidPdfConfirmation.body).error.code, 'INVALID_FILE_CONTENT')
    assert.equal(storageCalls.filter((call) => call.operation === 'promote-object').length, promoteCount)
  } finally {
    await rm(directory, { recursive: true, force: true })
    for (const [key, value] of Object.entries(previous)) {
      const envKey = { allow: 'ALLOW_DEMO_AUTH', environment: 'NODE_ENV', adapter: 'DB_ADAPTER', database: 'DB_PATH' }[key]
      if (value === undefined) delete process.env[envKey]
      else process.env[envKey] = value
    }
  }
})
