import test from 'node:test'
import assert from 'node:assert/strict'

test('presigned uploads bind the exact size, type, and filename metadata', async () => {
  const previous = {
    region: process.env.AWS_REGION,
    accessKey: process.env.AWS_ACCESS_KEY_ID,
    secretKey: process.env.AWS_SECRET_ACCESS_KEY,
    bucket: process.env.TASK_ATTACHMENTS_BUCKET,
  }
  process.env.AWS_REGION = 'us-east-1'
  process.env.AWS_ACCESS_KEY_ID = 'test-access-key'
  process.env.AWS_SECRET_ACCESS_KEY = 'test-secret-key'
  process.env.TASK_ATTACHMENTS_BUCKET = 'test-attachments-bucket'

  try {
    const { createUploadUrl } = await import('../src/attachment-storage.js')
    const result = await createUploadUrl({
      objectKey: 'projects/p1/tasks/t1/m1/file_123',
      contentType: 'application/pdf',
      fileSize: 1024,
      filenameMetadata: 'YnJpZWYucGRm',
    })
    const url = new URL(result.uploadUrl)
    const signedHeaders = url.searchParams.get('X-Amz-SignedHeaders').split(';')

    assert.equal(url.searchParams.get('X-Amz-Expires'), '300')
    assert.deepEqual(signedHeaders, ['content-length', 'content-type', 'host', 'x-amz-meta-original-filename-b64'])
    assert.equal(url.searchParams.has('x-amz-checksum-crc32'), false)
    assert.equal(url.searchParams.has('x-amz-meta-original-filename-b64'), false)
    assert.deepEqual(result.uploadHeaders, {
      'content-type': 'application/pdf',
      'x-amz-meta-original-filename-b64': 'YnJpZWYucGRm',
    })
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      const envKey = { region: 'AWS_REGION', accessKey: 'AWS_ACCESS_KEY_ID', secretKey: 'AWS_SECRET_ACCESS_KEY', bucket: 'TASK_ATTACHMENTS_BUCKET' }[key]
      if (value === undefined) delete process.env[envKey]
      else process.env[envKey] = value
    }
  }
})
