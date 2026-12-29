import { describe, expect, it } from 'vitest'
import {
  assertAdminAccess,
  assertPosOidcAccess,
  canAccessAdminEndpoint,
  canAuthorizePosOidc,
} from '~/server/services/passkeyPolicy'

describe('パスキーロール制御（管理者パスキー / 子端末用パスキー）', () => {
  it('admin パスキーは管理画面 API と POS OIDC 認可の両方を許可する', () => {
    const session = { userId: 'user-a', passkeyRole: 'admin' as const, passkeyRegistered: true }

    expect(canAccessAdminEndpoint(session)).toBe(true)
    expect(canAuthorizePosOidc(session)).toBe(true)
    expect(() => assertAdminAccess(session)).not.toThrow()
    expect(() => assertPosOidcAccess(session)).not.toThrow()
  })

  it('pos_terminal パスキーは POS OIDC 認可を許可し、管理画面 API は 403 で拒否する', () => {
    const session = {
      userId: 'user-a',
      passkeyRole: 'pos_terminal' as const,
      passkeyRegistered: true,
    }

    expect(canAuthorizePosOidc(session)).toBe(true)
    expect(canAccessAdminEndpoint(session)).toBe(false)
    expect(() => assertPosOidcAccess(session)).not.toThrow()
    expect(() => assertAdminAccess(session)).toThrowError(/FORBIDDEN/)
  })

  it('パスキー未登録のオンボーディング中セッションは管理画面・OIDC ともに拒否する', () => {
    const session = {
      userId: 'user-a',
      passkeyRole: null,
      passkeyRegistered: false,
    }

    expect(canAccessAdminEndpoint(session)).toBe(false)
    expect(canAuthorizePosOidc(session)).toBe(false)
    expect(() => assertAdminAccess(session)).toThrowError(/PASSKEY_REQUIRED|FORBIDDEN/)
    expect(() => assertPosOidcAccess(session)).toThrowError(/PASSKEY_REQUIRED|FORBIDDEN/)
  })
})
