import { ServiceError } from './errors'
import type { PasskeyRole } from './passkeyPolicy'

export interface PasskeyRevocationRepository {
  findOwnedPasskeyWithRole(
    userId: string,
    passkeyId: string,
  ): Promise<{ id: string; userId: string; role: PasskeyRole } | null>
  countAdminPasskeys(userId: string): Promise<number>
  findSessionIdsByPasskeyId(passkeyId: string): Promise<string[]>
  revokeOAuthTokensBySessionIds(sessionIds: string[], revokedAt: Date): Promise<void>
  deleteSessionsByIds(sessionIds: string[]): Promise<void>
  deletePasskey(userId: string, passkeyId: string): Promise<void>
}

export interface InMemoryPasskeyRevocationSeed {
  passkeys?: Array<{ id: string; userId: string; role: PasskeyRole }>
  sessions?: Array<{ id: string; userId: string; passkeyId: string | null }>
  oauthAccessTokens?: Array<{ id: string; sessionId: string | null; revoked: Date | null }>
  oauthRefreshTokens?: Array<{ id: string; sessionId: string | null; revoked: Date | null }>
}

export function createInMemoryPasskeyRevocationRepository(
  seed: InMemoryPasskeyRevocationSeed = {},
): PasskeyRevocationRepository & {
  snapshot: () => {
    passkeys: Array<{ id: string; userId: string; role: PasskeyRole }>
    sessions: Array<{ id: string; userId: string; passkeyId: string | null }>
    oauthAccessTokens: Array<{ id: string; sessionId: string | null; revoked: Date | null }>
    oauthRefreshTokens: Array<{ id: string; sessionId: string | null; revoked: Date | null }>
  }
} {
  let passkeys = (seed.passkeys ?? []).map(p => ({ ...p }))
  let sessions = (seed.sessions ?? []).map(s => ({ ...s }))
  const oauthAccessTokens = (seed.oauthAccessTokens ?? []).map(t => ({ ...t }))
  const oauthRefreshTokens = (seed.oauthRefreshTokens ?? []).map(t => ({ ...t }))

  return {
    async findOwnedPasskeyWithRole(userId, passkeyId) {
      const found = passkeys.find(p => p.id === passkeyId && p.userId === userId)
      return found ? { ...found } : null
    },
    async countAdminPasskeys(userId) {
      return passkeys.filter(p => p.userId === userId && p.role === 'admin').length
    },
    async findSessionIdsByPasskeyId(passkeyId) {
      return sessions.filter(s => s.passkeyId === passkeyId).map(s => s.id)
    },
    async revokeOAuthTokensBySessionIds(sessionIds, revokedAt) {
      const idSet = new Set(sessionIds)
      for (const at of oauthAccessTokens) {
        if (at.sessionId && idSet.has(at.sessionId) && at.revoked === null) {
          at.revoked = revokedAt
        }
      }
      for (const rt of oauthRefreshTokens) {
        if (rt.sessionId && idSet.has(rt.sessionId) && rt.revoked === null) {
          rt.revoked = revokedAt
        }
      }
    },
    async deleteSessionsByIds(sessionIds) {
      const idSet = new Set(sessionIds)
      sessions = sessions.filter(s => !idSet.has(s.id))
    },
    async deletePasskey(userId, passkeyId) {
      passkeys = passkeys.filter(p => !(p.id === passkeyId && p.userId === userId))
    },
    snapshot() {
      return {
        passkeys: passkeys.map(p => ({ ...p })),
        sessions: sessions.map(s => ({ ...s })),
        oauthAccessTokens: oauthAccessTokens.map(t => ({ ...t })),
        oauthRefreshTokens: oauthRefreshTokens.map(t => ({ ...t })),
      }
    },
  }
}

export async function revokePasskeyForUser(
  repo: PasskeyRevocationRepository,
  params: { userId: string; passkeyId: string; now?: Date },
): Promise<void> {
  const passkeyId = params.passkeyId.trim()
  if (!passkeyId) {
    throw new ServiceError('VALIDATION_ERROR', 'passkeyId は必須です。')
  }

  const target = await repo.findOwnedPasskeyWithRole(params.userId, passkeyId)
  if (!target) {
    throw new ServiceError('NOT_FOUND', '対象のパスキーが見つかりません。')
  }

  if (target.role === 'admin') {
    const adminCount = await repo.countAdminPasskeys(params.userId)
    if (adminCount <= 1) {
      throw new ServiceError(
        'CONFLICT',
        '最後の管理者パスキーは削除できません。先に別の管理者パスキーを登録してください。',
      )
    }
  }

  const revokedAt = params.now ?? new Date()
  const sessionIds = await repo.findSessionIdsByPasskeyId(passkeyId)
  if (sessionIds.length > 0) {
    await repo.revokeOAuthTokensBySessionIds(sessionIds, revokedAt)
    await repo.deleteSessionsByIds(sessionIds)
  }

  await repo.deletePasskey(params.userId, passkeyId)
}
