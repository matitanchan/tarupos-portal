import { describe, expect, it } from 'vitest'
import {
  createDepartmentForUser,
  createEmployeeForUser,
  createInMemoryAccountMasterRepository,
  createItemForUser,
  createPaymentGroupForUser,
  createPaymentMethodForUser,
  softDeleteEmployeeForUser,
  toAdminEmployeeDto,
  updatePaymentGroupIconForUser,
} from '~/server/services/accountMasterService'
import {
  bundleDiscountCreateSchema,
  cashlessDiscountPutSchema,
  employeeCreateSchema,
  itemCreateSchema,
} from '~/server/services/masterValidationSchemas'
import { checkContentLengthLimit } from '~/server/services/rateLimitPolicy'
import {
  buildPosMastersPayload,
  createBundleDiscountForStore,
  createInMemoryStoreMasterRepository,
  createMenuKeyForStore,
  createMenuKeyItemForStore,
  getCashlessDiscountForStore,
  upsertCashlessDiscountForStore,
} from '~/server/services/storeMasterService'
import { hashEmployeePasscode, verifyEmployeePasscode } from '~/server/utils/passcodeHash'

describe('マスタ統合（ステップ 1：ストコン バックエンド）TDD テスト', () => {
  describe('従業員パスコードハッシュ (PBKDF2-HMAC-SHA256 互換)', () => {
    it('taruPOS PasscodeHasher と互換の pbkdf2_sha256$100000$<salt>$<dk> 形式でハッシュ化・検証できる', () => {
      const hash = hashEmployeePasscode('12345')
      expect(hash).toMatch(/^pbkdf2_sha256\$100000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/)
      expect(verifyEmployeePasscode('12345', hash)).toBe(true)
      expect(verifyEmployeePasscode('00000', hash)).toBe(false)
      expect(verifyEmployeePasscode('', hash)).toBe(false)
      expect(verifyEmployeePasscode('12345', '')).toBe(false)
    })

    it('管理画面向け DTO は passcodeHash を露出せず hasPasscode のみを返す', async () => {
      const repo = createInMemoryAccountMasterRepository()
      const emp = await createEmployeeForUser(repo, 'user-a', {
        name: '山田太郎',
        userRole: 'admin',
        manualId: '1001',
        barcodeId: 'EMP-1001',
        passcode: '54321',
        status: 'active',
      })

      expect(emp.passcodeHash).toMatch(/^pbkdf2_sha256\$100000\$/)
      const dto = toAdminEmployeeDto(emp)
      expect(dto.hasPasscode).toBe(true)
      expect('passcodeHash' in dto).toBe(false)
    })
  })

  describe('アカウント単位マスタ (従業員・DEPT・商品・決済方法)', () => {
    it('DEPT と商品を作成でき、同一アカウント内の barcodeId 重複は 409 CONFLICT、他アカウント deptId 参照は NOT_FOUND', async () => {
      const repo = createInMemoryAccountMasterRepository()
      const deptA = await createDepartmentForUser(repo, 'user-a', { name: '同人誌' })
      const deptB = await createDepartmentForUser(repo, 'user-b', { name: '他社部門' })

      const item = await createItemForUser(repo, 'user-a', {
        name: '新刊セット',
        price: 1500,
        barcodeId: '4900000000001',
        deptId: deptA.id,
      })
      expect(item.deptId).toBe(deptA.id)

      // 同一アカウントのバーコード重複は 409 CONFLICT
      await expect(
        createItemForUser(repo, 'user-a', {
          name: '別商品',
          price: 500,
          barcodeId: '4900000000001',
        }),
      ).rejects.toThrowError(/CONFLICT/)

      // 他アカウントの DEPT 参照は NOT_FOUND (IDOR 防止)
      await expect(
        createItemForUser(repo, 'user-a', {
          name: '不正参照商品',
          price: 500,
          deptId: deptB.id,
        }),
      ).rejects.toThrowError(/NOT_FOUND/)
    })

    it('他アカウントの従業員を論理削除しようとすると NOT_FOUND になる', async () => {
      const repo = createInMemoryAccountMasterRepository()
      const empB = await createEmployeeForUser(repo, 'user-b', {
        name: 'Bスタッフ',
        userRole: 'staff',
      })

      await expect(softDeleteEmployeeForUser(repo, 'user-a', empB.id)).rejects.toThrowError(
        /NOT_FOUND/,
      )
    })

    it('現金グループは allowCashlessDiscount=false が強制され、他アカウントの groupId への決済方法追加は NOT_FOUND', async () => {
      const repo = createInMemoryAccountMasterRepository()
      const cashGroup = await createPaymentGroupForUser(repo, 'user-a', {
        name: '現金',
        color: 0xff000000,
        allowCashlessDiscount: true,
      })
      expect(cashGroup.allowCashlessDiscount).toBe(false)

      const qrGroupB = await createPaymentGroupForUser(repo, 'user-b', {
        name: 'QR決済',
        color: 0xff1e88e5,
        allowCashlessDiscount: true,
      })
      expect(qrGroupB.allowCashlessDiscount).toBe(true)

      const method = await createPaymentMethodForUser(repo, 'user-a', {
        groupId: cashGroup.id,
        name: '現金(非連動)',
        methodType: 'cash',
        linkType: 'none',
      })
      expect(method.groupId).toBe(cashGroup.id)

      // 他アカウントの groupId 指定は NOT_FOUND (IDOR 防止)
      await expect(
        createPaymentMethodForUser(repo, 'user-a', {
          groupId: qrGroupB.id,
          name: '乗っ取り決済',
          methodType: 'qr',
          linkType: 'none',
        }),
      ).rejects.toThrowError(/NOT_FOUND/)

      // アイコン画像更新で sha256 保存 & version + 1
      const updatedGroup = await updatePaymentGroupIconForUser(repo, 'user-a', cashGroup.id, {
        iconImageKey: 'users/user-a/payments/groups/1.png',
        iconImageSha256: 'a'.repeat(64),
      })
      expect(updatedGroup.iconImageSha256).toBe('a'.repeat(64))
      expect(updatedGroup.version).toBe(cashGroup.version + 1)
    })
  })

  describe('サークル単位マスタ (メニューキー・バンドル割引・キャッシュレス値引き)', () => {
    it('メニューキーと項目をサークル単位で作成でき、他アカウントの storeId や itemId 参照は NOT_FOUND', async () => {
      const accountRepo = createInMemoryAccountMasterRepository()
      const storeRepo = createInMemoryStoreMasterRepository({
        ownedStores: [
          { id: 'store-a1', userId: 'user-a' },
          { id: 'store-a2', userId: 'user-a' },
          { id: 'store-b1', userId: 'user-b' },
        ],
      })

      const itemA = await createItemForUser(accountRepo, 'user-a', { name: '新刊A', price: 1000 })
      const itemB = await createItemForUser(accountRepo, 'user-b', { name: '他社商品', price: 1000 })

      const menuKey = await createMenuKeyForStore(storeRepo, 'user-a', 'store-a1', {
        menuName: '新刊タブ',
        menuColor: 0xff112233,
      })

      const keyItem = await createMenuKeyItemForStore(
        storeRepo,
        accountRepo,
        'user-a',
        'store-a1',
        menuKey.id,
        {
          itemId: itemA.id,
          keyName: '新刊A',
          keyColor: 0xff445566,
        },
      )
      expect(keyItem.menuId).toBe(menuKey.id)
      expect(keyItem.itemId).toBe(itemA.id)

      // 他アカウントの storeId は NOT_FOUND
      await expect(
        createMenuKeyForStore(storeRepo, 'user-a', 'store-b1', {
          menuName: '乗っ取りタブ',
          menuColor: 0xff000000,
        }),
      ).rejects.toThrowError(/NOT_FOUND/)

      // 他アカウントの itemId は NOT_FOUND
      await expect(
        createMenuKeyItemForStore(storeRepo, accountRepo, 'user-a', 'store-a1', menuKey.id, {
          itemId: itemB.id,
          keyName: '乗っ取り項目',
          keyColor: 0xff000000,
        }),
      ).rejects.toThrowError(/NOT_FOUND/)

      // 別サークル (store-a2) から store-a1 の menuKey への項目追加は NOT_FOUND
      await expect(
        createMenuKeyItemForStore(storeRepo, accountRepo, 'user-a', 'store-a2', menuKey.id, {
          itemId: itemA.id,
          keyName: '別サークル項目',
          keyColor: 0xff000000,
        }),
      ).rejects.toThrowError(/NOT_FOUND/)
    })

    it('バンドル割引ルールは本人所有の商品/DEPT のみ参照許可され、キャッシュレス値引きはサークルごとに独立管理される', async () => {
      const accountRepo = createInMemoryAccountMasterRepository()
      const storeRepo = createInMemoryStoreMasterRepository({
        ownedStores: [
          { id: 'store-a1', userId: 'user-a' },
          { id: 'store-a2', userId: 'user-a' },
          { id: 'store-b1', userId: 'user-b' },
        ],
      })

      const deptA = await createDepartmentForUser(accountRepo, 'user-a', { name: '既刊' })
      const deptB = await createDepartmentForUser(accountRepo, 'user-b', { name: '他社既刊' })

      const rule = await createBundleDiscountForStore(storeRepo, accountRepo, 'user-a', 'store-a1', {
        name: '既刊2冊セット割',
        discountAmount: 200,
        items: [{ targetType: 'dept', targetId: deptA.id, requiredQuantity: 2 }],
      })
      expect(rule.items).toHaveLength(1)

      // 他アカウント DEPT 指定は NOT_FOUND
      await expect(
        createBundleDiscountForStore(storeRepo, accountRepo, 'user-a', 'store-a1', {
          name: '不正ルール',
          discountAmount: 100,
          items: [{ targetType: 'dept', targetId: deptB.id, requiredQuantity: 1 }],
        }),
      ).rejects.toThrowError(/NOT_FOUND/)

      // サークル A1 のキャッシュレス値引き設定は A2 に影響しない
      await upsertCashlessDiscountForStore(storeRepo, 'user-a', 'store-a1', {
        isEnabled: true,
        discountType: 'percent',
        discountValue: 5,
      })

      const settingA1 = await getCashlessDiscountForStore(storeRepo, 'user-a', 'store-a1')
      const settingA2 = await getCashlessDiscountForStore(storeRepo, 'user-a', 'store-a2')
      expect(settingA1.isEnabled).toBe(true)
      expect(settingA1.discountValue).toBe(5)
      expect(settingA2.isEnabled).toBe(false)
      expect(settingA2.discountValue).toBe(0)

      // percent で 100 超は VALIDATION_ERROR
      await expect(
        upsertCashlessDiscountForStore(storeRepo, 'user-a', 'store-a1', {
          isEnabled: true,
          discountType: 'percent',
          discountValue: 120,
        }),
      ).rejects.toThrowError(/VALIDATION_ERROR/)
    })
  })

  describe('POS 一括取得ペイロード (GET /api/pos/masters)', () => {
    it('アカウント共通マスタ（passcodeHash 含む）＋指定サークルのみのサークル単位マスタを返す', async () => {
      const accountRepo = createInMemoryAccountMasterRepository()
      const storeRepo = createInMemoryStoreMasterRepository({
        ownedStores: [
          { id: 'store-a1', userId: 'user-a' },
          { id: 'store-a2', userId: 'user-a' },
        ],
      })

      await createEmployeeForUser(accountRepo, 'user-a', {
        name: '管理者',
        userRole: 'admin',
        passcode: '12345',
      })
      const itemA = await createItemForUser(accountRepo, 'user-a', { name: '本A', price: 500 })
      const mk1 = await createMenuKeyForStore(storeRepo, 'user-a', 'store-a1', {
        menuName: 'A1タブ',
        menuColor: 0xff111111,
      })
      await createMenuKeyItemForStore(storeRepo, accountRepo, 'user-a', 'store-a1', mk1.id, {
        itemId: itemA.id,
        keyName: '本A',
        keyColor: 0xff222222,
      })
      await createMenuKeyForStore(storeRepo, 'user-a', 'store-a2', {
        menuName: 'A2専用タブ',
        menuColor: 0xff999999,
      })

      const payload = await buildPosMastersPayload(accountRepo, storeRepo, 'user-a', 'store-a1')
      expect(payload.storeId).toBe('store-a1')
      expect(payload.accountMasters.employees).toHaveLength(1)
      expect(payload.accountMasters.employees[0]?.passcodeHash).toMatch(/^pbkdf2_sha256\$100000\$/)
      expect(payload.accountMasters.items).toHaveLength(1)
      // store-a1 のメニューキーのみ含まれ、store-a2 のものは混入しないこと
      expect(payload.storeMasters.menuKeys.map(m => m.menuName)).toEqual(['A1タブ'])
      expect(payload.storeMasters.menuKeyItems).toHaveLength(1)

      // 他アカウントからの取得は NOT_FOUND
      await expect(
        buildPosMastersPayload(accountRepo, storeRepo, 'user-b', 'store-a1'),
      ).rejects.toThrowError(/NOT_FOUND/)
    })
  })

  describe('Zod バリデーション ＆ 決済アイコンアップロードサイズ制限', () => {
    it('不正なロール・負の価格・空バンドル条件・percent > 100 を拒否する', () => {
      expect(
        employeeCreateSchema.safeParse({ name: 'A', userRole: 'superadmin' }).success,
      ).toBe(false)
      expect(itemCreateSchema.safeParse({ name: 'A', price: -100 }).success).toBe(false)
      expect(
        bundleDiscountCreateSchema.safeParse({ name: '割', discountAmount: 100, items: [] }).success,
      ).toBe(false)
      expect(
        cashlessDiscountPutSchema.safeParse({
          isEnabled: true,
          discountType: 'percent',
          discountValue: 101,
        }).success,
      ).toBe(false)
    })

    it('決済アイコンアップロードパスに 10.5MB サイズ上限（実ファイル 10MB）が適用される', () => {
      expect(
        checkContentLengthLimit(
          '/api/payment-groups/550e8400-e29b-41d4-a716-446655440000/icon',
          10 * 1024 * 1024,
        ).allowed,
      ).toBe(true)
      expect(
        checkContentLengthLimit(
          '/api/payment-methods/550e8400-e29b-41d4-a716-446655440000/icon',
          11 * 1024 * 1024,
        ).allowed,
      ).toBe(false)
    })
  })
})
