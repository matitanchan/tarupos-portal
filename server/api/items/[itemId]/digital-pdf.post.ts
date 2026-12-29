import { and, eq, isNull } from 'drizzle-orm'
import { getDb } from '../../../db/index'
import * as schema from '../../../db/schema'
import {
  allocateNextItemSeqInDb,
  syncDigitalDlToCloudflare,
} from '../../../db/digitalDlRepository'
import { uploadDigitalDlPdfToSeaweed } from '../../../lib/storage'
import { validateDigitalDlPdfUpload } from '../../../services/digitalDlService'
import { ServiceError } from '../../../services/errors'
import { assertValidUuid } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const itemId = assertValidUuid(getRouterParam(event, 'itemId'), 'itemId')

    const db = getDb()
    const [existing] = await db
      .select()
      .from(schema.items)
      .where(
        and(
          eq(schema.items.id, itemId),
          eq(schema.items.userId, authUser.userId),
          isNull(schema.items.deletedAt),
        ),
      )
      .limit(1)
    if (!existing) {
      throw new ServiceError('NOT_FOUND', '対象の商品が見つかりません。')
    }

    const parts = await readMultipartFormData(event)
    const filePart = parts?.find(p => p.name === 'file' || p.filename)
    if (!filePart || !filePart.data) {
      throw new ServiceError('VALIDATION_ERROR', 'PDF ファイルを選択してください。')
    }

    const bytes = new Uint8Array(filePart.data)
    validateDigitalDlPdfUpload(bytes, bytes.byteLength)

    const seq = existing.digitalDlSeq ?? (await allocateNextItemSeqInDb(authUser.userId))
    const uploaded = await uploadDigitalDlPdfToSeaweed({
      userId: authUser.userId,
      itemId,
      bytes,
    })

    const safeFilename = (filePart.filename || `book-${seq}.pdf`)
      .replace(/[\x00-\x1f\x7f]/g, '')
      .trim()
      .slice(0, 200) || `book-${seq}.pdf`

    const [updated] = await db
      .update(schema.items)
      .set({
        digitalDlEnabled: true,
        digitalDlSeq: seq,
        digitalDlPdfKey: uploaded.key,
        digitalDlPdfFilename: safeFilename,
        digitalDlPdfSize: bytes.byteLength,
        digitalDlPdfSha256: uploaded.sha256,
        digitalDlR2SyncedSha256: null,
        version: existing.version + 1,
        updatedAt: new Date(),
      })
      .where(eq(schema.items.id, itemId))
      .returning()

    let syncResult: Awaited<ReturnType<typeof syncDigitalDlToCloudflare>> | null = null
    let syncError: string | null = null
    try {
      syncResult = await syncDigitalDlToCloudflare(authUser.userId)
    } catch (err) {
      syncError = err instanceof Error ? err.message : 'Cloudflare 同期に失敗しました。'
    }

    return {
      item: {
        id: updated!.id,
        digitalDlEnabled: updated!.digitalDlEnabled,
        digitalDlSeq: updated!.digitalDlSeq,
        digitalDlPdfFilename: updated!.digitalDlPdfFilename,
        digitalDlPdfSize: updated!.digitalDlPdfSize,
        digitalDlR2Synced: Boolean(
          updated!.digitalDlPdfSha256 &&
            updated!.digitalDlR2SyncedSha256 === updated!.digitalDlPdfSha256,
        ),
      },
      syncResult,
      syncError,
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
