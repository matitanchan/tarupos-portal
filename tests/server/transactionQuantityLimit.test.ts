import { describe, expect, it } from 'vitest'
import { posTransactionSyncSchema } from '../../server/services/posTransactionSchema'

const STORE_A = '550e8400-e29b-41d4-a716-446655440001'
const TX_1 = '550e8400-e29b-41d4-a716-446655440101'

function makeItem(index: number, quantity: number) {
  const hex = (index + 1).toString(16).padStart(12, '0')
  return {
    id: `550e8400-e29b-41d4-a716-${hex}`,
    itemId: `prod-${index + 1}`,
    barcodeId: null,
    name: `テスト本 ${index + 1}`,
    price: 500,
    quantity,
    taxRate: 0,
    taxName: '非課税',
    taxSymbol: '非',
    isTaxIncluded: false,
    discountType: null,
    discountAmount: null,
    itemTotalPrice: 500 * quantity,
    dept: null,
    createdAt: '2026-12-28T03:00:00.000Z',
  }
}

function makeTx(items: ReturnType<typeof makeItem>[]) {
  return {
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
        totalAmount: 1000,
        subtotalAmount: 1000,
        taxAmount: 0,
        taxInfo: '[]',
        additionalInfo: null,
        items,
        payments: [],
        discounts: [],
      },
    ],
  }
}

describe('取引ごとの商品点数上限 999 点 (posTransactionSchema)', () => {
  it('999 行×1 点（合計 999 点）および 1 行×999 点（合計 999 点）は受理される', () => {
    const items999Rows = Array.from({ length: 999 }, (_, i) => makeItem(i, 1))
    expect(posTransactionSyncSchema.safeParse(makeTx(items999Rows)).success).toBe(true)

    const item1Row999Qty = [makeItem(0, 999)]
    expect(posTransactionSyncSchema.safeParse(makeTx(item1Row999Qty)).success).toBe(true)
  })

  it('合計 1000 点（1000 行×1 点 または 2 行×500 点）は拒否される', () => {
    const items1000Rows = Array.from({ length: 1000 }, (_, i) => makeItem(i, 1))
    expect(posTransactionSyncSchema.safeParse(makeTx(items1000Rows)).success).toBe(false)

    const items2Rows500Each = [makeItem(0, 500), makeItem(1, 500)]
    expect(posTransactionSyncSchema.safeParse(makeTx(items2Rows500Each)).success).toBe(false)
  })
})
