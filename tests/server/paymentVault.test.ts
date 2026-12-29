import { describe, expect, it } from 'vitest'
import {
  buildVaultAad,
  computeHandoffSasCode,
  decryptVaultPayload,
  encryptHandoffPayload,
  encryptVaultPayload,
  isAllowedVaultHandoffRedirect,
} from '../../app/utils/paymentVaultCrypto'
import { paymentVaultPutSchema } from '../../server/services/paymentVaultSchema'

const USER_A = 'user-abc-123'
const USER_B = 'user-other-999'
const CRED_ID = 'Y3JlZC1pZC0wMDE'

describe('決済 API キー E2EE 暗号化ボルト（WebAuthn PRF + ワンタイム ECDH P-256）TDD テスト', () => {
  describe('ボルト暗号化・復号 ＆ AAD コンテキスト改ざん検知（指摘 #3）', () => {
    it('PRF 出力から HKDF-SHA256 + AES-256-GCM で暗号化・復号でき、AAD 要素の改ざんを検知する', async () => {
      const prfOutput = crypto.getRandomValues(new Uint8Array(32))
      const prfSalt = crypto.getRandomValues(new Uint8Array(32))

      const encrypted = await encryptVaultPayload({
        prfOutput,
        prfSalt,
        userId: USER_A,
        credentialId: CRED_ID,
        payload: {
          stripeApiKey: 'rk_live_test_123456',
          etherscanApiKey: 'ETHERSCAN_KEY_ABC',
        },
      })

      expect(encrypted.iv.length).toBeGreaterThan(10)
      expect(encrypted.ciphertext.length).toBeGreaterThan(20)
      expect(encrypted.ciphertext).not.toContain('rk_live_test_123456')

      // 正常復号
      const decrypted = await decryptVaultPayload({
        prfOutput,
        prfSalt: encrypted.prfSalt,
        iv: encrypted.iv,
        ciphertext: encrypted.ciphertext,
        userId: USER_A,
        credentialId: CRED_ID,
      })
      expect(decrypted.stripeApiKey).toBe('rk_live_test_123456')
      expect(decrypted.etherscanApiKey).toBe('ETHERSCAN_KEY_ABC')

      // userId 改ざん → 復号失敗
      await expect(
        decryptVaultPayload({
          prfOutput,
          prfSalt: encrypted.prfSalt,
          iv: encrypted.iv,
          ciphertext: encrypted.ciphertext,
          userId: USER_B,
          credentialId: CRED_ID,
        }),
      ).rejects.toThrow()

      // credentialId 改ざん → 復号失敗
      await expect(
        decryptVaultPayload({
          prfOutput,
          prfSalt: encrypted.prfSalt,
          iv: encrypted.iv,
          ciphertext: encrypted.ciphertext,
          userId: USER_A,
          credentialId: 'tampered-cred',
        }),
      ).rejects.toThrow()

      // AAD フォーマット確認
      expect(new TextDecoder().decode(buildVaultAad(USER_A, CRED_ID, encrypted.prfSalt))).toBe(
        `tarupos-vault:v1:${USER_A}:${CRED_ID}:${encrypted.prfSalt}`,
      )
    })
  })

  describe('SAS 6 桁確認コード ＆ ワンタイム ECDH P-256 受け渡し（指摘 #1）', () => {
    it('posPubKey + state から決定論的な 6 桁確認コード (XXX-XXX) を生成する', async () => {
      const posKeyPair = await crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveBits'],
      )
      const posPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', posKeyPair.publicKey))
      expect(posPubRaw.byteLength).toBe(65)
      expect(posPubRaw[0]).toBe(0x04)

      const code1 = await computeHandoffSasCode(posPubRaw, 'state-xyz-001')
      const code2 = await computeHandoffSasCode(posPubRaw, 'state-xyz-001')
      const codeDiff = await computeHandoffSasCode(posPubRaw, 'state-xyz-002')

      expect(code1).toMatch(/^\d{3}-\d{3}$/)
      expect(code1).toBe(code2)
      expect(code1).not.toBe(codeDiff)
    })

    it('ECDH P-256 で再暗号化したペイロードを POS 側秘密鍵で正しく復号でき、state 改ざんは失敗する', async () => {
      const posKeyPair = await crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveBits'],
      )
      const posPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', posKeyPair.publicKey))
      const state = 'random-state-token-1234567890'

      const envelope = await encryptHandoffPayload({
        posPubKeyRaw: posPubRaw,
        state,
        payload: {
          stripeApiKey: 'rk_live_handoff_999',
          etherscanApiKey: 'ETH_999',
        },
      })

      expect(envelope.state).toBe(state)
      expect(envelope.ciphertext).not.toContain('rk_live_handoff_999')

      // POS 側相当の復号
      const webPubBytes = Uint8Array.from(
        Buffer.from(envelope.webPubKey.replace(/-/g, '+').replace(/_/g, '/'), 'base64'),
      )
      const webPubKey = await crypto.subtle.importKey(
        'raw',
        webPubBytes,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        [],
      )
      const sharedBits = await crypto.subtle.deriveBits(
        { name: 'ECDH', public: webPubKey },
        posKeyPair.privateKey,
        256,
      )
      const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey'])
      const aesKey = await crypto.subtle.deriveKey(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: new TextEncoder().encode(state),
          info: new TextEncoder().encode('tarupos-vault-handoff-v1'),
        },
        hkdfKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt'],
      )

      const ivBytes = Uint8Array.from(
        Buffer.from(envelope.iv.replace(/-/g, '+').replace(/_/g, '/'), 'base64'),
      )
      const ctBytes = Uint8Array.from(
        Buffer.from(envelope.ciphertext.replace(/-/g, '+').replace(/_/g, '/'), 'base64'),
      )
      const plainBuf = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: ivBytes,
          additionalData: new TextEncoder().encode(`tarupos-handoff:v1:${state}`),
        },
        aesKey,
        ctBytes,
      )
      const decoded = JSON.parse(new TextDecoder().decode(plainBuf))
      expect(decoded.stripeApiKey).toBe('rk_live_handoff_999')
      expect(decoded.etherscanApiKey).toBe('ETH_999')
    })
  })

  describe('redirect 厳格ホワイトリスト検証（指摘 #2: ポート 49152〜65535 制限）', () => {
    it('許可されたループバック範囲と tarupos:// のみ許可し、特権ポート・範囲外・外部 URL を拒否する', () => {
      expect(isAllowedVaultHandoffRedirect('http://127.0.0.1:49152/vault-callback')).toBe(true)
      expect(isAllowedVaultHandoffRedirect('http://127.0.0.1:65535/vault-callback')).toBe(true)
      expect(isAllowedVaultHandoffRedirect('tarupos://vault/callback')).toBe(true)

      for (const bad of [
        'http://127.0.0.1:80/vault-callback',
        'http://127.0.0.1:49151/vault-callback',
        'http://127.0.0.1:65536/vault-callback',
        'http://127.0.0.1:50000/other-path',
        'https://evil.example.com/vault-callback',
        'javascript:alert(1)',
      ]) {
        expect(isAllowedVaultHandoffRedirect(bad)).toBe(false)
      }
    })
  })

  describe('サーバー保存スキーマ検証', () => {
    it('正規の Base64URL ボルトデータを受理し、不正形式を拒否する', () => {
      expect(
        paymentVaultPutSchema.safeParse({
          credentialId: 'cred-id-abc_123',
          prfSalt: 'a'.repeat(43),
          iv: 'b'.repeat(16),
          ciphertext: 'c'.repeat(64),
          hasStripeApiKey: true,
          hasEtherscanApiKey: false,
        }).success,
      ).toBe(true)

      expect(
        paymentVaultPutSchema.safeParse({
          credentialId: '',
          prfSalt: 'not base64url!!!',
          iv: 'b',
          ciphertext: '',
          hasStripeApiKey: false,
          hasEtherscanApiKey: false,
        }).success,
      ).toBe(false)
    })
  })
})
