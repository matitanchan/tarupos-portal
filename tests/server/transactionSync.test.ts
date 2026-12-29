import { describe, expect, it } from 'vitest'
import { checkContentLengthLimit, resolveRateLimitTier } from '../../server/services/rateLimitPolicy'
import { posTransactionSyncSchema } from '../../server/services/posTransactionSchema'
import {
  computeSalesAnalytics,
  filterPersistedTransactions,
  syncPosTransactions,
  type PersistedTransactionRecord,
  type TransactionSyncRepository,
} from '../../server/services/transactionSyncService'

const STORE_A = '550e8400-e29b-41d4-a716-446655440001'
const STORE_B = '550e8400-e29b-41d4-a716-446655440002'
const TX_1 = '550e8400-e29b-41d4-a716-446655440101'
const TX_2 = '550e8400-e29b-41d4-a716-446655440102'
const TX_3 = '550e8400-e29b-41d4-a716-446655440103'
const ITEM_1 = '550e8400-e29b-41d4-a716-446655440201'
const ITEM_2 = '550e8400-e29b-41d4-a716-446655440202'
const DEPT_1 = '550e8400-e29b-41d4-a716-446655440301'

function createInMemoryTransactionRepo(): TransactionSyncRepository & {
  records: Map<string, PersistedTransactionRecord>
} {
  const storeOwners = new Map<string, string>([
    [STORE_A, 'user-a'],
    [STORE_B, 'user-b'],
  ])
  const records = new Map<string, PersistedTransactionRecord>()

  return {
    records,
    async isStoreOwnedByUser(storeId: string, userId: string): Promise<boolean> {
      return storeOwners.get(storeId) === userId
    },
    async findTransactionOwner(transactionId: string): Promise<string | null> {
      return records.get(transactionId)?.userId ?? null
    },
    async upsertTransaction(record: PersistedTransactionRecord): Promise<void> {
      records.set(record.transactionId, structuredClone(record))
    },
    async listTransactionsByStore(userId: string, storeId: string): Promise<PersistedTransactionRecord[]> {
      return Array.from(records.values()).filter(
        r => r.userId === userId && r.storeId === storeId,
      )
    },
  }
}

describe('売上・取引同期 ＆ 売上分析 TDD テスト', () => {
  describe('Zod バリデーション ＆ レート制限 / ボディサイズ上限', () => {
    it('有効な取引バッチを受理し、101 件超や不正 UUID・制御文字を拒否する', () => {
      const validTx = {
        transactionId: TX_1,
        type: 'sales',
        status: 'completed',
        createdAt: '2026-12-28T02:15:00.000Z', // 11:15 JST
        updatedAt: null,
        registerId: '1',
        employeeId: 'emp-1',
        eventId: null,
        totalAmount: 1000,
        subtotalAmount: 1000,
        taxAmount: 0,
        taxInfo: '[]',
        additionalInfo: null,
        items: [
          {
            id: ITEM_1,
            itemId: 'prod-1',
            barcodeId: '1000-0000-0001',
            name: 'C109 新刊',
            price: 500,
            quantity: 2,
            taxRate: 0,
            taxName: '非課税',
            taxSymbol: '非',
            isTaxIncluded: false,
            discountType: null,
            discountAmount: null,
            itemTotalPrice: 1000,
            dept: DEPT_1,
            createdAt: '2026-12-28T02:15:00.000Z',
          },
        ],
        payments: [
          {
            id: '550e8400-e29b-41d4-a716-446655440401',
            originalPaymentId: null,
            paymentMethodId: 'pm-cash',
            name: '現金',
            methodType: 'cash',
            linkType: 'none',
            amount: 1000,
            paymentType: 'payment',
            status: 'completed',
            createdAt: '2026-12-28T02:15:00.000Z',
            additionalInfo: null,
          },
        ],
      }

      expect(
        posTransactionSyncSchema.safeParse({
          storeId: STORE_A,
          transactions: [validTx],
        }).success,
      ).toBe(true)

      // 101 件超は拒否
      expect(
        posTransactionSyncSchema.safeParse({
          storeId: STORE_A,
          transactions: Array.from({ length: 101 }, () => validTx),
        }).success,
      ).toBe(false)

      // 制御文字は拒否
      expect(
        posTransactionSyncSchema.safeParse({
          storeId: STORE_A,
          transactions: [{ ...validTx, registerId: '1\n2' }],
        }).success,
      ).toBe(false)

      // ボディサイズ上限 2MB・/api/pos/ レート制限
      expect(resolveRateLimitTier('/api/pos/transactions/sync').maxRequests).toBe(300)
      expect(checkContentLengthLimit('/api/pos/transactions/sync', 1024 * 1024).allowed).toBe(true)
      expect(checkContentLengthLimit('/api/pos/transactions/sync', 2.5 * 1024 * 1024).allowed).toBe(false)
    })
  })

  describe('冪等 Upsert ＆ IDOR 防止 (syncPosTransactions)', () => {
    it('同一 transactionId の再送・返品キャンセル更新を二重計上なく冪等反映し、他アカウントの店舗・取引への書込を拒否する', async () => {
      const repo = createInMemoryTransactionRepo()
      const payload = posTransactionSyncSchema.parse({
        storeId: STORE_A,
        transactions: [
          {
            transactionId: TX_1,
            type: 'sales',
            status: 'completed',
            createdAt: '2026-12-28T02:15:00.000Z',
            updatedAt: null,
            registerId: '1',
            employeeId: 'emp-1',
            eventId: null,
            totalAmount: 1000,
            subtotalAmount: 1000,
            taxAmount: 0,
            taxInfo: '[]',
            additionalInfo: null,
            items: [],
            payments: [],
          },
        ],
      })

      const res1 = await syncPosTransactions(repo, 'user-a', payload)
      expect(res1.syncedCount).toBe(1)
      expect(repo.records.size).toBe(1)

      // 返品により status=cancelled に更新された同一取引を再送 → 件数は増えず上書きされる
      const cancelledPayload = posTransactionSyncSchema.parse({
        storeId: STORE_A,
        transactions: [
          {
            ...payload.transactions[0]!,
            status: 'cancelled',
            updatedAt: '2026-12-28T03:00:00.000Z',
          },
        ],
      })
      await syncPosTransactions(repo, 'user-a', cancelledPayload)
      expect(repo.records.size).toBe(1)
      expect(repo.records.get(TX_1)?.status).toBe('cancelled')

      // 他アカウントの storeId への送信は拒否 (IDOR 防止)
      await expect(
        syncPosTransactions(repo, 'user-a', { ...payload, storeId: STORE_B }),
      ).rejects.toThrowError(/NOT_FOUND/)

      // 他アカウントが所有する transactionId の上書きも拒否 (IDOR 防止)
      await expect(
        syncPosTransactions(repo, 'user-b', {
          ...payload,
          storeId: STORE_B,
        }),
      ).rejects.toThrowError(/FORBIDDEN|NOT_FOUND/)
    })
  })

  describe('売上分析集計 (computeSalesAnalytics)', () => {
    it('有効売上のみを集計し、取消・入出金を売上から除外して KPI・時間帯別(JST)・商品/部門別・決済方法別を算出する', () => {
      const records: PersistedTransactionRecord[] = [
        {
          transactionId: TX_1,
          userId: 'user-a',
          storeId: STORE_A,
          type: 'sales',
          status: 'completed',
          createdAt: '2026-12-28T02:15:00.000Z', // 11:15 JST
          updatedAt: null,
          registerId: '1',
          employeeId: 'emp-1',
          eventId: 'ev-1',
          totalAmount: 1500,
          subtotalAmount: 1500,
          taxAmount: 100,
          taxInfo: '[]',
          additionalInfo: null,
          syncedAt: '2026-12-28T02:15:01.000Z',
          items: [
            {
              id: ITEM_1,
              itemId: 'prod-1',
              barcodeId: null,
              name: 'C109 新刊',
              price: 1000,
              quantity: 1,
              taxRate: 0,
              taxName: null,
              taxSymbol: null,
              isTaxIncluded: false,
              discountType: null,
              discountAmount: null,
              itemTotalPrice: 1000,
              dept: DEPT_1,
              createdAt: '2026-12-28T02:15:00.000Z',
            },
            {
              id: ITEM_2,
              itemId: 'prod-2',
              barcodeId: null,
              name: 'アクキー',
              price: 500,
              quantity: 1,
              taxRate: 0,
              taxName: null,
              taxSymbol: null,
              isTaxIncluded: false,
              discountType: null,
              discountAmount: null,
              itemTotalPrice: 500,
              dept: null,
              createdAt: '2026-12-28T02:15:00.000Z',
            },
          ],
          payments: [
            {
              id: '550e8400-e29b-41d4-a716-446655440401',
              originalPaymentId: null,
              paymentMethodId: 'pm-cash',
              name: '現金',
              methodType: 'cash',
              linkType: 'none',
              amount: 2000,
              paymentType: 'payment',
              status: 'completed',
              createdAt: '2026-12-28T02:15:00.000Z',
              additionalInfo: null,
            },
            {
              id: '550e8400-e29b-41d4-a716-446655440402',
              originalPaymentId: null,
              paymentMethodId: 'pm-cash',
              name: '現金',
              methodType: 'cash',
              linkType: 'none',
              amount: -500,
              paymentType: 'change',
              status: 'completed',
              createdAt: '2026-12-28T02:15:00.000Z',
              additionalInfo: null,
            },
          ],
        },
        {
          // 取消済み売上 → 有効売上には含めない
          transactionId: TX_2,
          userId: 'user-a',
          storeId: STORE_A,
          type: 'sales',
          status: 'cancelled',
          createdAt: '2026-12-28T03:00:00.000Z',
          updatedAt: '2026-12-28T03:10:00.000Z',
          registerId: '1',
          employeeId: 'emp-1',
          eventId: 'ev-1',
          totalAmount: 9999,
          subtotalAmount: 9999,
          taxAmount: 0,
          taxInfo: '[]',
          additionalInfo: null,
          syncedAt: '2026-12-28T03:10:01.000Z',
          items: [],
          payments: [],
        },
        {
          // レジ金投入 → 売上には含めない
          transactionId: TX_3,
          userId: 'user-a',
          storeId: STORE_A,
          type: 'deposit',
          status: 'completed',
          createdAt: '2026-12-28T01:00:00.000Z',
          updatedAt: null,
          registerId: '1',
          employeeId: 'emp-1',
          eventId: 'ev-1',
          totalAmount: 10000,
          subtotalAmount: 10000,
          taxAmount: 0,
          taxInfo: '[]',
          additionalInfo: null,
          syncedAt: '2026-12-28T01:00:01.000Z',
          items: [],
          payments: [],
        },
      ]

      const analytics = computeSalesAnalytics(records, new Map([[DEPT_1, '同人誌']]))
      expect(analytics.summary.totalSales).toBe(1500)
      expect(analytics.summary.transactionCount).toBe(1)
      expect(analytics.summary.averageSpend).toBe(1500)
      expect(analytics.summary.totalItemsSold).toBe(2)
      expect(analytics.summary.totalTax).toBe(100)
      expect(analytics.summary.cancelledCount).toBe(1)

      // 11時台 JST に集計されていること
      const hour11 = analytics.hourly.find(h => h.hour === 11)
      expect(hour11?.sales).toBe(1500)
      expect(hour11?.transactionCount).toBe(1)
      expect(hour11?.itemCount).toBe(2)

      // 商品別・部門別
      expect(analytics.byItem[0]?.name).toBe('C109 新刊')
      expect(analytics.byItem[0]?.sales).toBe(1000)
      expect(analytics.byDept.find(d => d.deptId === DEPT_1)?.deptName).toBe('同人誌')
      expect(analytics.byDept.find(d => d.deptId === DEPT_1)?.sales).toBe(1000)

      // 決済方法別（お釣り -500 を差し引いた正味 1500 円）
      expect(analytics.byPayment[0]?.name).toBe('現金')
      expect(analytics.byPayment[0]?.amount).toBe(1500)

      // 担当者 (employeeId) での絞り込み
      const withAnotherEmp: PersistedTransactionRecord[] = [
        ...records,
        {
          ...records[0]!,
          transactionId: '550e8400-e29b-41d4-a716-446655440199',
          employeeId: 'emp-2',
        },
      ]
      const emp2Only = filterPersistedTransactions(withAnotherEmp, { employeeId: 'emp-2' })
      expect(emp2Only).toHaveLength(1)
      expect(emp2Only[0]?.employeeId).toBe('emp-2')
    })
  })
})
