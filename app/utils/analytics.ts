import type {
  CircleContextId,
  Sale,
} from '~/types/portal'

export interface FinancialSummary {
  totalRevenue: number
  totalCost: number
  grossProfit: number
  totalUnits: number
  costRecoveryRate: number
}

export function filterByCircle<T extends { circleId: string | null }>(
  items: T[],
  selectedCircleId: CircleContextId,
): T[] {
  if (selectedCircleId === 'all') {
    return items
  }
  return items.filter(item => item.circleId === selectedCircleId)
}

export function filterByEvent<T extends { eventId: string | null }>(
  items: T[],
  selectedEventId: string,
): T[] {
  if (!selectedEventId || selectedEventId === 'all') {
    return items
  }
  return items.filter(item => item.eventId === selectedEventId)
}

export function filterByDateRange<T>(
  items: T[],
  getDate: (item: T) => string,
  dateFrom: string,
  dateTo: string,
): T[] {
  const from = dateFrom.trim()
  const to = dateTo.trim()
  if (!from && !to) {
    return items
  }

  return items.filter((item) => {
    const raw = getDate(item)
    const datePart = raw.slice(0, 10)
    if (from && datePart < from) return false
    if (to && datePart > to) return false
    return true
  })
}

export function calculateSummaryFromFiltered(sales: Sale[]): FinancialSummary {
  const totalRevenue = sales.reduce((sum, sale) => sum + sale.quantity * sale.unitPrice, 0)
  const totalCost = sales.reduce((sum, sale) => sum + sale.quantity * sale.unitCost, 0)
  const totalUnits = sales.reduce((sum, sale) => sum + sale.quantity, 0)
  const grossProfit = totalRevenue - totalCost
  const costRecoveryRate = totalCost > 0 ? (totalRevenue / totalCost) * 100 : 0

  return {
    totalRevenue,
    totalCost,
    grossProfit,
    totalUnits,
    costRecoveryRate,
  }
}

export function calculateSummary(
  sales: Sale[],
  selectedCircleId: CircleContextId,
): FinancialSummary {
  return calculateSummaryFromFiltered(filterByCircle(sales, selectedCircleId))
}

export function formatYen(amount: number): string {
  const rounded = Math.round(amount)
  const formatted = Math.abs(rounded).toLocaleString('ja-JP')
  return rounded < 0 ? `-¥${formatted}` : `¥${formatted}`
}

export interface HourlyTrendPoint {
  hour: number
  label: string
  amount: number
  units: number
  percent: number
}

export interface HourlyFilterOption {
  value: string
  label: string
}

export interface HourlyFilterOptions {
  events: HourlyFilterOption[]
  channels: HourlyFilterOption[]
  dates: HourlyFilterOption[]
  products: HourlyFilterOption[]
}

export function getHourlyFilterOptions(
  sales: Sale[],
  getEventName: (eventId: string) => string,
  getProductName: (productId: string) => string,
): HourlyFilterOptions {
  const eventIds = Array.from(new Set(sales.map(s => s.eventId)))
  const channels = Array.from(new Set(sales.map(s => s.channel)))
  const dates = Array.from(new Set(sales.map(s => s.soldAt.slice(0, 10)))).sort()
  const productIds = Array.from(new Set(sales.map(s => s.productId)))

  return {
    events: eventIds.map(id => ({ value: `event:${id}`, label: getEventName(id) })),
    channels: channels.map(ch => ({ value: `channel:${ch}`, label: ch })),
    dates: dates.map(d => ({ value: `date:${d}`, label: d })),
    products: productIds.map(id => ({ value: `product:${id}`, label: getProductName(id) })),
  }
}

export function buildHourlyTrend(sales: Sale[], filterKey: string): HourlyTrendPoint[] {
  const filtered = sales.filter((sale) => {
    if (!filterKey || filterKey === 'all') return true
    if (filterKey.startsWith('event:')) return sale.eventId === filterKey.slice(6)
    if (filterKey.startsWith('channel:')) return sale.channel === filterKey.slice(8)
    if (filterKey.startsWith('date:')) return sale.soldAt.slice(0, 10) === filterKey.slice(5)
    if (filterKey.startsWith('product:')) return sale.productId === filterKey.slice(8)
    return true
  })

  if (filtered.length === 0) {
    return []
  }

  const map = new Map<number, { amount: number; units: number }>()
  filtered.forEach((sale) => {
    const hour = new Date(sale.soldAt).getHours()
    const current = map.get(hour) ?? { amount: 0, units: 0 }
    current.amount += sale.quantity * sale.unitPrice
    current.units += sale.quantity
    map.set(hour, current)
  })

  const entries = Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hour, data]) => ({
      hour,
      label: `${hour}:00`,
      amount: data.amount,
      units: data.units,
    }))

  const max = Math.max(...entries.map(e => e.amount), 1)
  return entries.map(e => ({
    ...e,
    percent: Math.round((e.amount / max) * 100),
  }))
}
