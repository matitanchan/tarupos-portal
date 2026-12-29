import { and, eq } from 'drizzle-orm'
import { getDb } from '../../db'
import * as schema from '../../db/schema'
import { ServiceError } from '../../services/errors'
import { upsertOwnedPasskeyMeta } from '../../services/passkeyMetaService'
import { parseWithValidation, passkeyMetaSchema } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const rawBody = await readBody(event)
    const body = parseWithValidation(passkeyMetaSchema, rawBody ?? {})

    const db = getDb()
    try {
      return await db.transaction(async (tx) => {
        const repo = {
          async findPasskeyByIdAndUser(passkeyId: string, userId: string) {
            const rows = await tx
              .select({ id: schema.passkey.id, userId: schema.passkey.userId })
              .from(schema.passkey)
              .where(and(eq(schema.passkey.id, passkeyId), eq(schema.passkey.userId, userId)))
              .limit(1)
            return rows[0] ?? null
          },
          async countAdminPasskeys(userId: string) {
            const rows = await tx
              .select({ passkeyId: schema.passkeyMeta.passkeyId })
              .from(schema.passkeyMeta)
              .where(
                and(
                  eq(schema.passkeyMeta.userId, userId),
                  eq(schema.passkeyMeta.role, 'admin'),
                ),
              )
            return rows.length
          },
          async findMetaByPasskeyId(passkeyId: string) {
            const rows = await tx
              .select({
                passkeyId: schema.passkeyMeta.passkeyId,
                userId: schema.passkeyMeta.userId,
                role: schema.passkeyMeta.role,
                label: schema.passkeyMeta.label,
              })
              .from(schema.passkeyMeta)
              .where(eq(schema.passkeyMeta.passkeyId, passkeyId))
              .limit(1)
            const row = rows[0]
            if (!row) return null
            return {
              passkeyId: row.passkeyId,
              userId: row.userId,
              role: row.role === 'pos_terminal' ? ('pos_terminal' as const) : ('admin' as const),
              label: row.label,
            }
          },
          async upsertMeta(record: {
            passkeyId: string
            userId: string
            role: 'admin' | 'pos_terminal'
            label: string
          }) {
            await tx
              .insert(schema.passkeyMeta)
              .values({
                passkeyId: record.passkeyId,
                userId: record.userId,
                role: record.role,
                label: record.label,
              })
              .onConflictDoUpdate({
                target: schema.passkeyMeta.passkeyId,
                set: { role: record.role, label: record.label },
                where: eq(schema.passkeyMeta.userId, record.userId),
              })
          },
        }

        return await upsertOwnedPasskeyMeta(repo, {
          userId: authUser.userId,
          passkeyId: body?.passkeyId,
          role: body?.role,
          label: body?.label,
        })
      })
    } catch (err) {
      // 上限超過 (CONFLICT) かつ未分類の passkey のみ孤立レコードを自動クリーンアップ
      if (err instanceof ServiceError && err.code === 'CONFLICT' && body?.passkeyId) {
        const existingMeta = await db
          .select({ passkeyId: schema.passkeyMeta.passkeyId })
          .from(schema.passkeyMeta)
          .where(eq(schema.passkeyMeta.passkeyId, body.passkeyId))
          .limit(1)
        if (existingMeta.length === 0) {
          await db
            .delete(schema.passkey)
            .where(
              and(
                eq(schema.passkey.id, body.passkeyId),
                eq(schema.passkey.userId, authUser.userId),
              ),
            )
        }
      }
      throw err
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
