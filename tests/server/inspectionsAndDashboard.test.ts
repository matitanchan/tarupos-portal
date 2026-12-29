import { describe, expect, it } from 'vitest'
import {
  buildAccountProfitSummary,
  buildStoreDashboardSummary,
} from '../../server/services/dashboardService'
import {
  extractInspectionRecords,
  parseInspectionTransaction,
  summarizeInspections,
} from '../../server/services/inspectionService'
import type { PersistedTransactionRecord } from '../../server/services/transactionSyncService'

function makeTx(overrides: Partial<PersistedTransactionRecord>): PersistedTransactionRecord {
  return {
    transactionId: '550e8400-e29b-41d4-a716-446655440100',
    userId: 'user-a',
    storeId: '550e8400-e29b-41d4-a716-446655440001',
    type: 'sales',
    status: 'completed',
    createdAt: '2026-12-28T02:00:00.000Z',
    updatedAt: null,
    registerId: '1',
    employeeId: 'emp-1',
    eventId: null,
    totalAmount: 1000,
    subtotalAmount: 1000,
    taxAmount: 0,
    taxInfo: '[]',
    additionalInfo: null,
    syncedAt: '2026-12-28T02:00:01.000Z',
    items: [],
    payments: [],
    ...overrides,
  }
}

describe('Batch A: 点検・精算 ＆ ダッシュボード TDD テスト', () => {
  describe('点検・精算パーサ ＆ サマリ (inspectionService)', () => {
    it('check / settlement / open(deposit) / withdrawal を正しく解析し、破損 JSON でも例外を投げない', () => {
      const checkTx = makeTx({
        transactionId: '550e8400-e29b-41d4-a716-446655440101',
        type: 'check',
        totalAmount: 14500,
        subtotalAmount: 15000,
        additionalInfo: JSON.stringify({
          expectedAmount: 15000,
          actualAmount: 14500,
          discrepancy: -500,
        }),
      })
      const openTx = makeTx({
        transactionId: '550e8400-e29b-41d4-a716-446655440102',
        type: 'deposit',
        totalAmount: 10000,
        additionalInfo: JSON.stringify({ reason: 'open', message: '朝開局' }),
      })
      const brokenTx = makeTx({
        transactionId: '550e8400-e29b-41d4-a716-446655440103',
        type: 'settlement',
        totalAmount: 20000,
        subtotalAmount: 20000,
        additionalInfo: '{broken-json',
      })

      const parsedCheck = parseInspectionTransaction(checkTx)
      expect(parsedCheck.displayType).toBe('check')
      expect(parsedCheck.expectedAmount).toBe(15000)
      expect(parsedCheck.actualAmount).toBe(14500)
      expect(parsedCheck.discrepancy).toBe(-500)

      const parsedOpen = parseInspectionTransaction(openTx)
      expect(parsedOpen.displayType).toBe('open')
      expect(parsedOpen.message).toBe('朝開局')

      const parsedBroken = parseInspectionTransaction(brokenTx)
      expect(parsedBroken.displayType).toBe('settlement')
      expect(parsedBroken.expectedAmount).toBe(20000)
      expect(parsedBroken.actualAmount).toBe(20000)
      expect(parsedBroken.discrepancy).toBe(0)

      const all = extractInspectionRecords([
        makeTx({ type: 'sales' }), // 売上は除外されること
        checkTx,
        openTx,
        brokenTx,
      ])
      expect(all).toHaveLength(3)

      const summary = summarizeInspections(all)
      expect(summary.totalCount).toBe(3)
      expect(summary.discrepancyCount).toBe(1)
      expect(summary.netDiscrepancy).toBe(-500)
    })
  })

  describe('ダッシュボード集計 (dashboardService)', () => {
    it('JST 当日境界・取消除外・直近取引件数上限を正確に算出する', () => {
      const records: PersistedTransactionRecord[] = [
        // 2026-12-28 00:30 JST (当日)
        makeTx({
          transactionId: '550e8400-e29b-41d4-a716-446655440201',
          createdAt: '2026-12-27T15:30:00.000Z',
          totalAmount: 2000,
          items: [
            {
              id: 'i1',
              itemId: 'p1',
              barcodeId: null,
              name: '新刊',
              price: 1000,
              quantity: 2,
              taxRate: 0,
              taxName: null,
              taxSymbol: null,
              isTaxIncluded: false,
              discountType: null,
              discountAmount: null,
              itemTotalPrice: 2000,
              dept: null,
              createdAt: '2026-12-27T15:30:00.000Z',
            },
          ],
        }),
        // 2026-12-27 23:30 JST (前日 → 当日には含めないが累計には含める)
        makeTx({
          transactionId: '550e8400-e29b-41d4-a716-446655440202',
          createdAt: '2026-12-27T14:30:00.000Z',
          totalAmount: 500,
        }),
        // 当日の取消済み売上 → 売上には含めず cancelledCount のみ +1
        makeTx({
          transactionId: '550e8400-e29b-41d4-a716-446655440203',
          createdAt: '2026-12-28T01:00:00.000Z',
          status: 'cancelled',
          totalAmount: 9999,
        }),
      ]

      const dash = buildStoreDashboardSummary({
        transactions: records,
        terminalsCount: 2,
        eventsCount: 3,
        todayJstDate: '2026-12-28',
      })

      expect(dash.today.sales).toBe(2000)
      expect(dash.today.transactionCount).toBe(1)
      expect(dash.today.itemsSold).toBe(2)
      expect(dash.total.sales).toBe(2500)
      expect(dash.total.transactionCount).toBe(2)
      expect(dash.total.cancelledCount).toBe(1)
      expect(dash.counts.terminals).toBe(2)
      expect(dash.counts.events).toBe(3)
      expect(dash.recentTransactions[0]?.transactionId).toBe('550e8400-e29b-41d4-a716-446655440203')
    })

    it('アカウント全体の総収入(POS+POS外+家事消費)と総経費(その他経費+在庫由来経費)から簡易利益を正確に算出する', () => {
      const txs: PersistedTransactionRecord[] = [
        makeTx({ transactionId: '550e8400-e29b-41d4-a716-446655440301', totalAmount: 100000 }),
        makeTx({
          transactionId: '550e8400-e29b-41d4-a716-446655440302',
          status: 'cancelled',
          totalAmount: 50000,
        }),
      ]

      const profit = buildAccountProfitSummary({
        allTransactions: txs,
        externalSalesTotal: 25000,
        selfConsumptionIncome: 2800,
        otherExpensesTotal: 30000,
        inventoryExpensesTotal: 19500,
      })

      expect(profit.posSalesTotal).toBe(100000)
      expect(profit.externalSalesTotal).toBe(25000)
      expect(profit.selfConsumptionIncome).toBe(2800)
      expect(profit.totalRevenue).toBe(127800)
      expect(profit.otherExpensesTotal).toBe(30000)
      expect(profit.inventoryExpensesTotal).toBe(19500)
      expect(profit.totalExpenses).toBe(49500)
      expect(profit.estimatedProfit).toBe(78300) // 127800 - 49500

      // 赤字ケースもマイナス値で正確に算出
      const loss = buildAccountProfitSummary({
        allTransactions: [],
        externalSalesTotal: 5000,
        selfConsumptionIncome: 0,
        otherExpensesTotal: 20000,
        inventoryExpensesTotal: 10000,
      })
      expect(loss.estimatedProfit).toBe(-25000)
    })
  })
})
