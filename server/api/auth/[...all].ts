import { and, eq } from 'drizzle-orm'
import { getDb } from '../../db'
import * as schema from '../../db/schema'
import { auth, ensureTaruposOAuthClient } from '../../lib/auth'
import {
  extractSessionTokenFromSetCookie,
  isAllowedBetterAuthPath,
  normalizeAuthPath,
} from '../../services/authRoutingPolicy'
import {
  canManagePasskey,
  canRegisterPasskey,
  isPasskeyManagementPath,
  isPasskeyRegistrationPath,
  type PasskeyRole,
} from '../../services/passkeyPolicy'

function createForbiddenAuthError(statusMessage: string, message: string) {
  return createError({
    statusCode: 403,
    statusMessage,
    data: {
      error: {
        code: 'FORBIDDEN',
        message,
      },
    },
  })
}

export default defineEventHandler(async (event) => {
  const url = getRequestURL(event)
  const normalizedPath = normalizeAuthPath(url.pathname)

  // SEC-04: Allowlist 外の Better Auth エンドポイント（メール/パスワード認証・リセット系・変形パス等）をすべて遮断
  if (!isAllowedBetterAuthPath(normalizedPath)) {
    throw createForbiddenAuthError(
      'AUTH_ENDPOINT_DISABLED',
      'この認証エンドポイントは無効です。パスキーでログインしてください。',
    )
  }

  // SEC-08: Better Auth oauthProvider 処理前に tarupos-client を冪等シード
  if (normalizedPath.startsWith('/api/auth/oauth2/')) {
    await ensureTaruposOAuthClient()
  }

  // SEC-02: パスキー登録・管理系エンドポイントの認可検証（pos_terminal ロール等を遮断）
  const isRegistration = isPasskeyRegistrationPath(normalizedPath)
  const isManagement = isPasskeyManagementPath(normalizedPath)
  if (isRegistration || isManagement) {
    const currentSession = await auth.api.getSession({ headers: event.headers })
    if (!currentSession?.user) {
      throw createForbiddenAuthError(
        'PASSKEY_MUTATION_FORBIDDEN',
        'パスキーの登録・管理には有効なセッションが必要です。',
      )
    }

    const db = getDb()
    const [pkRows, roleRows, pendingRows] = await Promise.all([
      db
        .select({ id: schema.passkey.id })
        .from(schema.passkey)
        .where(eq(schema.passkey.userId, currentSession.user.id)),
      db
        .select({ role: schema.sessionPasskeyRoles.role })
        .from(schema.sessionPasskeyRoles)
        .where(eq(schema.sessionPasskeyRoles.sessionId, currentSession.session.id))
        .limit(1),
      db
        .select({ expiresAt: schema.pendingRegistrations.expiresAt })
        .from(schema.pendingRegistrations)
        .where(eq(schema.pendingRegistrations.userId, currentSession.user.id))
        .limit(1),
    ])

    const passkeyCount = pkRows.length
    const passkeyRegistered = passkeyCount > 0
    const passkeyRole: PasskeyRole | null = passkeyRegistered
      ? roleRows[0]?.role === 'admin'
        ? 'admin'
        : 'pos_terminal'
      : null
    const hasActivePendingRegistration =
      pendingRows.length > 0 && pendingRows[0]!.expiresAt.getTime() > Date.now()

    const ctx = {
      passkeyRegistered,
      passkeyRole,
      hasActivePendingRegistration,
      passkeyCount,
    }

    const allowed = isRegistration ? canRegisterPasskey(ctx) : canManagePasskey(ctx)
    if (!allowed) {
      throw createForbiddenAuthError(
        'PASSKEY_MUTATION_FORBIDDEN',
        'この操作には管理者パスキー（または有効な仮登録セッション）が必要です。',
      )
    }
  }

  // SEC-03: パスキーログイン検証時は Set-Cookie から今回発行されたセッショントークンを一意に特定してロールを紐づける
  if (event.method === 'POST' && normalizedPath === '/api/auth/passkey/verify-authentication') {
    const rawBody = await readRawBody(event, 'utf8')
    let credentialId: string | null = null
    if (rawBody) {
      try {
        const parsed = JSON.parse(rawBody) as { response?: { id?: string } }
        credentialId = parsed?.response?.id ?? null
      } catch {
        // ignore
      }
    }

    const originalReq = toWebRequest(event)
    const clonedReq = new Request(originalReq.url, {
      method: originalReq.method,
      headers: originalReq.headers,
      body: rawBody,
    })

    const response = await auth.handler(clonedReq)

    if (response.ok && credentialId) {
      try {
        const setCookies =
          typeof response.headers.getSetCookie === 'function'
            ? response.headers.getSetCookie()
            : [response.headers.get('set-cookie')].filter((v): v is string => Boolean(v))
        const issuedSessionToken = extractSessionTokenFromSetCookie(setCookies)

        if (issuedSessionToken) {
          const db = getDb()
          const pkRows = await db
            .select({ id: schema.passkey.id, userId: schema.passkey.userId })
            .from(schema.passkey)
            .where(eq(schema.passkey.credentialID, credentialId))
            .limit(1)
          const pk = pkRows[0]
          if (pk) {
            const metaRows = await db
              .select({ role: schema.passkeyMeta.role })
              .from(schema.passkeyMeta)
              .where(eq(schema.passkeyMeta.passkeyId, pk.id))
              .limit(1)
            // 明示的に 'admin' が記録されている場合のみ管理者権限、それ以外は最小権限 'pos_terminal'
            const role = metaRows[0]?.role === 'admin' ? 'admin' : 'pos_terminal'

            const targetSessionRows = await db
              .select({ id: schema.session.id })
              .from(schema.session)
              .where(
                and(
                  eq(schema.session.token, issuedSessionToken),
                  eq(schema.session.userId, pk.userId),
                ),
              )
              .limit(1)
            const targetSession = targetSessionRows[0]
            if (targetSession) {
              await db
                .insert(schema.sessionPasskeyRoles)
                .values({
                  sessionId: targetSession.id,
                  passkeyId: pk.id,
                  role,
                })
                .onConflictDoUpdate({
                  target: schema.sessionPasskeyRoles.sessionId,
                  set: { passkeyId: pk.id, role },
                })
            }
          }
        }
      } catch (err) {
        console.error('[passkey-role-binding] failed:', err)
      }
    }

    return response
  }

  return auth.handler(toWebRequest(event))
})
