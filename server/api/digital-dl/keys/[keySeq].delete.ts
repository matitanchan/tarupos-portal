import { and, eq } from 'drizzle-orm'
import { getDb } from '../../../db/index'
import * as schema from '../../../db/schema'
import { syncDigitalDlToCloudflare } from '../../../db/digitalDlRepository'
import { MAX_DIGITAL_DL_SEQ, MIN_DIGITAL_DL_SEQ } from '../../../services/digitalDlService'
import { ServiceError } from '../../../services/errors'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const rawSeq = getRouterParam(event, 'keySeq') ?? ''
    if (!/^\d+$/.test(rawSeq)) {
      throw new ServiceError('VALIDATION_ERROR', 'keySeq の形式が不正です。')
    }
    const keySeq = Number.parseInt(rawSeq, 10)
    if (keySeq < MIN_DIGITAL_DL_SEQ || keySeq > MAX_DIGITAL_DL_SEQ) {
      throw new ServiceError('VALIDATION_ERROR', 'keySeq が範囲外です。')
    }

    const db = getDb()
    const [existing] = await db
      .select()
      .from(schema.digitalDlSigningKeys)
      .where(
        and(
          eq(schema.digitalDlSigningKeys.userId, authUser.userId),
          eq(schema.digitalDlSigningKeys.keySeq, keySeq),
        ),
      )
      .limit(1)
    if (!existing) {
      throw new ServiceError('NOT_FOUND', '対象の署名鍵が見つかりません。')
    }

    await db
      .update(schema.digitalDlSigningKeys)
      .set({ status: 'revoked', revokedAt: new Date() })
      .where(eq(schema.digitalDlSigningKeys.id, existing.id))

    let syncError: string | null = null
    try {
      await syncDigitalDlToCloudflare(authUser.userId)
    } catch (err) {
      syncError = err instanceof Error ? err.message : 'Workers 同期に失敗しました。'
    }

    return { ok: true, keySeq, syncError }
  } catch (err) {
    throw toH3Error(err)
  }
})
