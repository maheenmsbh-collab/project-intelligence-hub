import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const s3Client = new S3Client({ requestChecksumCalculation: 'WHEN_REQUIRED' })
const URL_TTL_SECONDS = 300
const SIGNATURE_SAMPLE_SIZE = 1024

function bucketName() {
  const bucket = process.env.TASK_ATTACHMENTS_BUCKET
  if (!bucket) {
    const error = new Error('TASK_ATTACHMENTS_BUCKET is not configured.')
    error.code = 'ATTACHMENTS_NOT_CONFIGURED'
    throw error
  }
  return bucket
}

export async function createUploadUrl({ objectKey, contentType, fileSize, filenameMetadata }) {
  const bucket = bucketName()
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: objectKey,
    ContentType: contentType,
    ContentLength: fileSize,
    Metadata: { 'original-filename-b64': filenameMetadata },
  })
  const uploadUrl = await getSignedUrl(s3Client, command, {
    expiresIn: URL_TTL_SECONDS,
    signableHeaders: new Set(['content-length', 'content-type', 'x-amz-meta-original-filename-b64']),
    unhoistableHeaders: new Set(['x-amz-meta-original-filename-b64']),
  })
  return {
    uploadUrl,
    uploadHeaders: {
      'content-type': contentType,
      'x-amz-meta-original-filename-b64': filenameMetadata,
    },
  }
}

export async function getUploadedObject(objectKey) {
  const bucket = bucketName()
  const head = await s3Client.send(new HeadObjectCommand({
    Bucket: bucket,
    Key: objectKey,
  }))
  const sampleSize = Math.min(head.ContentLength || 0, SIGNATURE_SAMPLE_SIZE)
  let signatureBytes = new Uint8Array()
  if (sampleSize > 0) {
    const sample = await s3Client.send(new GetObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Range: `bytes=0-${sampleSize - 1}`,
    }))
    if (!sample.Body) throw new Error('S3 returned no bytes while validating the uploaded file.')
    signatureBytes = await sample.Body.transformToByteArray()
  }
  return {
    fileSize: head.ContentLength,
    contentType: head.ContentType,
    filenameMetadata: head.Metadata?.['original-filename-b64'],
    signatureBytes,
  }
}

export async function promoteUploadedObject({ sourceKey, destinationKey }) {
  const bucket = bucketName()
  await s3Client.send(new CopyObjectCommand({
    Bucket: bucket,
    Key: destinationKey,
    CopySource: `${bucket}/${sourceKey.split('/').map(encodeURIComponent).join('/')}`,
    MetadataDirective: 'COPY',
  }))
}

export async function deleteObject(objectKey) {
  await s3Client.send(new DeleteObjectCommand({
    Bucket: bucketName(),
    Key: objectKey,
  }))
}

export async function createDownloadUrl({ objectKey, filename }) {
  const command = new GetObjectCommand({
    Bucket: bucketName(),
    Key: objectKey,
    ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(filename).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)}`,
  })
  return getSignedUrl(s3Client, command, { expiresIn: URL_TTL_SECONDS })
}
