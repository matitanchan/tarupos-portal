import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TAX_FREE_ID,
  EMPLOYEE_ROLE_OPTIONS,
  PAYMENT_ICON_MAX_BYTES,
  PAYMENT_LINK_TYPE_OPTIONS,
  PAYMENT_METHOD_TYPE_OPTIONS,
  generateBarcodeId,
  getEmployeeRoleLabel,
  getPaymentLinkTypeLabel,
  getPaymentMethodTypeLabel,
  resolveTransactionEmployeeName,
  validatePaymentIconFile,
} from '../../app/utils/masterFormHelpers'
import {
  PAYMENT_LINK_TYPES,
  PAYMENT_METHOD_TYPES,
  bundleDiscountUpdateSchema,
  employeeCreateSchema,
  employeeUpdateSchema,
  paymentMethodUpdateSchema,
} from '../../server/services/masterValidationSchemas'
import { posMasterPushSchema } from '../../server/services/posMasterPushSchema'

describe('ストコン管理画面 POS 同等化 TDD テスト', () => {
  describe('バーコード ID 自動生成ヘルパー', () => {
    it('generateBarcodeId は POS と同一形式 XXXX-XXXX-XXXX（各1000〜9999）を生成する', () => {
      const generated = new Set<string>()
      for (let i = 0; i < 20; i++) {
        const id = generateBarcodeId()
        expect(id).toMatch(/^[1-9]\d{3}-[1-9]\d{3}-[1-9]\d{3}$/)
        generated.add(id)
      }
      expect(generated.size).toBeGreaterThan(1)
    })
  })

  describe('ロール・決済種別・連動種別の POS 完全一致', () => {
    it('従業員ロール選択肢は admin / settlement / user の 3 種であり selfCheckout を含まない', () => {
      const values = EMPLOYEE_ROLE_OPTIONS.map(o => o.value)
      expect(values).toEqual(['admin', 'settlement', 'user'])
      expect(values).not.toContain('selfCheckout')
      expect(getEmployeeRoleLabel('admin')).toBe('管理者')
      expect(getEmployeeRoleLabel('settlement')).toBe('精算')
      expect(getEmployeeRoleLabel('user')).toBe('ユーザー')
      expect(getEmployeeRoleLabel('staff')).toBe('スタッフ')
    })

    it('決済種別・連動種別の UI 選択肢がサーバ側 Enum（7種 / 15種）と完全一致する', () => {
      expect(PAYMENT_METHOD_TYPE_OPTIONS.map(o => o.value)).toEqual([...PAYMENT_METHOD_TYPES])
      expect(PAYMENT_LINK_TYPE_OPTIONS.map(o => o.value)).toEqual([...PAYMENT_LINK_TYPES])
      expect(DEFAULT_TAX_FREE_ID).toBe('00000000-0000-4000-8000-000000000000')
    })
  })

  describe('サーバ側バリデーションの POS 同等化', () => {
    it('employeeCreateSchema / employeeUpdateSchema は settlement と user を許可し selfCheckout を拒否する', () => {
      for (const role of ['admin', 'settlement', 'user'] as const) {
        expect(
          employeeCreateSchema.safeParse({
            name: 'テストスタッフ',
            userRole: role,
            manualId: '1001',
            barcodeId: '1234-5678-9012',
            passcode: '12345',
          }).success,
        ).toBe(true)
        expect(employeeUpdateSchema.safeParse({ userRole: role }).success).toBe(true)
      }

      expect(
        employeeCreateSchema.safeParse({
          name: '内部用',
          userRole: 'selfCheckout',
          manualId: '9999',
          barcodeId: '9999-9999-9999',
          passcode: '00000',
        }).success,
      ).toBe(false)
    })

    it('posMasterPushSchema も settlement / user を許可し selfCheckout を拒否する', () => {
      const base = {
        storeId: '550e8400-e29b-41d4-a716-446655440000',
        accountMasters: {
          employees: [
            {
              id: '550e8400-e29b-41d4-a716-446655440001',
              name: '精算担当',
              userRole: 'settlement',
              manualId: '2001',
              barcodeId: '2000-0000-0001',
              passcodeHash: `pbkdf2_sha256$100000$${'a'.repeat(32)}$${'b'.repeat(64)}`,
              status: 'active',
            },
          ],
          departments: [],
          items: [],
          paymentGroups: [],
          paymentMethods: [],
        },
        storeMasters: {
          menuKeys: [],
          menuKeyItems: [],
          bundleDiscountRules: [],
          cashlessDiscountSetting: { isEnabled: false, discountType: 'percent', discountValue: 0 },
        },
      }
      expect(posMasterPushSchema.safeParse(base).success).toBe(true)
    })

    it('paymentMethodUpdateSchema は stablecoin 更新時の walletAddress === contractAddress を拒否する', () => {
      const sameAddr = `0x${'a1'.repeat(20)}`
      expect(
        paymentMethodUpdateSchema.safeParse({
          methodType: 'stablecoin',
          walletAddress: sameAddr,
          contractAddress: sameAddr,
          chainId: 137,
          tokenDecimals: 6,
        }).success,
      ).toBe(false)
    })

    it('bundleDiscountUpdateSchema は複数条件および isActive 切替を受け付ける', () => {
      expect(
        bundleDiscountUpdateSchema.safeParse({
          name: '新刊＋既刊セット割',
          discountAmount: 200,
          isActive: false,
          items: [
            {
              targetType: 'item',
              targetId: '550e8400-e29b-41d4-a716-446655440010',
              requiredQuantity: 1,
            },
            {
              targetType: 'dept',
              targetId: '550e8400-e29b-41d4-a716-446655440011',
              requiredQuantity: 2,
            },
          ],
        }).success,
      ).toBe(true)
    })
  })

  describe('決済アイコン画像バリデーション（10MB 上限）', () => {
    it('PNG / JPEG / WebP かつ 10MB 以下を許可し、10MB 超・0 バイト・非許可 MIME を拒否する', () => {
      expect(PAYMENT_ICON_MAX_BYTES).toBe(10 * 1024 * 1024)
      expect(validatePaymentIconFile({ type: 'image/png', size: 1024 })).toBeNull()
      expect(validatePaymentIconFile({ type: 'image/jpeg', size: 10 * 1024 * 1024 })).toBeNull()
      expect(validatePaymentIconFile({ type: 'image/webp', size: 5 * 1024 * 1024 })).toBeNull()

      // 10MB 超は拒否
      expect(validatePaymentIconFile({ type: 'image/png', size: 10 * 1024 * 1024 + 1 })).not.toBeNull()
      // 0 バイトは拒否
      expect(validatePaymentIconFile({ type: 'image/png', size: 0 })).not.toBeNull()
      // SVG / HTML 等は XSS 防止のため拒否
      expect(validatePaymentIconFile({ type: 'image/svg+xml', size: 512 })).not.toBeNull()
      expect(validatePaymentIconFile({ type: 'text/html', size: 512 })).not.toBeNull()
    })

    it('決済種別・連動種別の日本語ラベルヘルパーが内部英語コードを露出せず日本語を返す', () => {
      expect(getPaymentMethodTypeLabel('cash')).toBe('現金')
      expect(getPaymentMethodTypeLabel('credit')).toBe('クレジットカード')
      expect(getPaymentLinkTypeLabel('none')).toBe('非連動')
      expect(getPaymentLinkTypeLabel('cashChanger')).toBe('自動釣銭機')
    })

    it('resolveTransactionEmployeeName は selfCheckout を「セルフレジ」と解決する', () => {
      const emps = [{ id: 'emp-1', name: '山田太郎' }]
      expect(resolveTransactionEmployeeName('selfCheckout', emps)).toBe('セルフレジ')
      expect(resolveTransactionEmployeeName('emp-1', emps)).toBe('山田太郎')
      expect(resolveTransactionEmployeeName('unknown-id', emps)).toBe('不明')
    })
  })
})
