import { describe, expect, it } from 'vitest'
import { createInMemoryAccountMasterRepository } from '~/server/services/accountMasterService'
import {
  applyPosMasterPush,
  computePosMastersEtag,
} from '~/server/services/posMasterPushService'
import { posMasterPushSchema } from '~/server/services/posMasterPushSchema'
import { checkContentLengthLimit, resolveRateLimitTier } from '~/server/services/rateLimitPolicy'
import { createInMemoryStoreMasterRepository } from '~/server/services/storeMasterService'
import { hashEmployeePasscode } from '~/server/utils/passcodeHash'

const STORE_A1 = '550e8400-e29b-41d4-a716-446655440001'
const STORE_B1 = '550e8400-e29b-41d4-a716-446655440002'
const EMP_1 = '550e8400-e29b-41d4-a716-446655440011'
const DEPT_1 = '550e8400-e29b-41d4-a716-446655440021'
const ITEM_1 = '550e8400-e29b-41d4-a716-446655440031'
const PG_1 = '550e8400-e29b-41d4-a716-446655440041'
const PM_1 = '550e8400-e29b-41d4-a716-446655440051'
const MK_1 = '550e8400-e29b-41d4-a716-446655440061'
const MKI_1 = '550e8400-e29b-41d4-a716-446655440071'
const BR_1 = '550e8400-e29b-41d4-a716-446655440081'
const BRI_1 = '550e8400-e29b-41d4-a716-446655440091'

describe('双方向同期（Portal 側 Push / ETag / RateLimit）TDD テスト', () => {
  describe('posMasterPushSchema バリデーション', () => {
    it('PBKDF2 ハッシュ済み従業員を含む正当な Push ペイロードを受理し、平文パスコードや selfCheckout は拒否する', () => {
      const validHash = hashEmployeePasscode('12345')
      const base = {
        storeId: STORE_A1,
        accountMasters: {
          employees: [
            {
              id: EMP_1,
              name: '山田太郎',
              userRole: 'admin' as const,
              manualId: '1001',
              barcodeId: '1000-0000-0001',
              passcodeHash: validHash,
              status: 'active' as const,
            },
          ],
          departments: [{ id: DEPT_1, name: '同人誌' }],
          items: [
            {
              id: ITEM_1,
              barcodeId: '4900000000001',
              name: '新刊A',
              price: 1000,
              taxType: null,
              isTaxIncluded: false,
              allowQuantityChange: true,
              allowDiscount: true,
              allowCashlessDiscount: true,
              deptId: DEPT_1,
            },
          ],
          paymentGroups: [
            {
              id: PG_1,
              name: '現金',
              color: 0xff000000,
              isActive: true,
              allowCashlessDiscount: true,
            },
          ],
          paymentMethods: [
            {
              id: PM_1,
              groupId: PG_1,
              name: '現金(非連動)',
              methodType: 'cash' as const,
              linkType: 'none' as const,
              canIssueInvoice: true,
              canDelete: true,
              canUseSelfRegister: true,
              minAmount: 0,
              isActive: true,
            },
          ],
        },
        storeMasters: {
          menuKeys: [
            {
              id: MK_1,
              status: 'active' as const,
              weight: 10,
              menuName: '新刊',
              menuColor: 0xff112233,
            },
          ],
          menuKeyItems: [
            {
              id: MKI_1,
              menuId: MK_1,
              itemId: ITEM_1,
              status: 'active' as const,
              weight: 10,
              keyName: '新刊A',
              keyColor: 0xff445566,
            },
          ],
          bundleDiscountRules: [
            {
              id: BR_1,
              name: '2冊割',
              discountAmount: 200,
              isActive: true,
              items: [
                {
                  id: BRI_1,
                  targetType: 'dept' as const,
                  targetId: DEPT_1,
                  requiredQuantity: 2,
                },
              ],
            },
          ],
          cashlessDiscountSetting: {
            isEnabled: true,
            discountType: 'percent' as const,
            discountValue: 5,
          },
        },
      }

      expect(posMasterPushSchema.safeParse(base).success).toBe(true)

      // 平文パスコードは拒否
      const withPlainPin = structuredClone(base)
      withPlainPin.accountMasters.employees[0]!.passcodeHash = '12345'
      expect(posMasterPushSchema.safeParse(withPlainPin).success).toBe(false)

      // 内部ロール selfCheckout は拒否
      const withSelfCheckout = structuredClone(base)
      ;(withSelfCheckout.accountMasters.employees[0] as any).userRole = 'selfCheckout'
      expect(posMasterPushSchema.safeParse(withSelfCheckout).success).toBe(false)
    })
  })

  describe('applyPosMasterPush ＆ ETag 生成', () => {
    it('POS からの Push を後勝ちで反映し、現金グループは割引不可強制・selfCheckout は保護・他アカウント storeId は拒否する', async () => {
      const accountRepo = createInMemoryAccountMasterRepository()
      const storeRepo = createInMemoryStoreMasterRepository({
        ownedStores: [
          { id: STORE_A1, userId: 'user-a' },
          { id: STORE_B1, userId: 'user-b' },
        ],
      })

      // 既存の内部 selfCheckout 従業員がいても Push で消されないこと
      await accountRepo.insertEmployee({
        id: '550e8400-e29b-41d4-a716-446655440099',
        userId: 'user-a',
        name: 'セルフレジ',
        userRole: 'selfCheckout',
        manualId: 'SELFCHECKOUT',
        barcodeId: '',
        passcodeHash: '',
        status: 'active',
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        deletedAt: null,
      })

      const payload = posMasterPushSchema.parse({
        storeId: STORE_A1,
        accountMasters: {
          employees: [
            {
              id: EMP_1,
              name: 'POS編集ユーザー',
              userRole: 'admin',
              manualId: '1001',
              barcodeId: '1000-0000-0001',
              passcodeHash: hashEmployeePasscode('12345'),
              status: 'active',
            },
          ],
          departments: [{ id: DEPT_1, name: '新刊部門' }],
          items: [
            {
              id: ITEM_1,
              barcodeId: '4900000000001',
              name: 'POS登録新刊',
              price: 800,
              deptId: DEPT_1,
            },
          ],
          paymentGroups: [
            {
              id: PG_1,
              name: '現金',
              color: 0xff000000,
              isActive: true,
              allowCashlessDiscount: true,
            },
          ],
          paymentMethods: [
            {
              id: PM_1,
              groupId: PG_1,
              name: '現金(非連動)',
              methodType: 'cash',
              linkType: 'none',
            },
          ],
        },
        storeMasters: {
          menuKeys: [{ id: MK_1, menuName: '新刊', menuColor: 0xff112233 }],
          menuKeyItems: [
            { id: MKI_1, menuId: MK_1, itemId: ITEM_1, keyName: '新刊', keyColor: 0xff445566 },
          ],
          bundleDiscountRules: [
            {
              id: BR_1,
              name: '2冊割',
              discountAmount: 100,
              items: [{ id: BRI_1, targetType: 'dept', targetId: DEPT_1, requiredQuantity: 2 }],
            },
          ],
          cashlessDiscountSetting: {
            isEnabled: true,
            discountType: 'amount',
            discountValue: 50,
          },
        },
      })

      const result = await applyPosMasterPush(accountRepo, storeRepo, 'user-a', payload)
      expect(result.payload.accountMasters.items[0]?.name).toBe('POS登録新刊')
      expect(result.payload.accountMasters.paymentGroups[0]?.allowCashlessDiscount).toBe(false)
      expect(result.payload.storeMasters.cashlessDiscountSetting.discountValue).toBe(50)
      expect(result.etag).toMatch(/^[0-9a-f]{64}$/)

      // selfCheckout は保護されていること
      const allEmps = await accountRepo.listActiveEmployeesByUser('user-a')
      expect(allEmps.some(e => e.userRole === 'selfCheckout')).toBe(true)

      // 同じデータからは同一 ETag、変更すると別 ETag
      const etag1 = computePosMastersEtag(result.payload)
      expect(etag1).toBe(result.etag)
      const modified = structuredClone(result.payload)
      modified.accountMasters.items[0]!.price = 900
      expect(computePosMastersEtag(modified)).not.toBe(etag1)

      // 他アカウントの storeId への Push は NOT_FOUND (IDOR 防止)
      await expect(
        applyPosMasterPush(accountRepo, storeRepo, 'user-a', { ...payload, storeId: STORE_B1 }),
      ).rejects.toThrowError(/NOT_FOUND/)
    })
  })

  describe('1 秒ポーリング対応レート制限 ＆ Push ボディサイズ上限', () => {
    it('/api/pos/ パスは 300 req/min の専用ティアとなり 1 秒間隔ポーリングを許容する', () => {
      expect(resolveRateLimitTier('/api/pos/masters').maxRequests).toBe(300)
      expect(resolveRateLimitTier('/api/pos/masters/sync').maxRequests).toBe(300)
    })

    it('/api/pos/masters/sync は 2MB まで許可し 2.5MB 超は拒否する', () => {
      expect(checkContentLengthLimit('/api/pos/masters/sync', 1024 * 1024).allowed).toBe(true)
      expect(checkContentLengthLimit('/api/pos/masters/sync', 2.5 * 1024 * 1024).allowed).toBe(false)
    })
  })
})
