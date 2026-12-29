import { describe, expect, it } from 'vitest'
import { buildPosSyncPayload } from '~/utils/posPayload'

describe('buildPosSyncPayload', () => {
  it('packages store info, masters, common settings, and terminal profiles', () => {
    const payload = buildPosSyncPayload({
      storeId: 'c-archive',
      stores: [],
      events: [],
      items: [],
      depts: [],
      taxRates: [],
      menuKeys: [],
      menuKeyItems: [],
      paymentGroups: [],
      paymentMethods: [],
      cashlessDiscountSetting: {
        id: 'default',
        isEnabled: true,
        discountType: 'percent',
        discountValue: 5,
      },
      bundleDiscountRules: [],
      bundleDiscountRuleItems: [],
      employees: [],
      commonSettings: {
        autoLogoutMinutes: 15,
        selfCheckoutPattern: 'standard',
        soundEnabled: true,
        discordWebhooks: {
          sales: '',
          refund: '',
          error: '',
          staffCall: '',
          inspection: '',
        },
      },
      terminalProfiles: [
        {
          id: 'reg-1',
          storeId: 'c-archive',
          registerId: '1',
          name: 'メインレジ #1',
          cashChanger: { enabled: false, endpoint: 'ws://localhost:28080' },
          stripeCredit: { enabled: true, endpoint: 'ws://localhost:9000', readerId: 'tmr_1', apiKey: 'rk_test_12345' },
          receiptPrinter: {
            enabled: true,
            baseUrl: 'http://localhost:8000',
            endpoint80mm: '/print/80',
            endpoint58mm: '/print/58',
            paperSize: '80mm',
          },
          barcodeScanner: { enabled: false, port: '', options: '' },
        },
      ],
    })

    expect(payload.schemaVersion).toBe(9)
    expect(payload.scope.storeId).toBe('c-archive')
    expect(payload.generatedAt).toBeTruthy()
    expect(payload.settings.common.autoLogoutMinutes).toBe(15)
    expect(payload.settings.terminalProfiles).toHaveLength(1)
    expect(payload.settings.terminalProfiles[0]?.stripeCredit.apiKey).toBe('rk_test_12345')
    expect(payload.masters.cashlessDiscountSettings.discountValue).toBe(5)
  })
})
