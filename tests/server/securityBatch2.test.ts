import { describe, expect, it } from 'vitest'
import { validateAuthSecret } from '~/server/services/authConfigPolicy'
import { isAllowedBetterAuthPath } from '~/server/services/authRoutingPolicy'
import { ServiceError } from '~/server/services/errors'
import {
  ALLOWED_POS_SCOPES,
  filterAllowedScopes,
  hasRequiredScopes,
} from '~/server/services/oauthPolicy'
import {
  createInMemoryPasskeyRevocationRepository,
  revokePasskeyForUser,
} from '~/server/services/passkeyRevocationService'
import {
  checkContentLengthLimit,
  createInMemoryRateLimiter,
  resolveRateLimitTier,
} from '~/server/services/rateLimitPolicy'
import { buildSecurityHeaders } from '~/server/services/securityHeadersPolicy'
import {
  createEventForUser,
  createInMemoryStoreEventRepository,
  createStoreForUser,
  MAX_EVENTS_PER_USER,
  MAX_STORES_PER_USER,
} from '~/server/services/storeEventService'
import {
  createInMemoryTerminalRepository,
  MAX_TERMINALS_PER_USER,
  registerTerminalForUser,
} from '~/server/services/terminalService'
import {
  detectImageMimeFromMagicBytes,
  eventCreateSchema,
  storeCreateSchema,
  uuidSchema,
} from '~/server/services/validationSchemas'
import { toH3Error } from '~/server/utils/httpError'
import { resolveRouteGuardRedirect } from '~/utils/routeGuard'

describe('Batch 2 (P1 / P3) セキュリティ・バリデーション TDD テスト', () => {
  describe('SEC-07: パスキー失効時の最後管理者保護 ＆ セッション/OAuth 連鎖失効', () => {
    it('最後の admin パスキー削除は 409 CONFLICT で拒否される', async () => {
      const repo = createInMemoryPasskeyRevocationRepository({
        passkeys: [
          { id: 'pk-admin-1', userId: 'user-a', role: 'admin' },
          { id: 'pk-pos-1', userId: 'user-a', role: 'pos_terminal' },
        ],
        sessions: [{ id: 'sess-1', userId: 'user-a', passkeyId: 'pk-admin-1' }],
        oauthAccessTokens: [{ id: 'at-1', sessionId: 'sess-1', revoked: null }],
        oauthRefreshTokens: [{ id: 'rt-1', sessionId: 'sess-1', revoked: null }],
      })

      let caught: unknown
      try {
        await revokePasskeyForUser(repo, { userId: 'user-a', passkeyId: 'pk-admin-1' })
      } catch (e) {
        caught = e
      }
      expect(caught).toBeInstanceOf(ServiceError)
      expect((caught as ServiceError).code).toBe('CONFLICT')
      expect((caught as ServiceError).statusCode).toBe(409)
      expect(repo.snapshot().passkeys).toHaveLength(2)
      expect(repo.snapshot().sessions).toHaveLength(1)
    })

    it('pos_terminal パスキー削除時、紐づく session 削除と OAuth アクセストークン／リフレッシュトークン連鎖失効が行われる', async () => {
      const repo = createInMemoryPasskeyRevocationRepository({
        passkeys: [
          { id: 'pk-admin-1', userId: 'user-a', role: 'admin' },
          { id: 'pk-pos-1', userId: 'user-a', role: 'pos_terminal' },
        ],
        sessions: [
          { id: 'sess-admin', userId: 'user-a', passkeyId: 'pk-admin-1' },
          { id: 'sess-pos', userId: 'user-a', passkeyId: 'pk-pos-1' },
        ],
        oauthAccessTokens: [
          { id: 'at-admin', sessionId: 'sess-admin', revoked: null },
          { id: 'at-pos', sessionId: 'sess-pos', revoked: null },
        ],
        oauthRefreshTokens: [
          { id: 'rt-admin', sessionId: 'sess-admin', revoked: null },
          { id: 'rt-pos', sessionId: 'sess-pos', revoked: null },
        ],
      })

      await revokePasskeyForUser(repo, { userId: 'user-a', passkeyId: 'pk-pos-1' })

      const snap = repo.snapshot()
      expect(snap.passkeys.map(p => p.id)).toEqual(['pk-admin-1'])
      expect(snap.sessions.map(s => s.id)).toEqual(['sess-admin'])
      expect(snap.oauthAccessTokens.find(t => t.id === 'at-pos')?.revoked).not.toBeNull()
      expect(snap.oauthRefreshTokens.find(t => t.id === 'rt-pos')?.revoked).not.toBeNull()
      // 別パスキー（管理者）のトークンは影響を受けないこと
      expect(snap.oauthAccessTokens.find(t => t.id === 'at-admin')?.revoked).toBeNull()
      expect(snap.oauthRefreshTokens.find(t => t.id === 'rt-admin')?.revoked).toBeNull()
    })

    it('他ユーザーのパスキー削除は NOT_FOUND で拒否される', async () => {
      const repo = createInMemoryPasskeyRevocationRepository({
        passkeys: [{ id: 'pk-b', userId: 'user-b', role: 'pos_terminal' }],
      })

      await expect(
        revokePasskeyForUser(repo, { userId: 'user-a', passkeyId: 'pk-b' }),
      ).rejects.toThrowError(/NOT_FOUND/)
    })
  })

  describe('SEC-08: Better Auth oauthProvider 移行（スコープ検証・Allowlist）', () => {
    it('許可スコープホワイトリスト外のスコープを除外する', () => {
      const filtered = filterAllowedScopes([
        'openid',
        'pos:stores:read',
        'admin:super',
        'pos:events:write',
      ])
      expect(filtered).toEqual(['openid', 'pos:stores:read'])
      expect(ALLOWED_POS_SCOPES).toContain('pos:terminals:register')
    })

    it('必須スコープがすべて付与されている場合のみ true を返す', () => {
      expect(
        hasRequiredScopes(['openid', 'pos:stores:read', 'pos:events:read'], ['pos:stores:read']),
      ).toBe(true)
      expect(
        hasRequiredScopes(
          ['openid', 'pos:stores:read'],
          ['pos:stores:read', 'pos:terminals:register'],
        ),
      ).toBe(false)
    })

    it('Better Auth oauthProvider の公式エンドポイントのみ Allowlist で許可し、動的クライアント登録等は拒否する', () => {
      expect(isAllowedBetterAuthPath('/api/auth/oauth2/authorize')).toBe(true)
      expect(isAllowedBetterAuthPath('/api/auth/oauth2/consent')).toBe(true)
      expect(isAllowedBetterAuthPath('/api/auth/oauth2/token')).toBe(true)
      expect(isAllowedBetterAuthPath('/api/auth/oauth2/revoke')).toBe(true)
      expect(isAllowedBetterAuthPath('/api/auth/oauth2/userinfo')).toBe(true)
      expect(isAllowedBetterAuthPath('/api/auth/.well-known/openid-configuration')).toBe(true)

      // 動的クライアント登録や管理 API は引き続き遮断
      expect(isAllowedBetterAuthPath('/api/auth/oauth2/register')).toBe(false)
      expect(isAllowedBetterAuthPath('/api/auth/oauth2/create-client')).toBe(false)
      expect(isAllowedBetterAuthPath('/api/auth/oauth2/delete-client')).toBe(false)
    })
  })

  describe('SEC-09 & REQ-02: Zod バリデーション・Magic Bytes・レート制限・リソース上限', () => {
    it('UUID バリデーションが正当な UUID を通して不正文字列を拒否する', () => {
      expect(uuidSchema.safeParse('550e8400-e29b-41d4-a716-446655440000').success).toBe(true)
      expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false)
      expect(uuidSchema.safeParse("1' OR '1'='1").success).toBe(false)
    })

    it('店舗スキーマが文字数上限・website スキーム（http/https のみ）・メールアドレスを検証する', () => {
      expect(
        storeCreateSchema.safeParse({
          storeName: 'TechlaBeyond',
          website: 'https://example.com',
          mailAddr: 'info@example.com',
          headerMessage: 'いらっしゃいませ',
        }).success,
      ).toBe(true)

      // javascript: スキームは拒否
      expect(
        storeCreateSchema.safeParse({
          storeName: 'TechlaBeyond',
          website: 'javascript:alert(1)',
        }).success,
      ).toBe(false)

      // 100 文字超の storeName は拒否
      expect(
        storeCreateSchema.safeParse({
          storeName: 'あ'.repeat(101),
        }).success,
      ).toBe(false)
    })

    it('イベントスキーマが YYYY-MM-DD 日付形式と status enum を検証する', () => {
      expect(
        eventCreateSchema.safeParse({
          eventName: 'C109',
          eventDate: '2026-12-30',
          status: 'scheduled',
        }).success,
      ).toBe(true)

      expect(
        eventCreateSchema.safeParse({
          eventName: 'C109',
          eventDate: '2026/12/30',
          status: 'scheduled',
        }).success,
      ).toBe(false)

      expect(
        eventCreateSchema.safeParse({
          eventName: 'C109',
          status: 'invalid_status',
        }).success,
      ).toBe(false)
    })

    it('Magic Bytes 検証が PNG / JPEG / WebP を判定し、偽装ファイルを拒否する', () => {
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
      const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
      const webpBytes = new Uint8Array([
        0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      ])
      const fakeHtml = new TextEncoder().encode('<html><script>alert(1)</script></html>')

      expect(detectImageMimeFromMagicBytes(pngBytes)).toBe('image/png')
      expect(detectImageMimeFromMagicBytes(jpegBytes)).toBe('image/jpeg')
      expect(detectImageMimeFromMagicBytes(webpBytes)).toBe('image/webp')
      expect(detectImageMimeFromMagicBytes(fakeHtml)).toBeNull()
    })

    it('レート制限が認証系パスを厳格（20 req/min）に制限し、超過時に retryAfterSeconds を返す', () => {
      expect(resolveRateLimitTier('/api/onboarding/register').maxRequests).toBe(20)
      expect(resolveRateLimitTier('/api/auth/oauth2/token').maxRequests).toBe(20)
      expect(resolveRateLimitTier('/api/stores').maxRequests).toBe(120)

      const limiter = createInMemoryRateLimiter()
      const now = 1_700_000_000_000
      for (let i = 0; i < 20; i++) {
        expect(limiter.consume('ip:1.2.3.4:auth', 20, 60_000, now).allowed).toBe(true)
      }
      const blocked = limiter.consume('ip:1.2.3.4:auth', 20, 60_000, now)
      expect(blocked.allowed).toBe(false)
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0)

      // ウィンドウ経過後は再度許可される
      expect(limiter.consume('ip:1.2.3.4:auth', 20, 60_000, now + 61_000).allowed).toBe(true)
    })

    it('Content-Length 事前チェックが JSON 256KB 超・画像 5.5MB 超を拒否する', () => {
      expect(checkContentLengthLimit('/api/stores', 1024).allowed).toBe(true)
      expect(checkContentLengthLimit('/api/stores', 300 * 1024).allowed).toBe(false)
      expect(
        checkContentLengthLimit('/api/stores/550e8400-e29b-41d4-a716-446655440000/receipt-image', 4 * 1024 * 1024)
          .allowed,
      ).toBe(true)
      expect(
        checkContentLengthLimit('/api/stores/550e8400-e29b-41d4-a716-446655440000/receipt-image', 6 * 1024 * 1024)
          .allowed,
      ).toBe(false)
    })

    it('1 アカウントあたりの店舗・イベント・端末の上限超過を拒否する', async () => {
      const storeRepo = createInMemoryStoreEventRepository()
      let firstStoreId = ''
      for (let i = 0; i < MAX_STORES_PER_USER; i++) {
        const s = await createStoreForUser(storeRepo, 'user-limit', { storeName: `店舗${i}` })
        if (i === 0) firstStoreId = s.id
      }
      await expect(
        createStoreForUser(storeRepo, 'user-limit', { storeName: '上限超過店舗' }),
      ).rejects.toThrowError(/VALIDATION_ERROR/)

      for (let i = 0; i < MAX_EVENTS_PER_USER; i++) {
        await createEventForUser(storeRepo, 'user-limit', firstStoreId, { eventName: `イベント${i}` })
      }
      await expect(
        createEventForUser(storeRepo, 'user-limit', firstStoreId, { eventName: '上限超過イベント' }),
      ).rejects.toThrowError(/VALIDATION_ERROR/)

      const termRepo = createInMemoryTerminalRepository()
      for (let i = 0; i < MAX_TERMINALS_PER_USER; i++) {
        await registerTerminalForUser(termRepo, {
          userId: 'user-limit',
          deviceUid: `550e8400-e29b-41d4-a716-${String(i).padStart(12, '0')}`,
        })
      }
      await expect(
        registerTerminalForUser(termRepo, {
          userId: 'user-limit',
          deviceUid: '550e8400-e29b-41d4-a716-999999999999',
        }),
      ).rejects.toThrowError(/VALIDATION_ERROR/)
    })
  })

  describe('SEC-10: セキュリティヘッダ・500 エラーマスク・本番シークレット検証', () => {
    it('Clickjacking 対策を含むセキュリティヘッダを構築し、本番 HTTPS 時のみ HSTS を付与する', () => {
      const devHeaders = buildSecurityHeaders({
        nodeEnv: 'development',
        appUrl: 'http://localhost:30505',
      })
      expect(devHeaders['X-Frame-Options']).toBe('DENY')
      expect(devHeaders['X-Content-Type-Options']).toBe('nosniff')
      expect(devHeaders['Content-Security-Policy']).toContain("frame-ancestors 'none'")
      expect(devHeaders['Strict-Transport-Security']).toBeUndefined()

      const prodHeaders = buildSecurityHeaders({
        nodeEnv: 'production',
        appUrl: 'https://portal.example.com',
      })
      expect(prodHeaders['Strict-Transport-Security']).toContain('max-age=')
    })

    it('/vault/handoff のみ connect-src に http://127.0.0.1:* を許可し、他ページは厳格に維持する', () => {
      const handoffHeaders = buildSecurityHeaders({
        nodeEnv: 'production',
        appUrl: 'https://portal.example.com',
        pathname: '/vault/handoff',
      })
      expect(handoffHeaders['Content-Security-Policy']).toContain(
        "connect-src 'self' http://127.0.0.1:*",
      )

      const settingsHeaders = buildSecurityHeaders({
        nodeEnv: 'production',
        appUrl: 'https://portal.example.com',
        pathname: '/settings',
      })
      expect(settingsHeaders['Content-Security-Policy']).not.toContain('127.0.0.1')
    })

    it('toH3Error は予期しない例外の詳細メッセージをマスクし固定メッセージを返す', () => {
      const h3Err = toH3Error(new Error('Postgres error: invalid input syntax for type uuid: "abc"'))
      expect(h3Err.statusCode).toBe(500)
      const data = h3Err.data as { error: { code: string; message: string } }
      expect(data.error.code).toBe('INTERNAL_SERVER_ERROR')
      expect(data.error.message).toBe('サーバー内部エラーが発生しました。')
      expect(data.error.message).not.toContain('Postgres')
      expect(data.error.message).not.toContain('uuid')
    })

    it('validateAuthSecret は本番環境でプレースホルダや 32 文字未満のシークレットを拒否する', () => {
      expect(() =>
        validateAuthSecret('change-me-in-production-32chars-minimum', 'production'),
      ).toThrowError()
      expect(() =>
        validateAuthSecret('dev-secret-change-in-production-32chars', 'production'),
      ).toThrowError()
      expect(() => validateAuthSecret('short-secret', 'production')).toThrowError()

      expect(() =>
        validateAuthSecret('9f8e7d6c5b4a3210fedcba9876543210abcdef0123456789', 'production'),
      ).not.toThrow()
      expect(() => validateAuthSecret('dev-secret', 'development')).not.toThrow()
    })
  })

  describe('REQ-01: グローバルルート認証ガード', () => {
    it('未ログイン時は公開ルート以外を /login?redirect=... へ誘導する', () => {
      expect(resolveRouteGuardRedirect({ path: '/login', fullPath: '/login', user: null })).toBeNull()
      expect(
        resolveRouteGuardRedirect({ path: '/register', fullPath: '/register', user: null }),
      ).toBeNull()
      expect(
        resolveRouteGuardRedirect({ path: '/stores', fullPath: '/stores?tab=1', user: null }),
      ).toBe('/login?redirect=%2Fstores%3Ftab%3D1')
      expect(
        resolveRouteGuardRedirect({ path: '/products', fullPath: '/products', user: null }),
      ).toBe('/login?redirect=%2Fproducts')
    })

    it('仮登録ユーザー（passkeyRegistered=false）は /register 以外へのアクセスを /register へ誘導する', () => {
      const provisional = { passkeyRegistered: false }
      expect(
        resolveRouteGuardRedirect({ path: '/stores', fullPath: '/stores', user: provisional }),
      ).toBe('/register')
      expect(
        resolveRouteGuardRedirect({ path: '/register', fullPath: '/register', user: provisional }),
      ).toBeNull()
    })

    it('本登録済み管理者ユーザーは保護ルートへそのままアクセスできる', () => {
      const authedAdmin = { passkeyRegistered: true, passkeyRole: 'admin' as const }
      expect(
        resolveRouteGuardRedirect({ path: '/stores', fullPath: '/stores', user: authedAdmin }),
      ).toBeNull()
      expect(
        resolveRouteGuardRedirect({
          path: '/oauth/consent',
          fullPath: '/oauth/consent',
          user: authedAdmin,
        }),
      ).toBeNull()
    })

    it('子端末パスキー (pos_terminal) は /oauth/consent と /account のみ許可し、管理画面は /login?error=admin_required へ拒否する', () => {
      const posUser = { passkeyRegistered: true, passkeyRole: 'pos_terminal' as const }
      expect(
        resolveRouteGuardRedirect({
          path: '/oauth/consent',
          fullPath: '/oauth/consent?client_id=tarupos-client',
          user: posUser,
        }),
      ).toBeNull()
      expect(
        resolveRouteGuardRedirect({ path: '/account', fullPath: '/account', user: posUser }),
      ).toBeNull()
      expect(
        resolveRouteGuardRedirect({ path: '/stores', fullPath: '/stores', user: posUser }),
      ).toBe('/login?error=admin_required')
      expect(
        resolveRouteGuardRedirect({ path: '/employees', fullPath: '/employees', user: posUser }),
      ).toBe('/login?error=admin_required')
    })
  })
})
