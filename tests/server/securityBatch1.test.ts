import { describe, expect, it } from 'vitest'
import * as schema from '~/server/db/schema'
import {
  extractSessionTokenFromSetCookie,
  isAllowedBetterAuthPath,
  normalizeAuthPath,
} from '~/server/services/authRoutingPolicy'
import { ServiceError } from '~/server/services/errors'
import {
  completeOnboardingRegistration,
  createInMemoryOnboardingRepository,
  resolveOwnedPasskeyForOnboarding,
  startOnboardingRegistration,
} from '~/server/services/onboardingService'
import {
  createInMemoryPasskeyMetaRepository,
  upsertOwnedPasskeyMeta,
} from '~/server/services/passkeyMetaService'
import {
  canManagePasskey,
  canRegisterPasskey,
  isPasskeyManagementPath,
  isPasskeyRegistrationPath,
} from '~/server/services/passkeyPolicy'
import { validateTerminalContextOwnership } from '~/server/services/terminalService'

describe('Batch 1 (P0) セキュリティ・バグ修正 TDD テスト', () => {
  describe('BUG-01: schema.ts の session import', () => {
    it('sessionPasskeyRoles テーブル定義が ReferenceError なしで参照できる', () => {
      expect(schema.sessionPasskeyRoles).toBeDefined()
      expect(schema.session).toBeDefined()
    })
  })

  describe('SEC-01: POST /api/passkeys/meta の他ユーザー passkeyId 上書き防止 (IDOR)', () => {
    it('本人所有の passkeyId であればロール・ラベルを更新できる', async () => {
      const repo = createInMemoryPasskeyMetaRepository([
        { id: 'pk-user-a', userId: 'user-a' },
      ])

      const result = await upsertOwnedPasskeyMeta(repo, {
        userId: 'user-a',
        passkeyId: 'pk-user-a',
        role: 'pos_terminal',
        label: 'レジ1号機用',
      })

      expect(result).toEqual({
        passkeyId: 'pk-user-a',
        role: 'pos_terminal',
        label: 'レジ1号機用',
      })
      const saved = await repo.findMetaByPasskeyId('pk-user-a')
      expect(saved?.role).toBe('pos_terminal')
      expect(saved?.label).toBe('レジ1号機用')
    })

    it('他ユーザー所有の passkeyId を指定すると NOT_FOUND で拒否され、他ユーザーのロールは変更されない', async () => {
      const repo = createInMemoryPasskeyMetaRepository(
        [
          { id: 'pk-user-a', userId: 'user-a' },
          { id: 'pk-user-b', userId: 'user-b' },
        ],
        [
          { passkeyId: 'pk-user-b', userId: 'user-b', role: 'admin', label: 'Bの管理者鍵' },
        ],
      )

      await expect(
        upsertOwnedPasskeyMeta(repo, {
          userId: 'user-a',
          passkeyId: 'pk-user-b',
          role: 'pos_terminal',
          label: '乗っ取りラベル',
        }),
      ).rejects.toThrowError(/NOT_FOUND/)

      // B のロールとラベルが改ざんされていないこと
      const savedB = await repo.findMetaByPasskeyId('pk-user-b')
      expect(savedB?.role).toBe('admin')
      expect(savedB?.label).toBe('Bの管理者鍵')
    })

    it('存在しない passkeyId は NOT_FOUND で拒否される', async () => {
      const repo = createInMemoryPasskeyMetaRepository([])

      await expect(
        upsertOwnedPasskeyMeta(repo, {
          userId: 'user-a',
          passkeyId: 'pk-unknown',
          role: 'admin',
          label: '不明',
        }),
      ).rejects.toThrowError(/NOT_FOUND/)
    })
  })

  describe('SEC-02: 子端末パスキー (pos_terminal) によるパスキー追加・削除バイパス防止', () => {
    it('パスキー登録系・管理系パスを正しく識別できる', () => {
      expect(isPasskeyRegistrationPath('/api/auth/passkey/generate-register-options')).toBe(true)
      expect(isPasskeyRegistrationPath('/api/auth/passkey/verify-registration')).toBe(true)
      expect(isPasskeyRegistrationPath('/api/auth/passkey/verify-authentication')).toBe(false)

      expect(isPasskeyManagementPath('/api/auth/passkey/delete-passkey')).toBe(true)
      expect(isPasskeyManagementPath('/api/auth/passkey/update-passkey')).toBe(true)
      expect(isPasskeyManagementPath('/api/auth/passkey/generate-register-options')).toBe(false)
    })

    it('pos_terminal ロールはパスキー登録も管理（削除・更新）も拒否される', () => {
      const ctx = {
        passkeyRegistered: true,
        passkeyRole: 'pos_terminal' as const,
        hasActivePendingRegistration: false,
        passkeyCount: 2,
      }
      expect(canRegisterPasskey(ctx)).toBe(false)
      expect(canManagePasskey(ctx)).toBe(false)
    })

    it('admin ロール（本登録済み）はパスキー登録・管理ともに許可される', () => {
      const ctx = {
        passkeyRegistered: true,
        passkeyRole: 'admin' as const,
        hasActivePendingRegistration: false,
        passkeyCount: 1,
      }
      expect(canRegisterPasskey(ctx)).toBe(true)
      expect(canManagePasskey(ctx)).toBe(true)
    })

    it('有効な仮登録中セッション（passkey 0 件）は新規登録のみ許可され、削除・更新は拒否される', () => {
      const ctx = {
        passkeyRegistered: false,
        passkeyRole: null,
        hasActivePendingRegistration: true,
        passkeyCount: 0,
      }
      expect(canRegisterPasskey(ctx)).toBe(true)
      expect(canManagePasskey(ctx)).toBe(false)
    })

    it('期限切れの仮登録や passkey がすでに存在する未認証相当は新規登録も拒否される', () => {
      expect(
        canRegisterPasskey({
          passkeyRegistered: false,
          passkeyRole: null,
          hasActivePendingRegistration: false,
          passkeyCount: 0,
        }),
      ).toBe(false)

      expect(
        canRegisterPasskey({
          passkeyRegistered: false,
          passkeyRole: null,
          hasActivePendingRegistration: true,
          passkeyCount: 1,
        }),
      ).toBe(false)
    })
  })

  describe('SEC-03: パスキーログイン時の Set-Cookie からのセッショントークン一意抽出', () => {
    it('better-auth.session_token の署名付き Cookie 値から生トークンを抽出できる', () => {
      const headers = [
        'other=123; Path=/',
        'better-auth.session_token=tok_admin_12345.sig_abcdef; Path=/; HttpOnly; SameSite=Lax',
      ]
      expect(extractSessionTokenFromSetCookie(headers)).toBe('tok_admin_12345')
    })

    it('__Secure-better-auth.session_token および URL エンコード済みの値も抽出できる', () => {
      const headers = [
        '__Secure-better-auth.session_token=tok_pos_67890%2Esig_xyz; Path=/; HttpOnly; Secure',
      ]
      expect(extractSessionTokenFromSetCookie(headers)).toBe('tok_pos_67890')
    })

    it('並行ログインの 2 レスポンスからそれぞれ独立したトークンを抽出できる', () => {
      const adminToken = extractSessionTokenFromSetCookie([
        'better-auth.session_token=sess_admin_aaa.sig1; HttpOnly',
      ])
      const posToken = extractSessionTokenFromSetCookie([
        'better-auth.session_token=sess_pos_bbb.sig2; HttpOnly',
      ])
      expect(adminToken).toBe('sess_admin_aaa')
      expect(posToken).toBe('sess_pos_bbb')
      expect(adminToken).not.toBe(posToken)
    })

    it('セッション Cookie が含まれない場合は null を返す', () => {
      expect(extractSessionTokenFromSetCookie(['foo=bar; Path=/'])).toBeNull()
      expect(extractSessionTokenFromSetCookie([])).toBeNull()
    })
  })

  describe('SEC-04: Better Auth パス正規化と Allowlist 制御', () => {
    it('末尾スラッシュ除去と小文字化でパスを正規化する', () => {
      expect(normalizeAuthPath('/api/auth/SIGN-UP/EMAIL/')).toBe('/api/auth/sign-up/email')
      expect(normalizeAuthPath('/api/auth/passkey/verify-authentication///')).toBe(
        '/api/auth/passkey/verify-authentication',
      )
    })

    it('メール／パスワード系・パスワードリセット系・末尾スラッシュ・大文字変形をすべて拒否する', () => {
      const blocked = [
        '/api/auth/sign-up/email',
        '/api/auth/sign-up/email/',
        '/api/auth/SIGN-IN/EMAIL',
        '/api/auth/sign-in/email/',
        '/api/auth/forget-password',
        '/api/auth/reset-password',
        '/api/auth/change-password',
        '/api/auth/change-email',
        '/api/auth/unknown-endpoint',
      ]
      for (const path of blocked) {
        expect(isAllowedBetterAuthPath(path)).toBe(false)
      }
    })

    it('許可リスト上のパスキー・セッション・JWKS エンドポイントのみ許可する', () => {
      const allowed = [
        '/api/auth/get-session',
        '/api/auth/sign-out',
        '/api/auth/ok',
        '/api/auth/jwks',
        '/api/auth/token',
        '/api/auth/passkey/generate-register-options',
        '/api/auth/passkey/verify-registration',
        '/api/auth/passkey/generate-authenticate-options',
        '/api/auth/passkey/verify-authentication',
        '/api/auth/passkey/list-user-passkeys',
        '/api/auth/passkey/delete-passkey',
        '/api/auth/passkey/update-passkey',
      ]
      for (const path of allowed) {
        expect(isAllowedBetterAuthPath(path)).toBe(true)
      }
    })
  })

  describe('SEC-05: PATCH /api/terminals/:terminalId/context のクロスアカウント検証 (IDOR)', () => {
    const stores = new Map([
      ['store-a1', { id: 'store-a1', userId: 'user-a', deletedAt: null }],
      ['store-a-del', { id: 'store-a-del', userId: 'user-a', deletedAt: '2026-01-01T00:00:00Z' }],
      ['store-b1', { id: 'store-b1', userId: 'user-b', deletedAt: null }],
    ])
    const events = new Map([
      ['event-a1', { id: 'event-a1', userId: 'user-a', storeId: 'store-a1', deletedAt: null }],
      [
        'event-a-other-store',
        { id: 'event-a-other-store', userId: 'user-a', storeId: 'store-a2', deletedAt: null },
      ],
      [
        'event-a-del',
        {
          id: 'event-a-del',
          userId: 'user-a',
          storeId: 'store-a1',
          deletedAt: '2026-01-01T00:00:00Z',
        },
      ],
      ['event-b1', { id: 'event-b1', userId: 'user-b', storeId: 'store-b1', deletedAt: null }],
    ])
    const lookup = {
      findActiveStoreByIdAndUser: async (storeId: string, userId: string) => {
        const s = stores.get(storeId)
        return s && s.userId === userId && s.deletedAt === null ? s : null
      },
      findActiveEventByIdAndUser: async (eventId: string, userId: string) => {
        const e = events.get(eventId)
        return e && e.userId === userId && e.deletedAt === null ? e : null
      },
    }

    it('本人所有かつ未削除の店舗・紐づくイベントは許可される', async () => {
      await expect(
        validateTerminalContextOwnership(lookup, {
          userId: 'user-a',
          currentStoreId: 'store-a1',
          currentEventId: 'event-a1',
        }),
      ).resolves.toBeUndefined()
    })

    it('storeId / eventId が両方 null（解除）の場合は許可される', async () => {
      await expect(
        validateTerminalContextOwnership(lookup, {
          userId: 'user-a',
          currentStoreId: null,
          currentEventId: null,
        }),
      ).resolves.toBeUndefined()
    })

    it('他アカウントの storeId または論理削除済み storeId は NOT_FOUND で拒否される', async () => {
      await expect(
        validateTerminalContextOwnership(lookup, {
          userId: 'user-a',
          currentStoreId: 'store-b1',
          currentEventId: null,
        }),
      ).rejects.toThrowError(/NOT_FOUND/)

      await expect(
        validateTerminalContextOwnership(lookup, {
          userId: 'user-a',
          currentStoreId: 'store-a-del',
          currentEventId: null,
        }),
      ).rejects.toThrowError(/NOT_FOUND/)
    })

    it('他アカウントの eventId または論理削除済み eventId は NOT_FOUND で拒否される', async () => {
      await expect(
        validateTerminalContextOwnership(lookup, {
          userId: 'user-a',
          currentStoreId: 'store-a1',
          currentEventId: 'event-b1',
        }),
      ).rejects.toThrowError(/NOT_FOUND/)

      await expect(
        validateTerminalContextOwnership(lookup, {
          userId: 'user-a',
          currentStoreId: 'store-a1',
          currentEventId: 'event-a-del',
        }),
      ).rejects.toThrowError(/NOT_FOUND/)
    })

    it('選択中の店舗に属さないイベントを指定した場合は VALIDATION_ERROR で拒否される', async () => {
      await expect(
        validateTerminalContextOwnership(lookup, {
          userId: 'user-a',
          currentStoreId: 'store-a1',
          currentEventId: 'event-a-other-store',
        }),
      ).rejects.toThrowError(/VALIDATION_ERROR/)
    })
  })

  describe('SEC-06: 仮登録の有効期限検証・passkeyId 所有確認', () => {
    it('仮登録の有効期限（15分）を過ぎている場合は EXPIRED (410) で拒否され仮登録が削除される', async () => {
      const repo = createInMemoryOnboardingRepository()
      const started = await startOnboardingRegistration(repo, {
        circleName: '期限テストサークル',
        email: 'expired@techlabeyond.local',
        adminName: '管理者',
      })

      const after16Min = new Date(Date.now() + 16 * 60 * 1000)
      let caught: unknown
      try {
        await completeOnboardingRegistration(repo, {
          userId: started.user.id,
          passkeyId: 'pk-valid',
          hasRegisteredPasskeyInDb: true,
          now: after16Min,
        })
      } catch (e) {
        caught = e
      }

      expect(caught).toBeInstanceOf(ServiceError)
      expect((caught as ServiceError).code).toBe('EXPIRED')
      expect((caught as ServiceError).statusCode).toBe(410)

      // 期限切れ仮登録が削除されていること
      const remaining = await repo.findPendingByUserId(started.user.id)
      expect(remaining).toBeNull()
    })

    it('他ユーザーの passkeyId を渡した本登録は FORBIDDEN で拒否される', () => {
      expect(() =>
        resolveOwnedPasskeyForOnboarding({
          requestedPasskeyId: 'pk-other-user',
          ownedPasskeyIds: ['pk-own-1'],
        }),
      ).toThrowError(/FORBIDDEN/)
    })

    it('passkeyId 省略時は DB 上の本人所有パスキー ID が採用される', () => {
      expect(
        resolveOwnedPasskeyForOnboarding({
          requestedPasskeyId: undefined,
          ownedPasskeyIds: ['pk-own-1'],
        }),
      ).toBe('pk-own-1')
    })

    it('本人所有のパスキーが 0 件の場合は PASSKEY_REQUIRED で拒否される', () => {
      expect(() =>
        resolveOwnedPasskeyForOnboarding({
          requestedPasskeyId: 'pk-any',
          ownedPasskeyIds: [],
        }),
      ).toThrowError(/PASSKEY_REQUIRED/)
    })
  })
})
