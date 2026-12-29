import type { H3Event } from 'h3'
import { eq } from 'drizzle-orm'
import { auth } from '../lib/auth'
import { getDb } from '../db'
import * as schema from '../db/schema'
import { ServiceError } from '../services/errors'
import { hasRequiredScopes } from '../services/oauthPolicy'
import {
  assertAdminAccess,
  assertPosOidcAccess,
  type AuthenticatedSessionContext,
  type PasskeyRole,
} from '../services/passkeyPolicy'
import { hashOAuthToken } from './tokenHash'

export interface ResolvedAuthUser extends AuthenticatedSessionContext {
  email: string
  name: string
  authSource: 'session' | 'oauth_bearer'
  scopes?: string[]
}

export async function requireAuthUser(
  event: H3Event,
  options: { requireAdmin?: boolean; requiredScopes?: readonly string[] } = {},
): Promise<ResolvedAuthUser> {
  const authHeader = getHeader(event, 'authorization')
  const db = getDb()

  // 1. POS 端末からの OAuth 2.0 Bearer トークン検証（Better Auth oauthProvider 発行トークン）
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const rawToken = authHeader.slice('Bearer '.length).trim()
    if (!rawToken) {
      throw new ServiceError('UNAUTHORIZED', 'アクセストークンが空です。')
    }
    const tokenHash = hashOAuthToken(rawToken)
    const tokenRows = await db
      .select()
      .from(schema.oauthAccessToken)
      .where(eq(schema.oauthAccessToken.token, tokenHash))
      .limit(1)
    const tokenRow = tokenRows[0]
    if (!tokenRow || !tokenRow.userId || tokenRow.revoked) {
      throw new ServiceError('UNAUTHORIZED', 'アクセストークンが無効です。')
    }
    if (tokenRow.expiresAt && tokenRow.expiresAt < new Date()) {
      throw new ServiceError('UNAUTHORIZED', 'アクセストークンの有効期限が切れています。')
    }

    // SEC-08: エンドポイントが要求する OAuth 2.0 スコープを厳密に検証
    const grantedScopes = tokenRow.scopes ?? []
    if (options.requiredScopes && !hasRequiredScopes(grantedScopes, options.requiredScopes)) {
      throw new ServiceError('FORBIDDEN', 'この操作に必要な OAuth スコープが付与されていません。')
    }

    const userRows = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.id, tokenRow.userId))
      .limit(1)
    const userRow = userRows[0]
    if (!userRow) {
      throw new ServiceError('UNAUTHORIZED', 'ユーザーが見つかりません。')
    }

    const resolved: ResolvedAuthUser = {
      userId: userRow.id,
      email: userRow.email,
      name: userRow.name,
      passkeyRole: 'pos_terminal',
      passkeyRegistered: true,
      authSource: 'oauth_bearer',
      scopes: grantedScopes,
    }
    if (options.requireAdmin) {
      assertAdminAccess(resolved)
    } else {
      assertPosOidcAccess(resolved)
    }
    return resolved
  }

  // 2. Web 管理画面からの Better Auth Cookie セッション検証
  const session = await auth.api.getSession({
    headers: event.headers,
  })
  if (!session?.user) {
    throw new ServiceError('UNAUTHORIZED', 'ログインが必要です。')
  }

  const pkRows = await db
    .select({ id: schema.passkey.id })
    .from(schema.passkey)
    .where(eq(schema.passkey.userId, session.user.id))
    .limit(1)

  // セッションに紐づくパスキーロールを取得（未記録時は最小権限 pos_terminal へフォールバック）
  const roleRows = await db
    .select({ role: schema.sessionPasskeyRoles.role })
    .from(schema.sessionPasskeyRoles)
    .where(eq(schema.sessionPasskeyRoles.sessionId, session.session.id))
    .limit(1)
  const sessionRole: PasskeyRole =
    roleRows[0]?.role === 'admin' ? 'admin' : 'pos_terminal'

  const resolved: ResolvedAuthUser = {
    userId: session.user.id,
    email: session.user.email,
    name: session.user.name,
    passkeyRole: sessionRole,
    passkeyRegistered: pkRows.length > 0,
    authSource: 'session',
  }

  if (options.requireAdmin) {
    assertAdminAccess(resolved)
  } else {
    assertPosOidcAccess(resolved)
  }
  return resolved
}
