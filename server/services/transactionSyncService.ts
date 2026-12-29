import { ServiceError } from './errors'
import type { PosTransactionSyncInput } from './posTransactionSchema'

export interface PersistedTransactionItemRecord {
  id: string
  itemId: string
  barcodeId: string | null
  name: string
  price: number
  quantity: number
  taxRate: number
  taxName: string | null
  taxSymbol: string | null
  isTaxIncluded: boolean
  discountType: string | null
  discountAmount: number | null
  itemTotalPrice: number
  dept: string | null
  createdAt: string
}

export interface PersistedTransactionPaymentRecord {
  id: string
  originalPaymentId: string | null
  paymentMethodId: string | null
  name: string
  methodType: string
  linkType: string
  amount: number
  paymentType: string
  status: string
  createdAt: string
  additionalInfo: string | null
}

export interface PersistedTransactionDiscountRecord {
  id: string
  discountType: string
  name: string
  amount: number
  createdAt: string
}

export interface PersistedTransactionRecord {
  transactionId: string
  userId: string
  storeId: string
  type: string
  status: string
  createdAt: string
  updatedAt: string | null
  registerId: string
  employeeId: string
  eventId: string | null
  totalAmount: number
  subtotalAmount: number
  taxAmount: number
  taxInfo: string
  additionalInfo: string | null
  syncedAt: string
  items: PersistedTransactionItemRecord[]
  payments: PersistedTransactionPaymentRecord[]
  discounts?: PersistedTransactionDiscountRecord[]
}

export interface TransactionSyncRepository {
  isStoreOwnedByUser(storeId: string, userId: string): Promise<boolean>
  findTransactionOwner(transactionId: string): Promise<string | null>
  upsertTransaction(record: PersistedTransactionRecord): Promise<void>
  listTransactionsByStore(userId: string, storeId: string): Promise<PersistedTransactionRecord[]>
  listTransactionsByUser?(userId: string): Promise<PersistedTransactionRecord[]>
}

export interface TransactionFilterOptions {
  eventId?: string
  dateFrom?: string
  dateTo?: string
  type?: string
  status?: string
  registerId?: string
  employeeId?: string
  q?: string
}

export async function syncPosTransactions(
  repo: TransactionSyncRepository,
  userId: string,
  input: PosTransactionSyncInput,
): Promise<{ syncedCount: number; syncedAt: string }> {
  const owned = await repo.isStoreOwnedByUser(input.storeId, userId)
  if (!owned) {
    throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
  }

  const nowIso = new Date().toISOString()

  // IDOR 防止: 既存取引の所有者が他アカウントの場合は全件拒否
  for (const tx of input.transactions) {
    const existingOwner = await repo.findTransactionOwner(tx.transactionId)
    if (existingOwner !== null && existingOwner !== userId) {
      throw new ServiceError('FORBIDDEN', 'この取引 ID を更新する権限がありません。')
    }
  }

  for (const tx of input.transactions) {
    await repo.upsertTransaction({
      transactionId: tx.transactionId,
      userId,
      storeId: input.storeId,
      type: tx.type,
      status: tx.status,
      createdAt: tx.createdAt,
      updatedAt: tx.updatedAt ?? null,
      registerId: tx.registerId,
      employeeId: tx.employeeId,
      eventId: tx.eventId ?? null,
      totalAmount: tx.totalAmount,
      subtotalAmount: tx.subtotalAmount,
      taxAmount: tx.taxAmount,
      taxInfo: tx.taxInfo ?? '[]',
      additionalInfo: tx.additionalInfo ?? null,
      syncedAt: nowIso,
      items: tx.items.map(i => ({
        id: i.id,
        itemId: i.itemId,
        barcodeId: i.barcodeId ?? null,
        name: i.name,
        price: i.price,
        quantity: i.quantity,
        taxRate: i.taxRate,
        taxName: i.taxName ?? null,
        taxSymbol: i.taxSymbol ?? null,
        isTaxIncluded: i.isTaxIncluded,
        discountType: i.discountType ?? null,
        discountAmount: i.discountAmount ?? null,
        itemTotalPrice: i.itemTotalPrice,
        dept: i.dept ?? null,
        createdAt: i.createdAt,
      })),
      payments: tx.payments.map(p => ({
        id: p.id,
        originalPaymentId: p.originalPaymentId ?? null,
        paymentMethodId: p.paymentMethodId ?? null,
        name: p.name,
        methodType: p.methodType,
        linkType: p.linkType,
        amount: p.amount,
        paymentType: p.paymentType,
        status: p.status,
        createdAt: p.createdAt,
        additionalInfo: p.additionalInfo ?? null,
      })),
      discounts: (tx.discounts ?? []).map(d => ({
        id: d.id,
        discountType: d.discountType,
        name: d.name,
        amount: d.amount,
        createdAt: d.createdAt,
      })),
    })
  }

  return { syncedCount: input.transactions.length, syncedAt: nowIso }
}

function toJstDateString(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return ''
  const jst = new Date(ms + 9 * 60 * 60 * 1000)
  return jst.toISOString().slice(0, 10)
}

function toJstHour(iso: string): number {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return 0
  const jst = new Date(ms + 9 * 60 * 60 * 1000)
  return jst.getUTCHours()
}

export function filterPersistedTransactions(
  records: PersistedTransactionRecord[],
  filter: TransactionFilterOptions,
): PersistedTransactionRecord[] {
  const kw = filter.q?.trim().toLowerCase() ?? ''
  return records.filter((tx) => {
    if (filter.eventId && filter.eventId !== 'all' && tx.eventId !== filter.eventId) {
      return false
    }
    if (filter.type && filter.type !== 'all' && tx.type !== filter.type) {
      return false
    }
    if (filter.status && filter.status !== 'all' && tx.status !== filter.status) {
      return false
    }
    if (filter.registerId && filter.registerId !== 'all' && tx.registerId !== filter.registerId) {
      return false
    }
    if (filter.employeeId && filter.employeeId !== 'all' && tx.employeeId !== filter.employeeId) {
      return false
    }
    if (filter.dateFrom || filter.dateTo) {
      const dateStr = toJstDateString(tx.createdAt)
      if (filter.dateFrom && dateStr < filter.dateFrom) return false
      if (filter.dateTo && dateStr > filter.dateTo) return false
    }
    if (kw) {
      const matchId = tx.transactionId.toLowerCase().includes(kw)
      const matchItem = tx.items.some(i => i.name.toLowerCase().includes(kw))
      if (!matchId && !matchItem) return false
    }
    return true
  })
}

export interface SalesAnalyticsSummary {
  totalSales: number
  transactionCount: number
  averageSpend: number
  totalItemsSold: number
  totalTax: number
  cancelledCount: number
}

export interface HourlyAnalyticsRow {
  hour: number
  sales: number
  transactionCount: number
  itemCount: number
}

export interface ItemAnalyticsRow {
  itemId: string
  name: string
  deptId: string | null
  deptName: string
  quantity: number
  sales: number
  sharePercent: number
}

export interface DeptAnalyticsRow {
  deptId: string
  deptName: string
  quantity: number
  sales: number
  sharePercent: number
}

export interface PaymentAnalyticsRow {
  name: string
  methodType: string
  amount: number
  count: number
  sharePercent: number
}

export interface SalesAnalyticsResponse {
  summary: SalesAnalyticsSummary
  hourly: HourlyAnalyticsRow[]
  byItem: ItemAnalyticsRow[]
  byDept: DeptAnalyticsRow[]
  byPayment: PaymentAnalyticsRow[]
}

export function computeSalesAnalytics(
  records: PersistedTransactionRecord[],
  deptNameMap: Map<string, string>,
): SalesAnalyticsResponse {
  const validSales = records.filter(tx => tx.type === 'sales' && tx.status === 'completed')
  const cancelledSales = records.filter(tx => tx.type === 'sales' && tx.status === 'cancelled')

  const totalSales = validSales.reduce((sum, tx) => sum + tx.totalAmount, 0)
  const transactionCount = validSales.length
  const averageSpend = transactionCount > 0 ? Math.round(totalSales / transactionCount) : 0
  const totalTax = validSales.reduce((sum, tx) => sum + tx.taxAmount, 0)

  const hourlyMap = new Map<number, HourlyAnalyticsRow>()
  for (let h = 0; h < 24; h++) {
    hourlyMap.set(h, { hour: h, sales: 0, transactionCount: 0, itemCount: 0 })
  }

  const itemMap = new Map<string, { itemId: string; name: string; deptId: string | null; quantity: number; sales: number }>()
  const deptMap = new Map<string, { deptId: string; quantity: number; sales: number }>()
  const paymentMap = new Map<string, { name: string; methodType: string; amount: number; count: number }>()

  let totalItemsSold = 0

  for (const tx of validSales) {
    const hRow = hourlyMap.get(toJstHour(tx.createdAt))!
    hRow.sales += tx.totalAmount
    hRow.transactionCount += 1

    for (const item of tx.items) {
      totalItemsSold += item.quantity
      hRow.itemCount += item.quantity

      const itemKey = `${item.itemId}:${item.name}`
      const curItem = itemMap.get(itemKey) ?? {
        itemId: item.itemId,
        name: item.name,
        deptId: item.dept,
        quantity: 0,
        sales: 0,
      }
      curItem.quantity += item.quantity
      curItem.sales += item.itemTotalPrice
      itemMap.set(itemKey, curItem)

      const deptKey = item.dept ?? '__none__'
      const curDept = deptMap.get(deptKey) ?? { deptId: deptKey, quantity: 0, sales: 0 }
      curDept.quantity += item.quantity
      curDept.sales += item.itemTotalPrice
      deptMap.set(deptKey, curDept)
    }

    // 決済方法別: payment と change（お釣りマイナス）を合算して正味額を算出
    const countedMethodsInTx = new Set<string>()
    for (const p of tx.payments) {
      if (p.status !== 'completed') continue
      if (p.paymentType !== 'payment' && p.paymentType !== 'change') continue
      const pKey = `${p.methodType}:${p.name}`
      const curPay = paymentMap.get(pKey) ?? {
        name: p.name,
        methodType: p.methodType,
        amount: 0,
        count: 0,
      }
      curPay.amount += p.amount
      if (p.paymentType === 'payment' && !countedMethodsInTx.has(pKey)) {
        curPay.count += 1
        countedMethodsInTx.add(pKey)
      }
      paymentMap.set(pKey, curPay)
    }
  }

  const itemTotalSales = Array.from(itemMap.values()).reduce((s, r) => s + r.sales, 0) || 1
  const paymentTotalAmount = Array.from(paymentMap.values()).reduce((s, r) => s + r.amount, 0) || 1

  const byItem: ItemAnalyticsRow[] = Array.from(itemMap.values())
    .map(r => ({
      itemId: r.itemId,
      name: r.name,
      deptId: r.deptId,
      deptName: r.deptId ? (deptNameMap.get(r.deptId) ?? '未設定') : '未設定',
      quantity: r.quantity,
      sales: r.sales,
      sharePercent: Math.round((r.sales / itemTotalSales) * 1000) / 10,
    }))
    .sort((a, b) => b.sales - a.sales)

  const byDept: DeptAnalyticsRow[] = Array.from(deptMap.values())
    .map(r => ({
      deptId: r.deptId,
      deptName: r.deptId === '__none__' ? '未設定' : (deptNameMap.get(r.deptId) ?? '未設定'),
      quantity: r.quantity,
      sales: r.sales,
      sharePercent: Math.round((r.sales / itemTotalSales) * 1000) / 10,
    }))
    .sort((a, b) => b.sales - a.sales)

  const byPayment: PaymentAnalyticsRow[] = Array.from(paymentMap.values())
    .map(r => ({
      name: r.name,
      methodType: r.methodType,
      amount: r.amount,
      count: r.count,
      sharePercent: Math.round((r.amount / paymentTotalAmount) * 1000) / 10,
    }))
    .sort((a, b) => b.amount - a.amount)

  return {
    summary: {
      totalSales,
      transactionCount,
      averageSpend,
      totalItemsSold,
      totalTax,
      cancelledCount: cancelledSales.length,
    },
    hourly: Array.from(hourlyMap.values()),
    byItem,
    byDept,
    byPayment,
  }
}
