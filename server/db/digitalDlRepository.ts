import { and, asc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import { getDb } from './index'
import * as schema from './schema'
import {
  MAX_DIGITAL_DL_SEQ,
  pushDigitalDlStateToWorkers,
  uploadPdfToR2,
} from '../services/digitalDlService'
import { ServiceError } from '../services/errors'
import { getReceiptImageFromSeaweed } from '../lib/storage'

/**
 * ユーザー単位の単調増加カウンタ（1..65535、再利用不可）から次の商品通番を原子的に採番。
 */
export async function allocateNextItemSeqInDb(userId: string): Promise<number> {
  const db = getDb()
  return await db.transaction(async (tx) => {
    await tx
      .insert(schema.digitalDlCounters)
      .values({ userId, lastItemSeq: 0, lastKeySeq: 0 })
      .onConflictDoNothing({ target: schema.digitalDlCounters.userId })

    const rows = await tx
      .update(schema.digitalDlCounters)
      .set({
        lastItemSeq: sql`${schema.digitalDlCounters.lastItemSeq} + 1`,
      })
      .where(
        and(
          eq(schema.digitalDlCounters.userId, userId),
          sql`${schema.digitalDlCounters.lastItemSeq} < ${MAX_DIGITAL_DL_SEQ}`,
        ),
      )
      .returning({ lastItemSeq: schema.digitalDlCounters.lastItemSeq })

    const next = rows[0]?.lastItemSeq
    if (!next) {
      throw new ServiceError(
        'CONFLICT',
        `電子版 DL の商品通番上限（${MAX_DIGITAL_DL_SEQ}）に達しています。`,
      )
    }
    return next
  })
}

/**
 * ユーザー単位の単調増加カウンタ（1..65535、再利用不可）から次の署名鍵通番を原子的に採番。
 */
export async function allocateNextKeySeqInDb(userId: string): Promise<number> {
  const db = getDb()
  return await db.transaction(async (tx) => {
    await tx
      .insert(schema.digitalDlCounters)
      .values({ userId, lastItemSeq: 0, lastKeySeq: 0 })
      .onConflictDoNothing({ target: schema.digitalDlCounters.userId })

    const rows = await tx
      .update(schema.digitalDlCounters)
      .set({
        lastKeySeq: sql`${schema.digitalDlCounters.lastKeySeq} + 1`,
      })
      .where(
        and(
          eq(schema.digitalDlCounters.userId, userId),
          sql`${schema.digitalDlCounters.lastKeySeq} < ${MAX_DIGITAL_DL_SEQ}`,
        ),
      )
      .returning({ lastKeySeq: schema.digitalDlCounters.lastKeySeq })

    const next = rows[0]?.lastKeySeq
    if (!next) {
      throw new ServiceError(
        'CONFLICT',
        `署名鍵の通番上限（${MAX_DIGITAL_DL_SEQ}）に達しています。`,
      )
    }
    return next
  })
}

export async function getOrInitDigitalDlSettings(userId: string) {
  const db = getDb()
  const rows = await db
    .select()
    .from(schema.digitalDlSettings)
    .where(eq(schema.digitalDlSettings.userId, userId))
    .limit(1)
  if (rows[0]) return rows[0]

  const [created] = await db
    .insert(schema.digitalDlSettings)
    .values({ userId })
    .onConflictDoNothing({ target: schema.digitalDlSettings.userId })
    .returning()
  if (created) return created

  const [refetched] = await db
    .select()
    .from(schema.digitalDlSettings)
    .where(eq(schema.digitalDlSettings.userId, userId))
    .limit(1)
  return refetched!
}

/**
 * Portal の公開鍵・電子版書籍メタ・有効期限設定・未同期 PDF を Cloudflare R2 / Workers へ同期する。
 * R2 / Workers 設定が未入力の場合はスキップ結果を返す（throw しないオプション付き）。
 */
export async function syncDigitalDlToCloudflare(
  userId: string,
  options: { throwOnUnconfigured?: boolean } = {},
): Promise<{
  skipped: boolean
  uploadedPdfs: number
  syncedKeys: number
  syncedBooks: number
  warning?: string
}> {
  const db = getDb()
  const settings = await getOrInitDigitalDlSettings(userId)

  const hasR2 =
    Boolean(settings.r2Endpoint.trim()) &&
    Boolean(settings.r2Bucket.trim()) &&
    Boolean(settings.r2AccessKeyId.trim()) &&
    Boolean(settings.r2SecretAccessKey.trim())
  const hasWorkers =
    Boolean(settings.workerSyncUrl.trim()) && Boolean(settings.workerSyncSecret.trim())

  if (!hasWorkers) {
    if (options.throwOnUnconfigured) {
      throw new ServiceError(
        'VALIDATION_ERROR',
        'Cloudflare Workers の同期先 URL と同期シークレットが設定されていません。',
      )
    }
    return {
      skipped: true,
      uploadedPdfs: 0,
      syncedKeys: 0,
      syncedBooks: 0,
      warning: 'Workers 同期先が未設定のためローカル保存のみ完了しました。',
    }
  }

  const [keys, items] = await Promise.all([
    db
      .select()
      .from(schema.digitalDlSigningKeys)
      .where(eq(schema.digitalDlSigningKeys.userId, userId))
      .orderBy(asc(schema.digitalDlSigningKeys.keySeq)),
    db
      .select()
      .from(schema.items)
      .where(and(eq(schema.items.userId, userId), isNotNull(schema.items.digitalDlSeq)))
      .orderBy(asc(schema.items.digitalDlSeq)),
  ])

  let uploadedPdfs = 0
  if (hasR2) {
    for (const item of items) {
      if (
        !item.digitalDlSeq ||
        !item.digitalDlPdfKey ||
        !item.digitalDlPdfSha256 ||
        item.deletedAt !== null
      ) {
        continue
      }
      if (item.digitalDlR2SyncedSha256 === item.digitalDlPdfSha256 && item.digitalDlR2Key) {
        continue
      }
      const obj = await getReceiptImageFromSeaweed(item.digitalDlPdfKey)
      if (!obj) continue

      const r2Key = `books/${userId}/${item.digitalDlSeq}.pdf`
      await uploadPdfToR2({
        endpoint: settings.r2Endpoint,
        bucket: settings.r2Bucket,
        objectKey: r2Key,
        accessKeyId: settings.r2AccessKeyId,
        secretAccessKey: settings.r2SecretAccessKey,
        bytes: obj.bytes,
        sha256Hex: item.digitalDlPdfSha256,
      })
      await db
        .update(schema.items)
        .set({
          digitalDlR2Key: r2Key,
          digitalDlR2SyncedSha256: item.digitalDlPdfSha256,
        })
        .where(eq(schema.items.id, item.id))
      item.digitalDlR2Key = r2Key
      item.digitalDlR2SyncedSha256 = item.digitalDlPdfSha256
      uploadedPdfs += 1
    }
  }

  const booksPayload = items
    .filter(item => item.digitalDlSeq !== null && item.digitalDlR2Key)
    .map(item => ({
      itemSeq: item.digitalDlSeq!,
      title: item.name,
      r2ObjectKey: item.digitalDlR2Key!,
      pdfFilename: item.digitalDlPdfFilename || `book-${item.digitalDlSeq}.pdf`,
      fileSize: item.digitalDlPdfSize ?? 0,
      sha256: item.digitalDlPdfSha256 ?? '',
      enabled: item.digitalDlEnabled && item.deletedAt === null && Boolean(item.digitalDlPdfKey),
      updatedAt: item.updatedAt.toISOString(),
    }))

  const keysPayload = keys.map(k => ({
    keySeq: k.keySeq,
    publicKey: k.publicKey,
    status: k.status === 'revoked' ? ('revoked' as const) : ('active' as const),
    createdAt: k.createdAt.toISOString(),
    revokedAt: k.revokedAt ? k.revokedAt.toISOString() : null,
  }))

  const syncRes = await pushDigitalDlStateToWorkers({
    workerSyncUrl: settings.workerSyncUrl,
    workerSyncSecret: settings.workerSyncSecret,
    payload: {
      expireDays: settings.expireDays,
      maxDownloads: settings.maxDownloads,
      signingKeys: keysPayload,
      books: booksPayload,
    },
  })

  await db
    .update(schema.digitalDlSettings)
    .set({ lastSyncedAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.digitalDlSettings.userId, userId))

  return {
    skipped: false,
    uploadedPdfs,
    syncedKeys: syncRes.syncedKeys,
    syncedBooks: syncRes.syncedBooks,
  }
}
