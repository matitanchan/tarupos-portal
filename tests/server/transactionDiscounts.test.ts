import { describe, expect, it } from 'vitest'
import { posTransactionSyncSchema } from '../../server/services/posTransactionSchema'
import {
  syncPosTransactions,
  type PersistedTransactionRecord,
  type TransactionSyncRepository,
} from '../../server/services/transactionSyncService'

const STORE_A = '550e8400-e29b-41d4-a716-446655440001'
const TX_1 = '550e8400-e29b-41d4-a716-446655440101'
const DISC_1 = '550e8400-e29b-41d4-a716-446655440501'
const DISC_2 = '550e8400-e29b-41d4-a716-446655440502'

function createRepo(): TransactionSyncRepository & {
  records: Map<string, PersistedTransactionRecord>
} {
  const records = new Map<string, PersistedTransactionRecord>()
  return {
    records,
    async isStoreOwnedByUser(storeId, userId) {
      return storeId === STORE_A && userId === 'user-a'
    },
    async findTransactionOwner(txId) {
      return records.get(txId)?.userId ?? null
    },
    async upsertTransaction(record) {
      records.set(record.transactionId, structuredClone(record))
    },
    async listTransactionsByStore(userId, storeId) {
      return Array.from(records.values()).filter(
        r => r.userId === userId && r.storeId === storeId,
      )
    },
  }
}

describe('取引割引明細 (transaction_discounts) 同期', () => {
  it('まとめ売り・キャッシュレス割引を含む取引バッチを検証・保存できる', async () => {
    const payload = {
      storeId: STORE_A,
      transactions: [
        {
          transactionId: TX_1,
          type: 'sales',
          status: 'completed',
          createdAt: '2026-12-28T03:00:00.000Z',
          updatedAt: null,
          registerId: '1',
          employeeId: 'emp-1',
          eventId: null,
          totalAmount: 1700,
          subtotalAmount: 2000,
          taxAmount: 0,
          taxInfo: '[]',
          additionalInfo: null,
          items: [],
          payments: [],
          discounts: [
            {
              id: DISC_1,
              discountType: 'bundle',
              name: '新刊3冊セット割',
              amount: 200,
              createdAt: '2026-12-28T03:00:00.000Z',
            },
            {
              id: DISC_2,
              discountType: 'cashless',
              name: 'キャッシュレス割引',
              amount: 100,
              createdAt: '2026-12-28T03:00:00.000Z',
            },
          ],
        },
      ],
    }

    const parsed = posTransactionSyncSchema.parse(payload)
    expect(parsed.transactions[0]?.discounts).toHaveLength(2)

    const repo = createRepo()
    await syncPosTransactions(repo, 'user-a', parsed)

    const saved = repo.records.get(TX_1)
    expect(saved?.discounts).toHaveLength(2)
    expect(saved?.discounts?.[0]).toMatchObject({
      id: DISC_1,
      discountType: 'bundle',
      name: '新刊3冊セット割',
      amount: 200,
    })
  })
})
