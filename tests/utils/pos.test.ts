import { describe, expect, it } from 'vitest'
import {
  calculateItemTotal,
  calculatePosTransactionTotals,
  filterPosTransactions,
  formatTransactionStatusLabel,
  formatTransactionTypeLabel,
} from '~/utils/pos'
import type { PosTransaction } from '~/types/portal'

describe('calculateItemTotal', () => {
  it('calculates tax-included item without discount', () => {
    expect(
      calculateItemTotal({
        price: 1000,
        quantity: 2,
        taxRate: 10,
        isTaxIncluded: true,
      }),
    ).toBe(2000)
  })

  it('calculates tax-excluded item with 10% tax', () => {
    expect(
      calculateItemTotal({
        price: 1000,
        quantity: 1,
        taxRate: 10,
        isTaxIncluded: false,
      }),
    ).toBe(1100)
  })

  it('applies subtract and percent item discounts and clamps at 0', () => {
    expect(
      calculateItemTotal({
        price: 1000,
        quantity: 1,
        taxRate: 0,
        isTaxIncluded: true,
        discountType: 'subtract',
        discountAmount: 200,
      }),
    ).toBe(800)

    expect(
      calculateItemTotal({
        price: 1000,
        quantity: 2,
        taxRate: 0,
        isTaxIncluded: true,
        discountType: 'percent',
        discountAmount: 10,
      }),
    ).toBe(1800)

    expect(
      calculateItemTotal({
        price: 500,
        quantity: 1,
        taxRate: 0,
        isTaxIncluded: true,
        discountType: 'subtract',
        discountAmount: 900,
      }),
    ).toBe(0)
  })
})

describe('calculatePosTransactionTotals', () => {
  it('aggregates tax-free and taxed items with taxInfo breakdown', () => {
    const result = calculatePosTransactionTotals(
      [
        {
          price: 1000,
          quantity: 1,
          taxRate: 0,
          taxName: '非課税',
          taxSymbol: '非',
          isTaxIncluded: true,
        },
        {
          price: 1100,
          quantity: 1,
          taxRate: 10,
          taxName: '標準税率10%',
          taxSymbol: '標',
          isTaxIncluded: true,
        },
      ],
      [],
    )

    expect(result.totalAmount).toBe(2100)
    expect(result.taxAmount).toBe(100)
    expect(result.subtotalAmount).toBe(2000)
    expect(result.discountTotal).toBe(0)
    expect(result.taxInfo).toHaveLength(2)
  })

  it('applies bundle and cashless discounts and clamps final total at 0', () => {
    const result = calculatePosTransactionTotals(
      [
        {
          price: 1000,
          quantity: 2,
          taxRate: 10,
          taxName: '標準税率10%',
          taxSymbol: '標',
          isTaxIncluded: true,
        },
      ],
      [
        { discountType: 'bundle', name: '新刊既刊セット割', amount: 300 },
        { discountType: 'cashless', name: 'キャッシュレス5%OFF', amount: 85 },
      ],
    )

    expect(result.discountTotal).toBe(385)
    expect(result.totalAmount).toBe(1615)
    expect(result.subtotalAmount + result.taxAmount).toBe(1615)

    const clamped = calculatePosTransactionTotals(
      [
        {
          price: 500,
          quantity: 1,
          taxRate: 0,
          taxName: '非課税',
          taxSymbol: '非',
          isTaxIncluded: true,
        },
      ],
      [{ discountType: 'bundle', name: '過大割引テスト', amount: 1000 }],
    )
    expect(clamped.totalAmount).toBe(0)
  })
})

describe('filterPosTransactions', () => {
  const sampleTransactions: PosTransaction[] = [
    {
      transactionId: 'tx-1',
      type: 'sales',
      status: 'completed',
      createdAt: '2026-12-21T11:00:00+09:00',
      storeId: 'c-archive',
      registerId: '1',
      employeeId: 'emp-1',
      eventId: 'e-c109',
      totalAmount: 1000,
      subtotalAmount: 1000,
      taxAmount: 0,
      taxInfo: [],
      items: [],
      payments: [],
      discounts: [],
    },
    {
      transactionId: 'tx-2',
      type: 'sales',
      status: 'cancelled',
      createdAt: '2026-12-21T12:00:00+09:00',
      storeId: 'c-archive',
      registerId: '1',
      employeeId: 'emp-1',
      eventId: 'e-c109',
      totalAmount: 1500,
      subtotalAmount: 1500,
      taxAmount: 0,
      taxInfo: [],
      items: [],
      payments: [],
      discounts: [],
    },
    {
      transactionId: 'tx-3',
      type: 'open',
      status: 'completed',
      createdAt: '2026-12-20T09:00:00+09:00',
      storeId: 'c-aotsuki',
      registerId: '2',
      employeeId: 'emp-1',
      eventId: 'e-tbf21',
      totalAmount: 30000,
      subtotalAmount: 30000,
      taxAmount: 0,
      taxInfo: [],
      items: [],
      payments: [],
      discounts: [],
    },
  ]

  it('filters by store, event, type, status, and date range', () => {
    expect(
      filterPosTransactions(sampleTransactions, {
        storeId: 'c-archive',
        eventId: 'e-c109',
        type: 'sales',
        status: 'completed',
        dateFrom: '2026-12-21',
        dateTo: '2026-12-21',
      }).map(t => t.transactionId),
    ).toEqual(['tx-1'])

    expect(
      filterPosTransactions(sampleTransactions, {
        storeId: 'all',
        eventId: 'all',
        type: 'all',
        status: 'cancelled',
        dateFrom: '',
        dateTo: '',
      }).map(t => t.transactionId),
    ).toEqual(['tx-2'])
  })

  it('filters by transactionId query (case-insensitive) and registerId', () => {
    expect(
      filterPosTransactions(sampleTransactions, {
        storeId: 'all',
        eventId: 'all',
        type: 'all',
        status: 'all',
        dateFrom: '',
        dateTo: '',
        transactionIdQuery: 'TX-2',
      }).map(t => t.transactionId),
    ).toEqual(['tx-2'])

    expect(
      filterPosTransactions(sampleTransactions, {
        storeId: 'all',
        eventId: 'all',
        type: 'all',
        status: 'all',
        dateFrom: '',
        dateTo: '',
        registerId: '2',
      }).map(t => t.transactionId),
    ).toEqual(['tx-3'])

    expect(
      filterPosTransactions(sampleTransactions, {
        storeId: 'all',
        eventId: 'all',
        type: 'all',
        status: 'all',
        dateFrom: '',
        dateTo: '',
        transactionIdQuery: 'tx-',
        registerId: '1',
      }).map(t => t.transactionId),
    ).toEqual(['tx-1', 'tx-2'])
  })
})

describe('label formatters', () => {
  it('formats POS transaction types and statuses in Japanese', () => {
    expect(formatTransactionTypeLabel('sales')).toBe('売上')
    expect(formatTransactionTypeLabel('deposit')).toBe('入金')
    expect(formatTransactionTypeLabel('withdrawal')).toBe('出金')
    expect(formatTransactionTypeLabel('open')).toBe('開局')
    expect(formatTransactionTypeLabel('check')).toBe('点検')
    expect(formatTransactionTypeLabel('settlement')).toBe('精算')
    expect(formatTransactionStatusLabel('completed')).toBe('完了')
    expect(formatTransactionStatusLabel('cancelled')).toBe('取消/返品')
  })
})
