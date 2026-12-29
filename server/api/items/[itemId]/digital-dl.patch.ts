import { and, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../../../db/index'
import * as schema from '../../../db/schema'
import {
  allocateNextItemSeqInDb,
  syncDigitalDlToCloudflare,
} from '../../../db/digitalDlRepository'
import { ServiceError } from '../../../services/errors'
import { assertValidUuid, parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

const toggleSchema = z.object({
  digitalDlEnabled: z.boolean(),
})

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const itemId = assertValidUuid(getRouterParam(event, 'itemId'), 'itemId')
    const body = parseWithValidation(toggleSchema, (await readBody(event)) ?? {})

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

    let seq = existing.digitalDlSeq
    if (body.digitalDlEnabled && seq === null) {
      seq = await allocateNextItemSeqInDb(authUser.userId)
    }

    const [updated] = await db
      .update(schema.items)
      .set({
        digitalDlEnabled: body.digitalDlEnabled,
        digitalDlSeq: seq,
        version: existing.version + 1,
        updatedAt: new Date(),
      })
      .where(eq(schema.items.id, itemId))
      .returning()

    await syncDigitalDlToCloudflare(authUser.userId).catch(() => {})

    return {
      item: {
        id: updated!.id,
        digitalDlEnabled: updated!.digitalDlEnabled,
        digitalDlSeq: updated!.digitalDlSeq,
      },
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
