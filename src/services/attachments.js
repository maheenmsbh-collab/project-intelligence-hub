import { apiRequest } from './api'

const attachmentCache = new Map()
const attachmentCacheTtl = 30_000

function cacheKey(projectId, taskId) {
  return `${projectId}:${taskId}`
}

function uploadToSignedUrl(uploadUrl, headers, file, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('PUT', uploadUrl)
    request.timeout = 120_000
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value)
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100)
        resolve()
      } else if (request.status === 403) {
        reject(new Error('The upload link expired or was rejected. Please try uploading the file again.'))
      } else {
        reject(new Error(`S3 rejected the upload (${request.status}). Please try again.`))
      }
    }
    request.onerror = () => reject(new Error('Unable to reach S3. Check your connection and try again.'))
    request.ontimeout = () => reject(new Error('The upload took too long. Please try again.'))
    request.send(file)
  })
}

export function listTaskAttachments(projectId, taskId, { forceRefresh = false } = {}) {
  const key = cacheKey(projectId, taskId)
  const cached = attachmentCache.get(key)
  if (!forceRefresh && cached?.expiresAt > Date.now()) {
    if (cached.promise) return cached.promise
    if (cached.attachments) return Promise.resolve(cached.attachments)
  }

  const promise = apiRequest(`/projects/${projectId}/tasks/${taskId}/attachments`)
    .then((attachments) => {
      attachmentCache.set(key, {
        attachments,
        count: attachments.length,
        expiresAt: Date.now() + attachmentCacheTtl,
      })
      return attachments
    })
    .catch((error) => {
      attachmentCache.delete(key)
      throw error
    })
  attachmentCache.set(key, { promise, expiresAt: Date.now() + attachmentCacheTtl })
  return promise
}

export function getTaskAttachmentCount(projectId, taskId) {
  const cached = attachmentCache.get(cacheKey(projectId, taskId))
  if (cached?.expiresAt > Date.now()) {
    if (typeof cached.count === 'number') return Promise.resolve(cached.count)
    if (cached.promise) return cached.promise.then((attachments) => attachments.length)
  }
  return listTaskAttachments(projectId, taskId).then((attachments) => attachments.length)
}

export async function uploadTaskAttachment({ projectId, taskId, file, onProgress }) {
  const path = `/projects/${projectId}/tasks/${taskId}/attachments`
  const upload = await apiRequest(`${path}/upload-url`, {
    method: 'POST',
    body: { filename: file.name, contentType: file.type, fileSize: file.size },
  })
  await uploadToSignedUrl(upload.uploadUrl, upload.uploadHeaders, file, onProgress)
  return apiRequest(path, { method: 'POST', body: { fileId: upload.id } })
}

export async function getTaskAttachmentDownloadUrl(projectId, taskId, fileId) {
  return apiRequest(`/projects/${projectId}/tasks/${taskId}/attachments/${fileId}/download-url`)
}
