import { describe, expect, it } from 'vitest'
import {
  allocateDiscountProportionally,
  computeItemManualDiscountAmount,
  computeSalesAnalytics,
  type PersistedTransactionRecord,
} from '../../server/services/transactionSyncService'

const STORE_A = '550e8400-e29b-41d4-a716-446655440001'
const DEPT_BOOK = '550e8400-e29b-41d4-a716-446655440301'
const DEPT_GOODS = '550e8400-e29b-41d4-a716-446655440302'

function makeTx(
  overrides: Partial<PersistedTransactionRecord> & { transactionId: string },
): PersistedTransactionRecord {
  return {
    userId: 'user-a',
    storeId: STORE_A,
    type: 'sales',
    status: 'completed',
    createdAt: '2026-12-28T02:00:00.000Z',
    updatedAt: null,
    registerId: '1',
    employeeId: 'emp-1',
    eventId: null,
    totalAmount: 0,
    subtotalAmount: 0,
    taxAmount: 0,
    taxInfo: '[]',
    additionalInfo: null,
    syncedAt: '2026-12-28T02:00:00.000Z',
    items: [],
    payments: [],
    discounts: [],
    ...overrides,
  }
}

describe('売上分析：割引按分・割引情報一覧 TDD テスト', () => {
  describe('allocateDiscountProportionally', () => {
    it('金額比で按分し、割り切れない端数は最大残額の商品から1円ずつ付与する', () => {
      expect(allocateDiscountProportionally([1000, 1000, 1000], 100)).toEqual([34, 33, 33])
      expect(allocateDiscountProportionally([200, 800], 100)).toEqual([20, 80])
      expect(allocateDiscountProportionally([500, 1000, 500], 101)).toEqual([25, 51, 25])
    })

    it('合計金額が0や割引額が0以下の場合は0除算せず全0を返す', () => {
      expect(allocateDiscountProportionally([0, 0], 100)).toEqual([0, 0])
      expect(allocateDiscountProportionally([500, 500], 0)).toEqual([0, 0])
      expect(allocateDiscountProportionally([500, 500], -50)).toEqual([0, 0])
    })

    it('割引額が商品合計を超える場合も基準額を上限として負数にしない', () => {
      expect(allocateDiscountProportionally([300, 700], 1500)).toEqual([300, 700])
    })
  })

  describe('computeItemManualDiscountAmount', () => {
    it('定額・割合の手動値引き金額を税込基準で算出する', () => {
      // 定額値引き（内税/非課税）: 1000円×2個、各100円引き → 小計1800円、値引き200円
      expect(
        computeItemManualDiscountAmount({
          id: 'i1',
          itemId: 'p1',
          barcodeId: null,
          name: '本A',
          price: 1000,
          quantity: 2,
          taxRate: 0,
          taxName: null,
          taxSymbol: null,
          isTaxIncluded: true,
          discountType: 'subtract',
          discountAmount: 100,
          itemTotalPrice: 1800,
          dept: null,
          createdAt: '2026-12-28T02:00:00.000Z',
        }),
      ).toBe(200)

      // 割合値引き（外税10%）: 1000円×1個 → 税込元額1100円、10%引き税込990円、値引き110円
      expect(
        computeItemManualDiscountAmount({
          id: 'i2',
          itemId: 'p2',
          barcodeId: null,
          name: 'グッズB',
          price: 1000,
          quantity: 1,
          taxRate: 10,
          taxName: '10%',
          taxSymbol: '※',
          isTaxIncluded: false,
          discountType: 'percent',
          discountAmount: 10,
          itemTotalPrice: 990,
          dept: null,
          createdAt: '2026-12-28T02:00:00.000Z',
        }),
      ).toBe(110)

      // 値引きなしは0円
      expect(
        computeItemManualDiscountAmount({
          id: 'i3',
          itemId: 'p3',
          barcodeId: null,
          name: '本C',
          price: 500,
          quantity: 1,
          taxRate: 0,
          taxName: null,
          taxSymbol: null,
          isTaxIncluded: true,
          discountType: null,
          discountAmount: null,
          itemTotalPrice: 500,
          dept: null,
          createdAt: '2026-12-28T02:00:00.000Z',
        }),
      ).toBe(0)
    })
  })

  describe('computeSalesAnalytics - 割引反映後・部門連動・キャッシュレス対象判定', () => {
    const deptNameMap = new Map([
      [DEPT_BOOK, '同人誌'],
      [DEPT_GOODS, 'グッズ'],
    ])

    it('バンドル割引を全商品で按分し、キャッシュレス割引は有効商品のみで按分する（マスタ未登録は有効扱い）', () => {
      const tx = makeTx({
        transactionId: 'tx-1',
        totalAmount: 2400,
        subtotalAmount: 3000,
        items: [
          {
            id: 'r1',
            itemId: 'item-eligible',
            barcodeId: null,
            name: '新刊A',
            price: 1000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 1000,
            dept: DEPT_BOOK,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
          {
            id: 'r2',
            itemId: 'item-excluded',
            barcodeId: null,
            name: '対象外グッズ',
            price: 1000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 1000,
            dept: DEPT_GOODS,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
          {
            id: 'r3',
            itemId: 'item-unknown',
            barcodeId: null,
            name: '削除済み既刊',
            price: 1000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 1000,
            dept: DEPT_BOOK,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
        ],
        discounts: [
          {
            id: 'd-bundle',
            discountType: 'bundle',
            name: 'セット割',
            amount: 300, // 各100円ずつ → 残額 900, 900, 900
            createdAt: '2026-12-28T02:00:00.000Z',
          },
          {
            id: 'd-cashless',
            discountType: 'cashless',
            name: 'キャッシュレス割引 (10%)',
            amount: 300, // eligible(item-eligible, item-unknown) のみで150円ずつ → 750, 900, 750
            createdAt: '2026-12-28T02:00:00.000Z',
          },
        ],
      })

      const cashlessEligibleMap = new Map([
        ['item-eligible', true],
        ['item-excluded', false],
      ])

      const result = computeSalesAnalytics([tx], deptNameMap, cashlessEligibleMap)

      // 割引前（手動割引込）は従来どおり各1000円
      expect(result.byItem.map(r => [r.itemId, r.sales])).toEqual([
        ['item-eligible', 1000],
        ['item-excluded', 1000],
        ['item-unknown', 1000],
      ])
      expect(result.byDept.map(r => [r.deptId, r.sales])).toEqual([
        [DEPT_BOOK, 2000],
        [DEPT_GOODS, 1000],
      ])

      // 割引反映後
      expect(result.byItemDiscounted.find(r => r.itemId === 'item-excluded')?.sales).toBe(900)
      expect(result.byItemDiscounted.find(r => r.itemId === 'item-eligible')?.sales).toBe(750)
      expect(result.byItemDiscounted.find(r => r.itemId === 'item-unknown')?.sales).toBe(750)

      // 部門別売上も割引反映後で連動
      expect(result.byDeptDiscounted.find(r => r.deptId === DEPT_BOOK)?.sales).toBe(1500)
      expect(result.byDeptDiscounted.find(r => r.deptId === DEPT_GOODS)?.sales).toBe(900)
    })

    it('全商品がキャッシュレス対象外でも残額のある全商品へフォールバック按分する', () => {
      const tx = makeTx({
        transactionId: 'tx-fallback',
        totalAmount: 1800,
        subtotalAmount: 2000,
        items: [
          {
            id: 'r1',
            itemId: 'item-a',
            barcodeId: null,
            name: '商品A',
            price: 1000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 1000,
            dept: null,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
          {
            id: 'r2',
            itemId: 'item-b',
            barcodeId: null,
            name: '商品B',
            price: 1000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 1000,
            dept: null,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
        ],
        discounts: [
          {
            id: 'd-cashless',
            discountType: 'cashless',
            name: 'キャッシュレス割引',
            amount: 200,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
        ],
      })

      const result = computeSalesAnalytics(
        [tx],
        deptNameMap,
        new Map([
          ['item-a', false],
          ['item-b', false],
        ]),
      )

      expect(result.byItemDiscounted.find(r => r.itemId === 'item-a')?.sales).toBe(900)
      expect(result.byItemDiscounted.find(r => r.itemId === 'item-b')?.sales).toBe(900)
    })

    it('セット割は対象商品・対象部門のみから按分し、個品値引き後の残額でキャッシュレス按分する', () => {
      const tx = makeTx({
        transactionId: 'tx-bundle-target',
        totalAmount: 2150,
        subtotalAmount: 2700,
        items: [
          {
            id: 'r1',
            itemId: 'book-1',
            barcodeId: null,
            name: '新刊1',
            price: 1000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: 'subtract',
            discountAmount: 200, // 個品値引き後 800円
            itemTotalPrice: 800,
            dept: DEPT_BOOK,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
          {
            id: 'r2',
            itemId: 'book-2',
            barcodeId: null,
            name: '既刊2',
            price: 400,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 400,
            dept: DEPT_BOOK,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
          {
            id: 'r3',
            itemId: 'goods-1',
            barcodeId: null,
            name: 'グッズ1（セット割対象外・キャッシュレス対象）',
            price: 1000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 1000,
            dept: DEPT_GOODS,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
          {
            id: 'r4',
            itemId: 'goods-2',
            barcodeId: null,
            name: 'グッズ2（両方対象外）',
            price: 500,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 500,
            dept: DEPT_GOODS,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
        ],
        discounts: [
          {
            id: 'd-bundle',
            discountType: 'bundle',
            name: '同人誌セット割',
            // 対象は DEPT_BOOK（book-1: 800円, book-2: 400円 → 計1200円）
            // 300円を 800:400 = 2:1 で按分 → book-1 -200 (残600), book-2 -100 (残300)
            amount: 300,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
          {
            id: 'd-cashless',
            discountType: 'cashless',
            name: 'キャッシュレス割引',
            // キャッシュレス対象は book-1 (残600), goods-1 (残1000) → 計1600円
            // 160円を 600:1000 で按分 → book-1 -60 (残540), goods-1 -100 (残900)
            amount: 160,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
        ],
      })

      const cashlessEligibleMap = new Map([
        ['book-1', true],
        ['book-2', false],
        ['goods-1', true],
        ['goods-2', false],
      ])

      const bundleRuleTargets = new Map([
        [
          `${STORE_A}:同人誌セット割`,
          {
            itemIds: new Set<string>(),
            deptIds: new Set<string>([DEPT_BOOK]),
          },
        ],
      ])

      const result = computeSalesAnalytics(
        [tx],
        deptNameMap,
        cashlessEligibleMap,
        bundleRuleTargets,
      )

      expect(result.byItemDiscounted.find(r => r.itemId === 'book-1')?.sales).toBe(540)
      expect(result.byItemDiscounted.find(r => r.itemId === 'book-2')?.sales).toBe(300)
      expect(result.byItemDiscounted.find(r => r.itemId === 'goods-1')?.sales).toBe(900)
      expect(result.byItemDiscounted.find(r => r.itemId === 'goods-2')?.sales).toBe(500)

      // 部門別売上も一致
      expect(result.byDeptDiscounted.find(r => r.deptId === DEPT_BOOK)?.sales).toBe(840)
      expect(result.byDeptDiscounted.find(r => r.deptId === DEPT_GOODS)?.sales).toBe(1400)
    })

    it('セット割が商品ID指定の場合も対象商品のみから按分する', () => {
      const tx = makeTx({
        transactionId: 'tx-bundle-item',
        items: [
          {
            id: 'r1',
            itemId: 'target-1',
            barcodeId: null,
            name: '対象1',
            price: 600,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 600,
            dept: DEPT_BOOK,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
          {
            id: 'r2',
            itemId: 'target-2',
            barcodeId: null,
            name: '対象2',
            price: 400,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 400,
            dept: DEPT_BOOK,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
          {
            id: 'r3',
            itemId: 'other-1',
            barcodeId: null,
            name: '対象外',
            price: 1000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 1000,
            dept: DEPT_BOOK,
            createdAt: '2026-12-28T02:00:00.000Z',
          },
        ],
        discounts: [
          {
            id: 'd-bundle',
            discountType: 'bundle',
            name: '特定2点割',
            amount: 200, // 600:400 → -120, -80
            createdAt: '2026-12-28T02:00:00.000Z',
          },
        ],
      })

      const bundleRuleTargets = new Map([
        [
          `${STORE_A}:特定2点割`,
          {
            itemIds: new Set<string>(['target-1', 'target-2']),
            deptIds: new Set<string>(),
          },
        ],
      ])

      const result = computeSalesAnalytics([tx], deptNameMap, new Map(), bundleRuleTargets)

      expect(result.byItemDiscounted.find(r => r.itemId === 'target-1')?.sales).toBe(480)
      expect(result.byItemDiscounted.find(r => r.itemId === 'target-2')?.sales).toBe(320)
      expect(result.byItemDiscounted.find(r => r.itemId === 'other-1')?.sales).toBe(1000)
    })
  })

  describe('computeSalesAnalytics - 値引き情報一覧（手動・設定・キャッシュレス）', () => {
    it('有効な売上取引のみを集計し、手動は新しい順・設定とキャッシュレスは割引名別で合計金額降順に返す', () => {
      const txOld = makeTx({
        transactionId: 'tx-old',
        createdAt: '2026-12-28T01:00:00.000Z',
        items: [
          {
            id: 'i-old',
            itemId: 'p1',
            barcodeId: null,
            name: '旧刊',
            price: 500,
            quantity: 2,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: 'subtract',
            discountAmount: 100,
            itemTotalPrice: 800,
            dept: null,
            createdAt: '2026-12-28T01:00:00.000Z',
          },
        ],
        discounts: [
          {
            id: 'db-1',
            discountType: 'bundle',
            name: 'セット割A',
            amount: 200,
            createdAt: '2026-12-28T01:00:00.000Z',
          },
          {
            id: 'dc-1',
            discountType: 'cashless',
            name: 'キャッシュレス割引 (5%)',
            amount: 50,
            createdAt: '2026-12-28T01:00:00.000Z',
          },
        ],
      })

      const txNew = makeTx({
        transactionId: 'tx-new',
        createdAt: '2026-12-28T03:00:00.000Z',
        items: [
          {
            id: 'i-new',
            itemId: 'p2',
            barcodeId: null,
            name: '新刊',
            price: 1000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: 'percent',
            discountAmount: 20,
            itemTotalPrice: 800,
            dept: null,
            createdAt: '2026-12-28T03:00:00.000Z',
          },
        ],
        discounts: [
          {
            id: 'db-2',
            discountType: 'bundle',
            name: 'セット割A',
            amount: 200,
            createdAt: '2026-12-28T03:00:00.000Z',
          },
          {
            id: 'db-3',
            discountType: 'bundle',
            name: 'まとめ買い割B',
            amount: 500,
            createdAt: '2026-12-28T03:00:00.000Z',
          },
          {
            id: 'dc-2',
            discountType: 'cashless',
            name: 'キャッシュレス割引 (5%)',
            amount: 70,
            createdAt: '2026-12-28T03:00:00.000Z',
          },
        ],
      })

      const txCancelled = makeTx({
        transactionId: 'tx-cancelled',
        status: 'cancelled',
        createdAt: '2026-12-28T04:00:00.000Z',
        items: [
          {
            id: 'i-cancel',
            itemId: 'p3',
            barcodeId: null,
            name: '取消商品',
            price: 1000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: 'subtract',
            discountAmount: 300,
            itemTotalPrice: 700,
            dept: null,
            createdAt: '2026-12-28T04:00:00.000Z',
          },
        ],
        discounts: [
          {
            id: 'db-cancel',
            discountType: 'bundle',
            name: 'セット割A',
            amount: 999,
            createdAt: '2026-12-28T04:00:00.000Z',
          },
        ],
      })

      const result = computeSalesAnalytics([txOld, txNew, txCancelled], new Map())

      // 手動値引き: 新しい順、取消除外
      expect(result.discounts.manual).toEqual([
        {
          transactionId: 'tx-new',
          itemRowId: 'i-new',
          itemName: '新刊',
          discountType: 'percent',
          discountValue: 20,
          discountAmount: 200,
          createdAt: '2026-12-28T03:00:00.000Z',
        },
        {
          transactionId: 'tx-old',
          itemRowId: 'i-old',
          itemName: '旧刊',
          discountType: 'subtract',
          discountValue: 100,
          discountAmount: 200,
          createdAt: '2026-12-28T01:00:00.000Z',
        },
      ])

      // 設定割引（バンドル）: 合計金額降順、取消除外
      expect(result.discounts.bundle).toEqual([
        { name: 'まとめ買い割B', count: 1, totalAmount: 500 },
        { name: 'セット割A', count: 2, totalAmount: 400 },
      ])

      // キャッシュレス割引: 割引名別集計
      expect(result.discounts.cashless).toEqual([
        { name: 'キャッシュレス割引 (5%)', count: 2, totalAmount: 120 },
      ])
    })
  })
})
