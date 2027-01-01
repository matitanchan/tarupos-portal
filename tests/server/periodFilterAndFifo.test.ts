import { describe, expect, it } from 'vitest'
import { resolvePeriodDateRange } from '../../app/utils/dateTime'
import {
  calculateFifoCostSlice,
  computePeriodInventoryTaxSummary,
} from '../../server/services/accountingSchemas'
import {
  buildAccountProfitSummary,
  buildStoreDashboardSummary,
} from '../../server/services/dashboardService'
import { parseOptionalDateRangeQuery } from '../../server/services/validationSchemas'
import type { PersistedTransactionRecord } from '../../server/services/transactionSyncService'

const STORE_A = '550e8400-e29b-41d4-a716-446655440001'

function makeTx(
  overrides: Partial<PersistedTransactionRecord> & { transactionId: string },
): PersistedTransactionRecord {
  return {
    userId: 'user-a',
    storeId: STORE_A,
    type: 'sales',
    status: 'completed',
    createdAt: '2027-01-02T01:00:00.000Z',
    updatedAt: null,
    registerId: '1',
    employeeId: 'emp-1',
    eventId: null,
    totalAmount: 1000,
    subtotalAmount: 1000,
    taxAmount: 0,
    taxInfo: '[]',
    additionalInfo: null,
    syncedAt: '2027-01-02T01:00:00.000Z',
    items: [],
    payments: [],
    discounts: [],
    ...overrides,
  }
}

describe('表示対象期間フィルタ ＆ FIFO原価計算 TDD テスト', () => {
  describe('resolvePeriodDateRange', () => {
    it('全期間・今年・昨年・任意の期間を正しく解決する', () => {
      const now = new Date('2027-01-02T03:00:00+09:00')
      expect(resolvePeriodDateRange('all', '', '', now)).toEqual({ dateFrom: '', dateTo: '' })
      expect(resolvePeriodDateRange('thisYear', '', '', now)).toEqual({
        dateFrom: '2027-01-01',
        dateTo: '2027-12-31',
      })
      expect(resolvePeriodDateRange('lastYear', '', '', now)).toEqual({
        dateFrom: '2026-01-01',
        dateTo: '2026-12-31',
      })
      expect(resolvePeriodDateRange('custom', '2026-08-01', '2026-12-31', now)).toEqual({
        dateFrom: '2026-08-01',
        dateTo: '2026-12-31',
      })
    })
  })

  describe('parseOptionalDateRangeQuery', () => {
    it('有効な期間・未指定を受理し、不正形式・実在しない日付・逆転期間を拒否する', () => {
      expect(parseOptionalDateRangeQuery({})).toEqual({
        dateFrom: undefined,
        dateTo: undefined,
      })
      expect(
        parseOptionalDateRangeQuery({ dateFrom: '2026-01-01', dateTo: '2026-12-31' }),
      ).toEqual({
        dateFrom: '2026-01-01',
        dateTo: '2026-12-31',
      })
      expect(() => parseOptionalDateRangeQuery({ dateFrom: '2026/01/01' })).toThrow()
      expect(() => parseOptionalDateRangeQuery({ dateFrom: '2026-02-30' })).toThrow()
      expect(() =>
        parseOptionalDateRangeQuery({ dateFrom: '2027-01-01', dateTo: '2026-12-31' }),
      ).toThrow()
    })
  })

  describe('calculateFifoCostSlice', () => {
    const lots = [
      { quantity: 100, totalCost: 50000 }, // 1〜100冊: @500
      { quantity: 100, totalCost: 60000 }, // 101〜200冊: @600
    ]

    it('単一ロット・複数ロット跨ぎ・事前消費スキップを先入先出で正確に計算する', () => {
      expect(calculateFifoCostSlice(lots, 0, 80)).toBe(40000)
      expect(calculateFifoCostSlice(lots, 80, 50)).toBe(28000) // 20*500 + 30*600
      expect(calculateFifoCostSlice(lots, 150, 30)).toBe(18000) // 30*600
    })

    it('累計出庫数が入荷総数を超えた超過分は0円、0個以下や空ロットも安全に0円を返す', () => {
      expect(calculateFifoCostSlice(lots, 180, 50)).toBe(12000) // 20*600 + 30*0
      expect(calculateFifoCostSlice(lots, 250, 10)).toBe(0)
      expect(calculateFifoCostSlice(lots, 0, 0)).toBe(0)
      expect(calculateFifoCostSlice([], 0, 10)).toBe(0)
    })
  })

  describe('computePeriodInventoryTaxSummary', () => {
    it('複数回入荷時に期間前累計出庫数を考慮して当期の売上原価・見本・廃棄をFIFO算出する', () => {
      const summary = computePeriodInventoryTaxSummary([
        {
          itemId: 'book-1',
          itemName: '新刊A',
          unitPrice: 1000,
          isConsignment: false,
          lots: [
            { purchaseDate: '2026-01-10', quantity: 100, totalCost: 50000 }, // @500
            { purchaseDate: '2026-08-10', quantity: 100, totalCost: 60000 }, // @600
          ],
          priorOutQuantity: 80, // 2026年中に80冊消費済み
          periodSoldAndSelfConsumedQuantity: 50, // 20*500 + 30*600 = 28,000
          periodSampledQuantity: 5, // 5*600 = 3,000
          periodDisposedQuantity: 5, // 5*600 = 3,000
          periodSelfConsumedQuantity: 2, // 単価: max(avg=550, ceil(700)=700) = 700 → 1,400
        },
        {
          itemId: 'consign-1',
          itemName: '委託品B',
          unitPrice: 1000,
          isConsignment: true,
          lots: [{ purchaseDate: '2026-01-10', quantity: 10, totalCost: 5000 }],
          priorOutQuantity: 0,
          periodSoldAndSelfConsumedQuantity: 5,
          periodSampledQuantity: 0,
          periodDisposedQuantity: 0,
          periodSelfConsumedQuantity: 0,
        },
      ])

      const book = summary.items.find(i => i.itemId === 'book-1')!
      expect(book.cogsAmount).toBe(28000)
      expect(book.sampleCostAmount).toBe(3000)
      expect(book.disposalCostAmount).toBe(3000)
      expect(book.selfConsumptionIncome).toBe(1400)

      const consign = summary.items.find(i => i.itemId === 'consign-1')!
      expect(consign.cogsAmount).toBe(0)
      expect(summary.totalInventoryExpenses).toBe(34000)
      expect(summary.totalSelfConsumptionIncome).toBe(1400)
    })
  })

  describe('buildAccountProfitSummary & buildStoreDashboardSummary - 期間フィルタ', () => {
    it('dateFrom / dateTo に一致する取引のみを収支・期間サマリー・直近取引へ反映し、本日KPIは維持する', () => {
      const tx2026 = makeTx({
        transactionId: 'tx-2026',
        createdAt: '2026-12-31T14:59:59.000Z', // 2026-12-31 23:59:59 JST
        totalAmount: 2000,
      })
      const tx2027Today = makeTx({
        transactionId: 'tx-2027-today',
        createdAt: '2027-01-01T15:00:00.000Z', // 2027-01-02 00:00:00 JST
        totalAmount: 3000,
        items: [
          {
            id: 'i1',
            itemId: 'p1',
            barcodeId: null,
            name: '新刊',
            price: 3000,
            quantity: 1,
            taxRate: 0,
            taxName: null,
            taxSymbol: null,
            isTaxIncluded: true,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 3000,
            dept: null,
            createdAt: '2027-01-01T15:00:00.000Z',
          },
        ],
      })
      const tx2026Cancelled = makeTx({
        transactionId: 'tx-2026-cancel',
        status: 'cancelled',
        createdAt: '2026-06-01T03:00:00.000Z',
        totalAmount: 500,
      })

      const profit2026 = buildAccountProfitSummary({
        allTransactions: [tx2026, tx2027Today, tx2026Cancelled],
        externalSalesTotal: 1000,
        selfConsumptionIncome: 0,
        otherExpensesTotal: 500,
        inventoryExpensesTotal: 700,
        dateFrom: '2026-01-01',
        dateTo: '2026-12-31',
      })
      expect(profit2026.posSalesTotal).toBe(2000)
      expect(profit2026.totalRevenue).toBe(3000)
      expect(profit2026.totalExpenses).toBe(1200)
      expect(profit2026.estimatedProfit).toBe(1800)

      const dashboard2026 = buildStoreDashboardSummary({
        transactions: [tx2026, tx2027Today, tx2026Cancelled],
        terminalsCount: 1,
        eventsCount: 2,
        todayJstDate: '2027-01-02',
        profitSummary: profit2026,
        dateFrom: '2026-01-01',
        dateTo: '2026-12-31',
      })
      // 期間サマリーは2026年分のみ
      expect(dashboard2026.total.sales).toBe(2000)
      expect(dashboard2026.total.transactionCount).toBe(1)
      expect(dashboard2026.total.cancelledCount).toBe(1)
      expect(dashboard2026.recentTransactions.map(t => t.transactionId)).toEqual([
        'tx-2026',
        'tx-2026-cancel',
      ])
      // 本日KPIは2027-01-02の現在状況を維持
      expect(dashboard2026.today.sales).toBe(3000)
      expect(dashboard2026.today.transactionCount).toBe(1)
      expect(dashboard2026.today.itemsSold).toBe(1)
    })
  })
})
