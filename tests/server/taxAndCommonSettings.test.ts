import { describe, expect, it } from 'vitest'
import {
  commonSettingsPutSchema,
  taxRateCreateSchema,
  taxRateUpdateSchema,
} from '../../server/services/masterValidationSchemas'
import { posMasterPushSchema } from '../../server/services/posMasterPushSchema'

describe('Batch B: 税率マスタ ＆ 共通運用設定（SSRF防止）TDD テスト', () => {
  describe('税率マスタバリデーション', () => {
    it('0〜100% の税率と 1 文字必須の記号を許可し、2 文字以上の記号・負数・100超・制御文字を拒否する', () => {
      expect(
        taxRateCreateSchema.safeParse({
          name: '標準税率10%',
          taxRate: 10,
          symbol: '標',
          isDefault: false,
        }).success,
      ).toBe(true)
      expect(taxRateUpdateSchema.safeParse({ taxRate: 8, symbol: '軽' }).success).toBe(true)

      // 記号 2 文字以上・空文字は拒否
      expect(taxRateCreateSchema.safeParse({ name: '標準税率10%', taxRate: 10, symbol: '10' }).success).toBe(false)
      expect(taxRateCreateSchema.safeParse({ name: '標準税率10%', taxRate: 10, symbol: '' }).success).toBe(false)

      expect(taxRateCreateSchema.safeParse({ name: '負税率', taxRate: -1, symbol: 'x' }).success).toBe(false)
      expect(taxRateCreateSchema.safeParse({ name: '過大税率', taxRate: 101, symbol: 'x' }).success).toBe(false)
      expect(taxRateCreateSchema.safeParse({ name: '改行\n税', taxRate: 10, symbol: 'x' }).success).toBe(false)
    })
  })

  describe('共通運用設定バリデーション（Discord Webhook SSRF 防止）', () => {
    it('正規の Discord Webhook URL と空文字のみ許可し、外部・内部メタデータ URL を拒否する', () => {
      expect(
        commonSettingsPutSchema.safeParse({
          autoLogoutValue: '300',
          selfCheckoutUnlockPattern: 'LRL',
          discordWebhookStaffCall: 'https://discord.com/api/webhooks/1234567890/AbCdEf_123-xyz',
          discordWebhookError: '',
          discordWebhookTransaction: null,
          discordWebhookInspection: 'https://discordapp.com/api/webhooks/9876543210/token_01',
          discordWebhookOther: '',
          discordNotifyReceiptDsl: true,
        }).success,
      ).toBe(true)

      // SSRF 試行（AWS メタデータ・別ホスト・HTTP）はすべて拒否
      for (const badUrl of [
        'http://169.254.169.254/latest/meta-data/',
        'https://evil.example.com/api/webhooks/123/abc',
        'http://discord.com/api/webhooks/123/abc',
        'javascript:alert(1)',
      ]) {
        expect(
          commonSettingsPutSchema.safeParse({
            autoLogoutValue: '0',
            selfCheckoutUnlockPattern: '',
            discordWebhookStaffCall: badUrl,
            discordNotifyReceiptDsl: false,
          }).success,
        ).toBe(false)
      }
    })
  })

  describe('POS Push スキーマの taxRates / commonSettings 対応', () => {
    it('accountMasters に taxRates と commonSettings を含めて受理できる', () => {
      const parsed = posMasterPushSchema.safeParse({
        storeId: '550e8400-e29b-41d4-a716-446655440001',
        accountMasters: {
          employees: [],
          departments: [],
          items: [],
          paymentGroups: [],
          paymentMethods: [],
          taxRates: [
            {
              id: '00000000-0000-4000-8000-000000000000',
              name: '非課税',
              taxRate: 0,
              symbol: '非',
              isDefault: true,
            },
          ],
          commonSettings: {
            autoLogoutValue: '600',
            selfCheckoutUnlockPattern: 'LRRL',
            discordWebhookStaffCall: 'https://discord.com/api/webhooks/111/aaa',
            discordWebhookError: null,
            discordWebhookTransaction: null,
            discordWebhookInspection: null,
            discordWebhookOther: null,
            discordNotifyReceiptDsl: false,
          },
        },
        storeMasters: {
          menuKeys: [],
          menuKeyItems: [],
          bundleDiscountRules: [],
          cashlessDiscountSetting: { isEnabled: false, discountType: 'percent', discountValue: 0 },
        },
      })
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.accountMasters.taxRates).toHaveLength(1)
        expect(parsed.data.accountMasters.commonSettings?.autoLogoutValue).toBe('600')
      }
    })
  })
})
