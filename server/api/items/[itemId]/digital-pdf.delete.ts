import { and, eq, isNull } from 'drizzle-orm'
import { getDb } from '../../../db/index'
import * as schema from '../../../db/schema'
import { syncDigitalDlToCloudflare } from '../../../db/digitalDlRepository'
import { deleteReceiptImageFromSeaweed } from '../../../lib/storage'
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

    if (existing.digitalDlPdfKey) {
      await deleteReceiptImageFromSeaweed(existing.digitalDlPdfKey).catch(() => {})
    }

    // digitalDlSeq は欠番として保持し、再利用されないようにそのまま残す
    await db
      .update(schema.items)
      .set({
        digitalDlEnabled: false,
        digitalDlPdfKey: null,
        digitalDlPdfFilename: null,
        digitalDlPdfSize: null,
        digitalDlPdfSha256: null,
        digitalDlR2SyncedSha256: null,
        version: existing.version + 1,
        updatedAt: new Date(),
      })
      .where(eq(schema.items.id, itemId))

    await syncDigitalDlToCloudflare(authUser.userId).catch(() => {})

    return { ok: true, digitalDlSeq: existing.digitalDlSeq }
  } catch (err) {
    throw toH3Error(err)
  }
})
