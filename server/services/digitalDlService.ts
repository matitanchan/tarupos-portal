import { createHash, createHmac, randomBytes } from 'node:crypto'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { ServiceError } from './errors'

export const MIN_DIGITAL_DL_SEQ = 1
export const MAX_DIGITAL_DL_SEQ = 65535
export const MAX_DIGITAL_DL_PDF_BYTES = 200 * 1024 * 1024 // 200 MB

export interface DigitalDlCounterRepo {
  incrementItemSeq(userId: string): Promise<number>
  incrementKeySeq(userId: string): Promise<number>
}

export function createInMemoryDigitalDlCounterRepo(
  initial: Record<string, { lastItemSeq: number; lastKeySeq: number }> = {},
): DigitalDlCounterRepo {
  const map = new Map<string, { lastItemSeq: number; lastKeySeq: number }>(
    Object.entries(initial).map(([k, v]) => [k, { ...v }]),
  )
  const getOrInit = (userId: string) => {
    let entry = map.get(userId)
    if (!entry) {
      entry = { lastItemSeq: 0, lastKeySeq: 0 }
      map.set(userId, entry)
    }
    return entry
  }
  return {
    async incrementItemSeq(userId) {
      const entry = getOrInit(userId)
      if (entry.lastItemSeq >= MAX_DIGITAL_DL_SEQ) {
        throw new ServiceError(
          'CONFLICT',
          `電子版 DL の商品通番上限（${MAX_DIGITAL_DL_SEQ}）に達しています。`,
        )
      }
      entry.lastItemSeq += 1
      return entry.lastItemSeq
    },
    async incrementKeySeq(userId) {
      const entry = getOrInit(userId)
      if (entry.lastKeySeq >= MAX_DIGITAL_DL_SEQ) {
        throw new ServiceError(
          'CONFLICT',
          `署名鍵の通番上限（${MAX_DIGITAL_DL_SEQ}）に達しています。`,
        )
      }
      entry.lastKeySeq += 1
      return entry.lastKeySeq
    },
  }
}

export async function nextDigitalDlItemSeq(
  repo: DigitalDlCounterRepo,
  userId: string,
): Promise<number> {
  const seq = await repo.incrementItemSeq(userId)
  if (seq < MIN_DIGITAL_DL_SEQ || seq > MAX_DIGITAL_DL_SEQ) {
    throw new ServiceError(
      'CONFLICT',
      `電子版 DL の商品通番上限（${MAX_DIGITAL_DL_SEQ}）に達しています。`,
    )
  }
  return seq
}

export async function nextDigitalDlKeySeq(
  repo: DigitalDlCounterRepo,
  userId: string,
): Promise<number> {
  const seq = await repo.incrementKeySeq(userId)
  if (seq < MIN_DIGITAL_DL_SEQ || seq > MAX_DIGITAL_DL_SEQ) {
    throw new ServiceError(
      'CONFLICT',
      `署名鍵の通番上限（${MAX_DIGITAL_DL_SEQ}）に達しています。`,
    )
  }
  return seq
}

/**
 * 電子版書籍 PDF の Magic Bytes (%PDF-) および 200MB 上限検証。
 */
export function validateDigitalDlPdfUpload(bytes: Uint8Array, totalSize: number): void {
  if (totalSize <= 0 || bytes.byteLength < 5) {
    throw new ServiceError('VALIDATION_ERROR', '空のファイルは登録できません。PDF ファイルを選択してください。')
  }
  if (totalSize > MAX_DIGITAL_DL_PDF_BYTES) {
    throw new ServiceError('VALIDATION_ERROR', 'PDF ファイルサイズは最大 200MB までです。')
  }
  const isPdf =
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  if (!isPdf) {
    throw new ServiceError('VALIDATION_ERROR', 'PDF ファイル（%PDF- 形式）のみ登録できます。')
  }
}

/**
 * Workers 同期用 HMAC-SHA256 シークレット（CSPRNG 256bit Base64URL）を生成。
 */
export function generateWorkerSyncSecret(): string {
  return randomBytes(32)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/**
 * Portal -> Workers 管理同期 API 用 HMAC-SHA256 署名ヘッダを生成。
 * 署名対象: `${METHOD}\n${pathname}\n${timestamp}\n${rawBody}`
 */
export async function buildWorkerSyncSignatureHeaders(
  secret: string,
  rawBody: string,
  timestampSec: number = Math.floor(Date.now() / 1000),
  method = 'PUT',
  pathname = '/api/admin/sync',
): Promise<{ 'X-Timestamp': string; 'X-Signature': string }> {
  const ts = String(timestampSec)
  const canonical = `${method.toUpperCase()}\n${pathname}\n${ts}\n${rawBody}`
  const sig = createHmac('sha256', secret).update(canonical).digest('hex')
  return {
    'X-Timestamp': ts,
    'X-Signature': sig,
  }
}

function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest()
}

function encodeRfc3986Path(path: string): string {
  return path
    .split('/')
    .map(segment => encodeURIComponent(segment))
    .join('/')
}

/**
 * Cloudflare R2 S3 互換 PUT 用 AWS Signature Version 4 ヘッダを生成。
 */
export async function buildR2PutAuthHeaders(params: {
  endpoint: string
  bucket: string
  objectKey: string
  accessKeyId: string
  secretAccessKey: string
  contentSha256Hex: string
  contentType: string
  now?: Date
}): Promise<Record<string, string>> {
  const endpointUrl = new URL(params.endpoint.replace(/\/+$/, ''))
  const now = params.now ?? new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)
  const region = 'auto'
  const service = 's3'

  const cleanKey = params.objectKey.replace(/^\/+/, '')
  const canonicalUri = encodeRfc3986Path(`/${params.bucket}/${cleanKey}`)
  const host = endpointUrl.host

  const canonicalHeaders =
    `content-type:${params.contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${params.contentSha256Hex}\n` +
    `x-amz-date:${amzDate}\n`
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date'

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    params.contentSha256Hex,
  ].join('\n')

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n')

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp)
  const kRegion = hmacSha256(kDate, region)
  const kService = hmacSha256(kRegion, service)
  const kSigning = hmacSha256(kService, 'aws4_request')
  const signature = hmacSha256(kSigning, stringToSign).toString('hex')

  return {
    'Content-Type': params.contentType,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': params.contentSha256Hex,
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  }
}

/**
 * Portal サーバーから Cloudflare R2 へ直接 PDF を PUT アップロードする（Workers 100MB 制限回避）。
 * Cloudflare ダッシュボードの「S3 API」URL に末尾 /<bucket> が含まれていても origin へ正規化する。
 */
export async function uploadPdfToR2(params: {
  endpoint: string
  bucket: string
  objectKey: string
  accessKeyId: string
  secretAccessKey: string
  bytes: Uint8Array
  sha256Hex: string
}): Promise<void> {
  const endpointOrigin = new URL(params.endpoint.trim()).origin
  const cleanKey = params.objectKey.replace(/^\/+/, '')

  const client = new S3Client({
    region: 'auto',
    endpoint: endpointOrigin,
    forcePathStyle: true,
    credentials: {
      accessKeyId: params.accessKeyId.trim(),
      secretAccessKey: params.secretAccessKey.trim(),
    },
  })

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: params.bucket.trim(),
        Key: cleanKey,
        Body: Buffer.from(params.bytes),
        ContentType: 'application/pdf',
      }),
    )
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(`Cloudflare R2 への PDF アップロードに失敗しました: ${msg}`)
  }
}

/**
 * Portal サーバーから Cloudflare Workers 管理同期 API (PUT /api/admin/sync) へ同期する。
 */
export async function pushDigitalDlStateToWorkers(params: {
  workerSyncUrl: string
  workerSyncSecret: string
  payload: {
    expireDays: number
    maxDownloads?: number
    signingKeys: Array<{
      keySeq: number
      publicKey: string
      status: 'active' | 'revoked'
      createdAt: string
      revokedAt: string | null
    }>
    books: Array<{
      itemSeq: number
      title: string
      r2ObjectKey: string
      pdfFilename: string
      fileSize: number
      sha256: string
      enabled: boolean
      updatedAt: string
    }>
  }
}): Promise<{ syncedKeys: number; syncedBooks: number }> {
  const base = params.workerSyncUrl.replace(/\/+$/, '')
  const endpoint = base.endsWith('/api/admin/sync') ? base : `${base}/api/admin/sync`
  const endpointPathname = new URL(endpoint).pathname
  const rawBody = JSON.stringify(params.payload)
  const sigHeaders = await buildWorkerSyncSignatureHeaders(
    params.workerSyncSecret,
    rawBody,
    Math.floor(Date.now() / 1000),
    'PUT',
    endpointPathname,
  )

  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...sigHeaders,
    },
    body: rawBody,
  })
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(
      `Cloudflare Workers への同期に失敗しました (HTTP ${res.status}): ${errText.slice(0, 200)}`,
    )
  }
  const data = (await res.json().catch(() => ({}))) as {
    syncedKeys?: number
    syncedBooks?: number
  }
  return {
    syncedKeys: data.syncedKeys ?? params.payload.signingKeys.length,
    syncedBooks: data.syncedBooks ?? params.payload.books.length,
  }
}
