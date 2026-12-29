import { and, eq, isNull } from 'drizzle-orm'
import { getDb } from '../../../db'
import * as schema from '../../../db/schema'
import { ServiceError } from '../../../services/errors'
import { validateTerminalContextOwnership } from '../../../services/terminalService'
import {
  assertValidUuid,
  parseWithValidation,
  terminalContextPatchSchema,
} from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:terminals:register'],
    })
    const terminalId = assertValidUuid(getRouterParam(event, 'terminalId'), 'terminalId')
    const rawBody = await readBody(event)
    const body = parseWithValidation(terminalContextPatchSchema, rawBody ?? {})

    const db = getDb()
    const existingRows = await db
      .select()
      .from(schema.posTerminals)
      .where(
        and(
          eq(schema.posTerminals.id, terminalId),
          eq(schema.posTerminals.userId, authUser.userId),
          isNull(schema.posTerminals.deletedAt),
        ),
      )
      .limit(1)
    if (existingRows.length === 0) {
      throw new ServiceError('NOT_FOUND', '対象の POS 端末が見つかりません。')
    }

    const currentStoreId = body?.currentStoreId ?? null
    const currentEventId = body?.currentEventId ?? null

    // SEC-05: 指定された storeId / eventId の所有権・未削除・親子整合性を検証
    await validateTerminalContextOwnership(
      {
        async findActiveStoreByIdAndUser(storeId, userId) {
          const rows = await db
            .select({ id: schema.stores.id, userId: schema.stores.userId })
            .from(schema.stores)
            .where(
              and(
                eq(schema.stores.id, storeId),
                eq(schema.stores.userId, userId),
                isNull(schema.stores.deletedAt),
              ),
            )
            .limit(1)
          return rows[0] ?? null
        },
        async findActiveEventByIdAndUser(eventId, userId) {
          const rows = await db
            .select({
              id: schema.events.id,
              userId: schema.events.userId,
              storeId: schema.events.storeId,
            })
            .from(schema.events)
            .where(
              and(
                eq(schema.events.id, eventId),
                eq(schema.events.userId, userId),
                isNull(schema.events.deletedAt),
              ),
            )
            .limit(1)
          return rows[0] ?? null
        },
      },
      {
        userId: authUser.userId,
        currentStoreId,
        currentEventId,
      },
    )

    const now = new Date()
    const updatedRows = await db
      .update(schema.posTerminals)
      .set({
        currentStoreId,
        currentEventId,
        lastSyncedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.posTerminals.id, terminalId),
          eq(schema.posTerminals.userId, authUser.userId),
        ),
      )
      .returning()

    return { terminal: updatedRows[0] }
  } catch (err) {
    throw toH3Error(err)
  }
})
