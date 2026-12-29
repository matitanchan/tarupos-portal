import { describe, expect, it } from 'vitest'
import { argbIntToHex, hexToArgbInt } from '~/utils/argbColor'
import {
  createEmployeeForUser,
  createInMemoryAccountMasterRepository,
  listAdminEmployeesForUser,
  softDeleteEmployeeForUser,
  updateEmployeeForUser,
} from '~/server/services/accountMasterService'
import {
  employeeCreateSchema,
  employeeUpdateSchema,
  itemCreateSchema,
  paymentMethodCreateSchema,
} from '~/server/services/masterValidationSchemas'

describe('マスタ統合（ステップ 3：UI ヘルパー ＆ 厳格バリデーション）TDD テスト', () => {
  describe('ARGB カラー変換ユーティリティ (argbColor.ts)', () => {
    it('32bit ARGB 整数と #RRGGBB を相互変換できる', () => {
      expect(argbIntToHex(0xff1e88e5)).toBe('#1e88e5')
      expect(argbIntToHex(0xff000000)).toBe('#000000')
      expect(hexToArgbInt('#1e88e5')).toBe(0xff1e88e5)
      expect(hexToArgbInt('#FFFFFF')).toBe(0xffffffff)
      // 不正形式はデフォルト黒へフォールバック
      expect(hexToArgbInt('invalid')).toBe(0xff000000)
    })
  })

  describe('従業員パスコード・ID 厳格バリデーション', () => {
    it('新規登録時は半角数字 5 桁のパスコードを必須とし、英字・4 桁・6 桁・空文字を拒否する', () => {
      const base = {
        name: '山田太郎',
        userRole: 'staff' as const,
        manualId: '1001',
        barcodeId: '1000-0000-0001',
      }
      expect(employeeCreateSchema.safeParse({ ...base, passcode: '12345' }).success).toBe(true)
      expect(employeeCreateSchema.safeParse({ ...base, passcode: '1234' }).success).toBe(false)
      expect(employeeCreateSchema.safeParse({ ...base, passcode: '123456' }).success).toBe(false)
      expect(employeeCreateSchema.safeParse({ ...base, passcode: 'abcde' }).success).toBe(false)
      expect(employeeCreateSchema.safeParse({ ...base, passcode: '１２３４５' }).success).toBe(false)
      expect(employeeCreateSchema.safeParse({ ...base, passcode: '' }).success).toBe(false)
      expect(employeeCreateSchema.safeParse(base).success).toBe(false)
    })

    it('更新時は空欄（変更なし）または半角数字 5 桁のみ許可する', () => {
      expect(employeeUpdateSchema.safeParse({ name: '更新名', passcode: '' }).success).toBe(true)
      expect(employeeUpdateSchema.safeParse({ name: '更新名', passcode: '54321' }).success).toBe(true)
      expect(employeeUpdateSchema.safeParse({ name: '更新名', passcode: '12a45' }).success).toBe(false)
    })

    it('manualId / barcodeId の文字種違反・制御文字・同一アカウント内重複（409 CONFLICT）を拒否する', async () => {
      expect(
        employeeCreateSchema.safeParse({
          name: '不正ID',
          userRole: 'staff',
          manualId: 'bad id!',
          barcodeId: '1000-0000-0001',
          passcode: '12345',
        }).success,
      ).toBe(false)

      expect(
        employeeCreateSchema.safeParse({
          name: '制御文字\r\n混入',
          userRole: 'staff',
          manualId: '1001',
          barcodeId: '1000-0000-0001',
          passcode: '12345',
        }).success,
      ).toBe(false)

      const repo = createInMemoryAccountMasterRepository()
      await createEmployeeForUser(repo, 'user-a', {
        name: '一人目',
        userRole: 'staff',
        manualId: '1001',
        barcodeId: '1000-0000-0001',
        passcode: '12345',
      })

      await expect(
        createEmployeeForUser(repo, 'user-a', {
          name: '重複manualId',
          userRole: 'staff',
          manualId: '1001',
          barcodeId: '1000-0000-0002',
          passcode: '12345',
        }),
      ).rejects.toThrowError(/CONFLICT/)

      await expect(
        createEmployeeForUser(repo, 'user-a', {
          name: '重複barcodeId',
          userRole: 'staff',
          manualId: '1002',
          barcodeId: '1000-0000-0001',
          passcode: '12345',
        }),
      ).rejects.toThrowError(/CONFLICT/)
    })

    it('内部用ロール selfCheckout は管理 API で作成・一覧表示・編集・削除すべて不可', async () => {
      expect(
        employeeCreateSchema.safeParse({
          name: 'セルフレジ',
          userRole: 'selfCheckout',
          manualId: 'SELFCHECKOUT',
          barcodeId: '1000-0000-0099',
          passcode: '00000',
        }).success,
      ).toBe(false)

      const repo = createInMemoryAccountMasterRepository()
      const internalEmp = await repo.insertEmployee({
        id: 'emp-self-1',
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

      const adminVisible = await listAdminEmployeesForUser(repo, 'user-a')
      expect(adminVisible.some(e => e.id === internalEmp.id)).toBe(false)

      await expect(
        updateEmployeeForUser(repo, 'user-a', internalEmp.id, { name: '改ざん' }),
      ).rejects.toThrowError(/NOT_FOUND/)

      await expect(
        softDeleteEmployeeForUser(repo, 'user-a', internalEmp.id),
      ).rejects.toThrowError(/NOT_FOUND/)
    })
  })

  describe('商品・決済方法 厳格バリデーション', () => {
    it('商品の barcodeId や name に制御文字や不正記号が含まれる場合は拒否する', () => {
      expect(
        itemCreateSchema.safeParse({ name: '新刊A', price: 500, barcodeId: '4900000000001' }).success,
      ).toBe(true)
      expect(
        itemCreateSchema.safeParse({ name: '新刊A', price: 500, barcodeId: '4900\r\n0001' }).success,
      ).toBe(false)
      expect(
        itemCreateSchema.safeParse({ name: '改行\n商品名', price: 500 }).success,
      ).toBe(false)
    })

    it('決済方法の methodType / linkType Enum および EVM アドレス形式を厳格検証する', () => {
      const validGroupId = '550e8400-e29b-41d4-a716-446655440000'
      const validWallet = `0x${'a1'.repeat(20)}`
      const validContract = `0x${'b2'.repeat(20)}`

      expect(
        paymentMethodCreateSchema.safeParse({
          groupId: validGroupId,
          name: 'USDC',
          methodType: 'stablecoin',
          linkType: 'etherscanPolling',
          walletAddress: validWallet,
          contractAddress: validContract,
          chainId: 137,
          tokenDecimals: 6,
        }).success,
      ).toBe(true)

      // stablecoin で Chain ID 欠落・ウォレット/コントラクト同一アドレスは拒否
      expect(
        paymentMethodCreateSchema.safeParse({
          groupId: validGroupId,
          name: 'USDC',
          methodType: 'stablecoin',
          linkType: 'etherscanPolling',
          walletAddress: validWallet,
          contractAddress: validContract,
          tokenDecimals: 6,
        }).success,
      ).toBe(false)
      expect(
        paymentMethodCreateSchema.safeParse({
          groupId: validGroupId,
          name: 'USDC',
          methodType: 'stablecoin',
          linkType: 'etherscanPolling',
          walletAddress: validWallet,
          contractAddress: validWallet,
          chainId: 137,
          tokenDecimals: 6,
        }).success,
      ).toBe(false)

      // 未知の methodType / linkType は拒否
      expect(
        paymentMethodCreateSchema.safeParse({
          groupId: validGroupId,
          name: '未知決済',
          methodType: 'bitcoin',
          linkType: 'none',
        }).success,
      ).toBe(false)
      expect(
        paymentMethodCreateSchema.safeParse({
          groupId: validGroupId,
          name: '未知連動',
          methodType: 'credit',
          linkType: 'unknownLink',
        }).success,
      ).toBe(false)

      // 不正な EVM アドレスは拒否
      expect(
        paymentMethodCreateSchema.safeParse({
          groupId: validGroupId,
          name: '不正アドレス',
          methodType: 'stablecoin',
          linkType: 'etherscanPolling',
          walletAddress: '0xINVALID',
        }).success,
      ).toBe(false)
    })
  })
})
