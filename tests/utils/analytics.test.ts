import { describe, expect, it } from 'vitest'
import {
  calculateSummary,
  calculateSummaryFromFiltered,
  filterByCircle,
  filterByDateRange,
  filterByEvent,
  formatYen,
} from '~/utils/analytics'
import type { Sale } from '~/types/portal'

const sampleSales: Sale[] = [
  {
    id: 's1',
    circleId: 'c1',
    eventId: 'e1',
    productId: 'p1',
    channel: 'イベント会場',
    quantity: 10,
    unitPrice: 1000,
    unitCost: 400,
    soldAt: '2026-12-20T11:15:00+09:00',
  },
  {
    id: 's2',
    circleId: 'c2',
    eventId: 'e2',
    productId: 'p2',
    channel: '通販',
    quantity: 5,
    unitPrice: 800,
    unitCost: 300,
    soldAt: '2026-12-20T13:00:00+09:00',
  },
]

describe('filterByCircle', () => {
  it('returns all records when selectedCircleId is all', () => {
    expect(filterByCircle(sampleSales, 'all')).toHaveLength(2)
  })

  it('filters records by specific circleId', () => {
    expect(filterByCircle(sampleSales, 'c1')).toEqual([sampleSales[0]])
  })
})

describe('calculateSummary', () => {
  it('aggregates revenue, cogs, grossProfit, units, and recovery rate for all circles', () => {
    const summary = calculateSummary(sampleSales, 'all')
    expect(summary.totalRevenue).toBe(14000)
    expect(summary.totalCost).toBe(5500)
    expect(summary.grossProfit).toBe(8500)
    expect(summary.totalUnits).toBe(15)
    expect(summary.costRecoveryRate).toBeCloseTo((14000 / 5500) * 100, 1)
  })

  it('aggregates for a single circle', () => {
    const summary = calculateSummary(sampleSales, 'c1')
    expect(summary.totalRevenue).toBe(10000)
    expect(summary.totalCost).toBe(4000)
    expect(summary.grossProfit).toBe(6000)
    expect(summary.totalUnits).toBe(10)
    expect(summary.costRecoveryRate).toBe(250)
  })

  it('handles zero sales safely without NaN', () => {
    const summary = calculateSummary([], 'all')
    expect(summary.totalRevenue).toBe(0)
    expect(summary.costRecoveryRate).toBe(0)
  })
})

describe('filterByEvent', () => {
  it('returns all items when selectedEventId is all', () => {
    expect(filterByEvent(sampleSales, 'all')).toHaveLength(2)
  })

  it('filters items strictly by matching eventId', () => {
    expect(filterByEvent(sampleSales, 'e1')).toEqual([sampleSales[0]])
  })
})

describe('filterByDateRange', () => {
  const datedSales: Sale[] = [
    { ...sampleSales[0]!, id: 'd1', soldAt: '2026-11-08T11:30:00+09:00' },
    { ...sampleSales[0]!, id: 'd2', soldAt: '2026-12-01T09:00:00+09:00' },
    { ...sampleSales[0]!, id: 'd3', soldAt: '2026-12-21T23:59:00+09:00' },
  ]

  it('returns all items when both dateFrom and dateTo are empty', () => {
    expect(filterByDateRange(datedSales, s => s.soldAt, '', '')).toHaveLength(3)
  })

  it('filters inclusively on YYYY-MM-DD boundaries for ISO datetime strings', () => {
    const result = filterByDateRange(datedSales, s => s.soldAt, '2026-12-01', '2026-12-21')
    expect(result.map(r => r.id)).toEqual(['d2', 'd3'])
  })

  it('supports dateFrom only and dateTo only', () => {
    expect(filterByDateRange(datedSales, s => s.soldAt, '2026-12-01', '').map(r => r.id)).toEqual([
      'd2',
      'd3',
    ])
    expect(filterByDateRange(datedSales, s => s.soldAt, '', '2026-11-30').map(r => r.id)).toEqual([
      'd1',
    ])
  })
})

describe('calculateSummaryFromFiltered', () => {
  it('computes summary directly from pre-filtered sales', () => {
    const summary = calculateSummaryFromFiltered([sampleSales[0]!])
    expect(summary.totalRevenue).toBe(10000)
    expect(summary.totalCost).toBe(4000)
    expect(summary.grossProfit).toBe(6000)
    expect(summary.costRecoveryRate).toBe(250)
  })
})

describe('formatYen', () => {
  it('formats positive, zero, and negative yen values with separators', () => {
    expect(formatYen(123456)).toBe('¥123,456')
    expect(formatYen(0)).toBe('¥0')
    expect(formatYen(-2500)).toBe('-¥2,500')
  })
})
