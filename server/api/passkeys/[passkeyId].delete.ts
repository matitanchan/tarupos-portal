import { and, eq, inArray } from 'drizzle-orm'
import { getDb } from '../../db'
import * as schema from '../../db/schema'
import type { PasskeyRole } from '../../services/passkeyPolicy'
import { revokePasskeyForUser } from '../../services/passkeyRevocationService'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const passkeyId = getRouterParam(event, 'passkeyId') ?? ''
    const db = getDb()

    // SEC-07: 最後の管理者パスキー保護＋セッションおよび紐づく OAuth トークンの連鎖失効
    await db.transaction(async (tx) => {
      await revokePasskeyForUser(
        {
          async findOwnedPasskeyWithRole(userId, targetPasskeyId) {
            const pkRows = await tx
              .select({ id: schema.passkey.id, userId: schema.passkey.userId })
              .from(schema.passkey)
              .where(
                and(eq(schema.passkey.id, targetPasskeyId), eq(schema.passkey.userId, userId)),
              )
              .limit(1)
            const pk = pkRows[0]
            if (!pk) return null

            const metaRows = await tx
              .select({ role: schema.passkeyMeta.role })
              .from(schema.passkeyMeta)
              .where(eq(schema.passkeyMeta.passkeyId, pk.id))
              .limit(1)
            const role: PasskeyRole =
              metaRows[0]?.role === 'admin' ? 'admin' : 'pos_terminal'
            return { id: pk.id, userId: pk.userId, role }
          },
          async countAdminPasskeys(userId) {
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
          async findSessionIdsByPasskeyId(targetPasskeyId) {
            const rows = await tx
              .select({ sessionId: schema.sessionPasskeyRoles.sessionId })
              .from(schema.sessionPasskeyRoles)
              .where(eq(schema.sessionPasskeyRoles.passkeyId, targetPasskeyId))
            return rows.map(r => r.sessionId)
          },
          async revokeOAuthTokensBySessionIds(sessionIds, revokedAt) {
            if (sessionIds.length === 0) return
            await tx
              .update(schema.oauthAccessToken)
              .set({ revoked: revokedAt })
              .where(inArray(schema.oauthAccessToken.sessionId, sessionIds))
            await tx
              .update(schema.oauthRefreshToken)
              .set({ revoked: revokedAt })
              .where(inArray(schema.oauthRefreshToken.sessionId, sessionIds))
          },
          async deleteSessionsByIds(sessionIds) {
            if (sessionIds.length === 0) return
            await tx.delete(schema.session).where(inArray(schema.session.id, sessionIds))
          },
          async deletePasskey(userId, targetPasskeyId) {
            await tx
              .delete(schema.passkeys)
              .where(
                and(
                  eq(schema.passkeys.id, targetPasskeyId),
                  eq(schema.passkeys.userId, userId),
                ),
              )
          },
        },
        {
          userId: authUser.userId,
          passkeyId,
        },
      )
    })

    setResponseStatus(event, 204)
    return null
  } catch (err) {
    throw toH3Error(err)
  }
})
