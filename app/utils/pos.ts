import type {
  PosItemDiscountType,
  PosPaymentMethodType,
  PosTaxBreakdown,
  PosTransaction,
  PosTransactionDiscountType,
  PosTransactionStatus,
  PosTransactionType,
} from '~/types/portal'

export interface PosItemCalcInput {
  price: number
  quantity: number
  taxRate: number
  taxName?: string
  taxSymbol?: string
  isTaxIncluded: boolean
  discountType?: PosItemDiscountType
  discountAmount?: number
}

export interface PosDiscountCalcInput {
  discountType: PosTransactionDiscountType
  name: string
  amount: number
}

export interface PosTransactionCalcResult {
  itemsTotal: number
  discountTotal: number
  totalAmount: number
  subtotalAmount: number
  taxAmount: number
  taxInfo: PosTaxBreakdown[]
}

export interface PosTransactionFilter {
  storeId: string
  eventId: string
  type: 'all' | PosTransactionType
  status: 'all' | PosTransactionStatus
  dateFrom: string
  dateTo: string
  transactionIdQuery?: string
  registerId?: string
}

export function calculateItemTotal(item: PosItemCalcInput): number {
  const gross = item.price * item.quantity
  let discounted = gross

  if (item.discountType === 'subtract' && item.discountAmount) {
    discounted = gross - item.discountAmount
  } else if (item.discountType === 'percent' && item.discountAmount) {
    discounted = Math.ceil(gross * (1 - item.discountAmount / 100))
  }

  const clamped = Math.max(0, discounted)
  if (item.isTaxIncluded || item.taxRate <= 0) {
    return clamped
  }

  return Math.floor(clamped * (1 + item.taxRate / 100))
}

export function calculatePosTransactionTotals(
  items: PosItemCalcInput[],
  discounts: PosDiscountCalcInput[],
): PosTransactionCalcResult {
  const bucketMap = new Map<number, PosTaxBreakdown>()
  let itemsTotal = 0

  for (const item of items) {
    const lineTotal = calculateItemTotal(item)
    itemsTotal += lineTotal

    const existing = bucketMap.get(item.taxRate) ?? {
      taxRate: item.taxRate,
      taxName: item.taxName ?? (item.taxRate === 0 ? '非課税' : `消費税 ${item.taxRate}%`),
      symbol: item.taxSymbol ?? (item.taxRate === 0 ? '非' : '税'),
      targetAmount: 0,
      taxAmount: 0,
    }
    existing.targetAmount += lineTotal
    bucketMap.set(item.taxRate, existing)
  }

  const discountTotal = discounts.reduce((sum, d) => sum + Math.max(0, d.amount), 0)
  const totalAmount = Math.max(0, itemsTotal - discountTotal)

  const ratio = itemsTotal > 0 ? totalAmount / itemsTotal : 0
  let taxAmount = 0
  const taxInfo: PosTaxBreakdown[] = Array.from(bucketMap.values())
    .sort((a, b) => b.taxRate - a.taxRate)
    .map((bucket) => {
      const adjustedTarget = Math.round(bucket.targetAmount * ratio)
      const tax =
        bucket.taxRate > 0
          ? Math.floor((adjustedTarget * bucket.taxRate) / (100 + bucket.taxRate))
          : 0
      taxAmount += tax
      return {
        ...bucket,
        targetAmount: adjustedTarget,
        taxAmount: tax,
      }
    })

  return {
    itemsTotal,
    discountTotal,
    totalAmount,
    subtotalAmount: totalAmount - taxAmount,
    taxAmount,
    taxInfo,
  }
}

export function filterPosTransactions(
  transactions: PosTransaction[],
  filter: PosTransactionFilter,
): PosTransaction[] {
  const idQuery = (filter.transactionIdQuery ?? '').trim().toLowerCase()
  const regFilter = (filter.registerId ?? '').trim()

  return transactions.filter((tx) => {
    if (filter.storeId !== 'all' && tx.storeId !== filter.storeId) return false
    if (filter.eventId !== 'all' && tx.eventId !== filter.eventId) return false
    if (filter.type !== 'all' && tx.type !== filter.type) return false
    if (filter.status !== 'all' && tx.status !== filter.status) return false
    if (idQuery && !tx.transactionId.toLowerCase().includes(idQuery)) return false
    if (regFilter && regFilter !== 'all' && tx.registerId !== regFilter) return false

    const datePart = tx.createdAt.slice(0, 10)
    if (filter.dateFrom && datePart < filter.dateFrom) return false
    if (filter.dateTo && datePart > filter.dateTo) return false
    return true
  })
}

export function formatTransactionTypeLabel(type: PosTransactionType): string {
  const labels: Record<PosTransactionType, string> = {
    sales: '売上',
    deposit: '入金',
    withdrawal: '出金',
    open: '開局',
    check: '点検',
    settlement: '精算',
  }
  return labels[type]
}

export function formatTransactionStatusLabel(status: PosTransactionStatus): string {
  return status === 'completed' ? '完了' : '取消/返品'
}

export function formatPaymentMethodTypeLabel(type: PosPaymentMethodType): string {
  const labels: Record<PosPaymentMethodType, string> = {
    cash: '現金',
    gift: '商品券',
    credit: 'クレジット',
    emoney: '電子マネー',
    code: 'コード決済',
    other: 'その他',
  }
  return labels[type]
}
