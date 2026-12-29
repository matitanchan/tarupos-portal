import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { hashOAuthToken } from '~/server/utils/tokenHash'
import { resolveSafeRedirectTarget } from '~/utils/safeRedirect'

describe('Batch 3 (P2) Portal セキュリティ TDD テスト', () => {
  describe('SEC-11: OAuth トークンハッシュの HMAC-SHA256 化', () => {
    it('単純 SHA-256 ではなくサーバーシークレット付き HMAC-SHA256 を生成する', () => {
      const rawToken = 'sample-oauth-token-123456'
      const plainSha256 = createHash('sha256').update(rawToken).digest('hex')
      const hmacA = hashOAuthToken(rawToken, 'pepper-secret-A')
      const hmacB = hashOAuthToken(rawToken, 'pepper-secret-B')

      expect(hmacA).not.toBe(plainSha256)
      expect(hmacA).not.toBe(hmacB)
      expect(hmacA).toMatch(/^[0-9a-f]{64}$/)
    })
  })

  describe('SEC-12: Open Redirect 防止 (resolveSafeRedirectTarget)', () => {
    it('正当な同一オリジン相対パスは許可する', () => {
      expect(resolveSafeRedirectTarget('/stores')).toBe('/stores')
      expect(resolveSafeRedirectTarget('/oauth/consent?client_id=tarupos-client')).toBe(
        '/oauth/consent?client_id=tarupos-client',
      )
      expect(resolveSafeRedirectTarget('/api/auth/oauth2/authorize?state=abc')).toBe(
        '/api/auth/oauth2/authorize?state=abc',
      )
    })

    it('プロトコル相対 URL・バックスラッシュ・外部 URL・制御文字は /stores へフォールバックする', () => {
      const dangerous = [
        '//evil.example.com',
        '///evil.example.com',
        '/\\evil.example.com',
        'https://evil.example.com',
        'javascript:alert(1)',
        '/stores\r\nSet-Cookie: hacked=1',
        '',
        undefined,
        null,
      ]
      for (const target of dangerous) {
        expect(resolveSafeRedirectTarget(target)).toBe('/stores')
      }
    })
  })
})
