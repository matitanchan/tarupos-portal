import { describe, expect, it } from 'vitest'
import { buildHourlyTrend, getHourlyFilterOptions } from '~/utils/analytics'
import type { Sale } from '~/types/portal'

const sampleSales: Sale[] = [
  {
    id: 's1',
    circleId: 'c1',
    eventId: 'e1',
    productId: 'p1',
    channel: 'イベント会場',
    quantity: 2,
    unitPrice: 1000,
    unitCost: 400,
    soldAt: '2026-12-20T10:15:00+09:00',
  },
  {
    id: 's2',
    circleId: 'c1',
    eventId: 'e1',
    productId: 'p2',
    channel: 'イベント会場',
    quantity: 1,
    unitPrice: 1500,
    unitCost: 600,
    soldAt: '2026-12-21T10:30:00+09:00',
  },
  {
    id: 's3',
    circleId: 'c1',
    eventId: 'e1',
    productId: 'p1',
    channel: '通販',
    quantity: 4,
    unitPrice: 1000,
    unitCost: 400,
    soldAt: '2026-12-21T16:00:00+09:00',
  },
  {
    id: 's4',
    circleId: 'c1',
    eventId: 'e2',
    productId: 'p2',
    channel: '委託販売',
    quantity: 1,
    unitPrice: 1500,
    unitCost: 600,
    soldAt: '2026-12-21T09:00:00+09:00',
  },
]

describe('buildHourlyTrend', () => {
  it('aggregates all sales sorted by hour including dynamic hours like 9:00 and 16:00', () => {
    const trend = buildHourlyTrend(sampleSales, 'all')
    expect(trend.map(t => t.label)).toEqual(['9:00', '10:00', '16:00'])
    expect(trend.map(t => t.amount)).toEqual([1500, 3500, 4000])
    expect(trend.map(t => t.units)).toEqual([1, 3, 4])
    expect(trend[2]?.percent).toBe(100)
    expect(trend[0]?.percent).toBe(38)
  })

  it('filters by date', () => {
    const trend = buildHourlyTrend(sampleSales, 'date:2026-12-20')
    expect(trend).toEqual([{ hour: 10, label: '10:00', amount: 2000, units: 2, percent: 100 }])
  })

  it('filters by product', () => {
    const trend = buildHourlyTrend(sampleSales, 'product:p1')
    expect(trend.map(t => ({ label: t.label, amount: t.amount, units: t.units }))).toEqual([
      { label: '10:00', amount: 2000, units: 2 },
      { label: '16:00', amount: 4000, units: 4 },
    ])
  })

  it('filters by channel', () => {
    const trend = buildHourlyTrend(sampleSales, 'channel:通販')
    expect(trend).toEqual([{ hour: 16, label: '16:00', amount: 4000, units: 4, percent: 100 }])
  })

  it('filters by event', () => {
    const trend = buildHourlyTrend(sampleSales, 'event:e2')
    expect(trend).toEqual([{ hour: 9, label: '9:00', amount: 1500, units: 1, percent: 100 }])
  })

  it('returns empty array when no sales match', () => {
    expect(buildHourlyTrend([], 'all')).toEqual([])
    expect(buildHourlyTrend(sampleSales, 'date:2026-01-01')).toEqual([])
  })
})

describe('getHourlyFilterOptions', () => {
  it('extracts unique events, channels, dates, and products from sales', () => {
    const options = getHourlyFilterOptions(
      sampleSales,
      id => (id === 'e1' ? 'コミケ109' : 'BOOTH'),
      id => (id === 'p1' ? '新刊A' : '資料集B'),
    )

    expect(options.events).toEqual([
      { value: 'event:e1', label: 'コミケ109' },
      { value: 'event:e2', label: 'BOOTH' },
    ])
    expect(options.channels).toEqual([
      { value: 'channel:イベント会場', label: 'イベント会場' },
      { value: 'channel:通販', label: '通販' },
      { value: 'channel:委託販売', label: '委託販売' },
    ])
    expect(options.dates).toEqual([
      { value: 'date:2026-12-20', label: '2026-12-20' },
      { value: 'date:2026-12-21', label: '2026-12-21' },
    ])
    expect(options.products).toEqual([
      { value: 'product:p1', label: '新刊A' },
      { value: 'product:p2', label: '資料集B' },
    ])
  })
})
