import { createHash, randomUUID } from 'node:crypto'
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

let s3Client: S3Client | null = null
let bucketReady = false

function getBucketName(): string {
  return process.env.S3_BUCKET || 'tarupos-assets'
}

export function getStorageClient(): S3Client {
  if (!s3Client) {
    s3Client = new S3Client({
      endpoint: process.env.S3_ENDPOINT || 'http://localhost:8333',
      region: process.env.S3_REGION || 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY || 'tarupos-s3-access',
        secretAccessKey: process.env.S3_SECRET_KEY || 'tarupos-s3-secret',
      },
    })
  }
  return s3Client
}

export async function ensureStorageBucket(): Promise<void> {
  if (bucketReady) return
  const client = getStorageClient()
  const bucket = getBucketName()
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }))
  } catch {
    await client.send(new CreateBucketCommand({ Bucket: bucket }))
  }
  bucketReady = true
}

export async function uploadReceiptImageToSeaweed(params: {
  userId: string
  storeId: string
  bytes: Uint8Array
  contentType: string
}): Promise<{ key: string; sha256: string }> {
  await ensureStorageBucket()
  const ext = params.contentType === 'image/jpeg'
    ? 'jpg'
    : params.contentType === 'image/webp'
      ? 'webp'
      : 'png'
  const key = `users/${params.userId}/stores/${params.storeId}/receipt-logo/${randomUUID()}.${ext}`
  const sha256 = createHash('sha256').update(params.bytes).digest('hex')

  await getStorageClient().send(
    new PutObjectCommand({
      Bucket: getBucketName(),
      Key: key,
      Body: params.bytes,
      ContentType: params.contentType,
    }),
  )
  return { key, sha256 }
}

export async function uploadPaymentIconToSeaweed(params: {
  userId: string
  targetType: 'groups' | 'methods'
  targetId: string
  bytes: Uint8Array
  contentType: string
}): Promise<{ key: string; sha256: string }> {
  await ensureStorageBucket()
  const ext = params.contentType === 'image/jpeg'
    ? 'jpg'
    : params.contentType === 'image/webp'
      ? 'webp'
      : 'png'
  const key = `users/${params.userId}/payments/${params.targetType}/${params.targetId}/${randomUUID()}.${ext}`
  const sha256 = createHash('sha256').update(params.bytes).digest('hex')

  await getStorageClient().send(
    new PutObjectCommand({
      Bucket: getBucketName(),
      Key: key,
      Body: params.bytes,
      ContentType: params.contentType,
    }),
  )
  return { key, sha256 }
}

export async function uploadCustomerDisplayMediaToSeaweed(params: {
  userId: string
  storeId: string
  category: 'media' | 'acceptance' | 'suspended'
  bytes: Uint8Array
  contentType: string
}): Promise<{ key: string; sha256: string }> {
  await ensureStorageBucket()
  const ext = params.contentType === 'image/jpeg'
    ? 'jpg'
    : params.contentType === 'image/webp'
      ? 'webp'
      : params.contentType === 'video/mp4'
        ? 'mp4'
        : 'png'
  const key = `users/${params.userId}/stores/${params.storeId}/customer-display/${params.category}/${randomUUID()}.${ext}`
  const sha256 = createHash('sha256').update(params.bytes).digest('hex')

  await getStorageClient().send(
    new PutObjectCommand({
      Bucket: getBucketName(),
      Key: key,
      Body: params.bytes,
      ContentType: params.contentType,
    }),
  )
  return { key, sha256 }
}

export async function uploadAccountingDocumentToSeaweed(params: {
  userId: string
  scope: 'inventory-purchases' | 'expenses'
  recordId: string
  docType: 'invoice' | 'receipt'
  bytes: Uint8Array
  contentType: string
}): Promise<{ key: string; sha256: string }> {
  await ensureStorageBucket()
  const ext = params.contentType === 'image/jpeg'
    ? 'jpg'
    : params.contentType === 'image/webp'
      ? 'webp'
      : params.contentType === 'application/pdf'
        ? 'pdf'
        : 'png'
  const key = `users/${params.userId}/${params.scope}/${params.recordId}/${params.docType}/${randomUUID()}.${ext}`
  const sha256 = createHash('sha256').update(params.bytes).digest('hex')

  await getStorageClient().send(
    new PutObjectCommand({
      Bucket: getBucketName(),
      Key: key,
      Body: params.bytes,
      ContentType: params.contentType,
    }),
  )
  return { key, sha256 }
}

export async function getReceiptImageFromSeaweed(key: string): Promise<{
  bytes: Uint8Array
  contentType: string
} | null> {
  try {
    const res = await getStorageClient().send(
      new GetObjectCommand({
        Bucket: getBucketName(),
        Key: key,
      }),
    )
    if (!res.Body) return null
    const bytes = await res.Body.transformToByteArray()
    return {
      bytes,
      contentType: res.ContentType || 'image/png',
    }
  } catch {
    return null
  }
}

export async function uploadDigitalDlPdfToSeaweed(params: {
  userId: string
  itemId: string
  bytes: Uint8Array
}): Promise<{ key: string; sha256: string }> {
  await ensureStorageBucket()
  const key = `users/${params.userId}/digital-dl/${params.itemId}/${randomUUID()}.pdf`
  const sha256 = createHash('sha256').update(params.bytes).digest('hex')

  await getStorageClient().send(
    new PutObjectCommand({
      Bucket: getBucketName(),
      Key: key,
      Body: params.bytes,
      ContentType: 'application/pdf',
    }),
  )
  return { key, sha256 }
}

export async function deleteReceiptImageFromSeaweed(key: string): Promise<void> {
  await getStorageClient().send(
    new DeleteObjectCommand({
      Bucket: getBucketName(),
      Key: key,
    }),
  )
}
