import { describe, expect, it } from 'vitest'
import { resolvePaymentServerEndpointForUpsert } from '../../server/db/taxAndCommonRepository'
import { commonSettingsPutSchema } from '../../server/services/masterValidationSchemas'
import { posMasterPushSchema } from '../../server/services/posMasterPushSchema'

describe('決済端末サーバーエンドポイント (paymentServerEndpoint) TDD テスト', () => {
  describe('commonSettingsPutSchema バリデーション', () => {
    it('wss://・ループバック ws://・空文字・null・省略をすべて受理し、空文字は null に正規化する', () => {
      for (const validUrl of [
        'wss://payment.example.com/ws',
        'ws://localhost:8080/ws',
        'ws://127.0.0.1:8080',
        'ws://[::1]:8080',
      ]) {
        const parsed = commonSettingsPutSchema.safeParse({
          autoLogoutValue: '0',
          selfCheckoutUnlockPattern: 'LRL',
          paymentServerEndpoint: validUrl,
          discordNotifyReceiptDsl: false,
        })
        expect(parsed.success, `Expected valid: ${validUrl}`).toBe(true)
        if (parsed.success) {
          expect(parsed.data.paymentServerEndpoint).toBe(validUrl)
        }
      }

      for (const emptyInput of ['', null, undefined]) {
        const parsed = commonSettingsPutSchema.safeParse({
          autoLogoutValue: '0',
          selfCheckoutUnlockPattern: 'LRL',
          ...(emptyInput === undefined ? {} : { paymentServerEndpoint: emptyInput }),
          discordNotifyReceiptDsl: false,
        })
        expect(parsed.success).toBe(true)
        if (parsed.success) {
          expect(parsed.data.paymentServerEndpoint).toBeNull()
        }
      }
    })

    it('非ループバック平文 ws://・不正スキーム・埋込認証情報・制御文字・512 文字超をすべて拒否する', () => {
      const tooLong = `wss://payment.example.com/${'a'.repeat(500)}`
      for (const badUrl of [
        'ws://payment.example.com/ws',
        'ws://192.168.1.10:8080',
        'https://payment.example.com',
        'http://localhost:8080',
        'javascript:alert(1)',
        'wss://user:pass@payment.example.com/ws',
        'wss://payment.example.com/ws\r\n',
        tooLong,
      ]) {
        const parsed = commonSettingsPutSchema.safeParse({
          autoLogoutValue: '0',
          selfCheckoutUnlockPattern: 'LRL',
          paymentServerEndpoint: badUrl,
          discordNotifyReceiptDsl: false,
        })
        expect(parsed.success, `Expected invalid: ${badUrl}`).toBe(false)
      }
    })
  })

  describe('posMasterPushSchema 連携', () => {
    const basePushPayload = (paymentServerEndpoint: string | null) => ({
      storeId: '550e8400-e29b-41d4-a716-446655440001',
      accountMasters: {
        employees: [],
        departments: [],
        items: [],
        paymentGroups: [],
        paymentMethods: [],
        taxRates: [],
        commonSettings: {
          autoLogoutValue: '0',
          selfCheckoutUnlockPattern: 'LRL',
          discordWebhookStaffCall: null,
          discordWebhookError: null,
          discordWebhookTransaction: null,
          discordWebhookInspection: null,
          discordWebhookOther: null,
          discordNotifyReceiptDsl: false,
          paymentServerEndpoint,
        },
      },
      storeMasters: {
        menuKeys: [],
        menuKeyItems: [],
        bundleDiscountRules: [],
        cashlessDiscountSetting: { isEnabled: false, discountType: 'percent', discountValue: 0 },
      },
    })

    it('有効な paymentServerEndpoint を受理し、不正な URL を拒否する', () => {
      const ok = posMasterPushSchema.safeParse(basePushPayload('wss://pay.example.com/ws'))
      expect(ok.success).toBe(true)
      if (ok.success) {
        expect(ok.data.accountMasters.commonSettings?.paymentServerEndpoint).toBe(
          'wss://pay.example.com/ws',
        )
      }

      const ng = posMasterPushSchema.safeParse(basePushPayload('ws://evil.example.com/ws'))
      expect(ng.success).toBe(false)
    })
  })

  describe('resolvePaymentServerEndpointForUpsert 保護ロジック', () => {
    it('Web 更新 (preserveIfNull: false) では null による明示クリアを許可する', () => {
      expect(
        resolvePaymentServerEndpointForUpsert({
          existingValue: 'wss://existing.example.com/ws',
          incomingValue: null,
          preserveIfNull: false,
        }),
      ).toBeNull()
    })

    it('POS Push (preserveIfNull: true) では null で既存値を消さず、有効 URL のときのみ更新する', () => {
      expect(
        resolvePaymentServerEndpointForUpsert({
          existingValue: 'wss://existing.example.com/ws',
          incomingValue: null,
          preserveIfNull: true,
        }),
      ).toBe('wss://existing.example.com/ws')

      expect(
        resolvePaymentServerEndpointForUpsert({
          existingValue: 'wss://existing.example.com/ws',
          incomingValue: 'wss://updated.example.com/ws',
          preserveIfNull: true,
        }),
      ).toBe('wss://updated.example.com/ws')
    })
  })
})
