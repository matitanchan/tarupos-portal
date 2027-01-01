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

export interface ManualDiscountRow {
  transactionId: string
  itemRowId: string
  itemName: string
  discountType: string | null
  discountValue: number | null
  discountAmount: number
  createdAt: string
}

export interface GroupedDiscountRow {
  name: string
  count: number
  totalAmount: number
}

export interface DiscountAnalyticsSection {
  manual: ManualDiscountRow[]
  bundle: GroupedDiscountRow[]
  cashless: GroupedDiscountRow[]
}

export interface SalesAnalyticsResponse {
  summary: SalesAnalyticsSummary
  hourly: HourlyAnalyticsRow[]
  byItem: ItemAnalyticsRow[]
  byDept: DeptAnalyticsRow[]
  byItemDiscounted: ItemAnalyticsRow[]
  byDeptDiscounted: DeptAnalyticsRow[]
  byPayment: PaymentAnalyticsRow[]
  discounts: DiscountAnalyticsSection
}

export function allocateDiscountProportionally(
  bases: number[],
  totalDiscount: number,
): number[] {
  const allocations = bases.map(() => 0)
  if (bases.length === 0 || totalDiscount <= 0) {
    return allocations
  }

  const sanitizedBases = bases.map(b => (Number.isFinite(b) && b > 0 ? b : 0))
  const sum = sanitizedBases.reduce((s, b) => s + b, 0)
  if (sum <= 0) {
    return allocations
  }

  const target = Math.min(Math.floor(totalDiscount), sum)
  if (target <= 0) {
    return allocations
  }

  let allocatedSum = 0
  for (let i = 0; i < sanitizedBases.length; i++) {
    const alloc = Math.floor((target * sanitizedBases[i]!) / sum)
    allocations[i] = alloc
    allocatedSum += alloc
  }

  let remainder = target - allocatedSum
  if (remainder > 0) {
    const order = sanitizedBases
      .map((base, idx) => ({ idx, remaining: base - allocations[idx]! }))
      .sort((a, b) => b.remaining - a.remaining || a.idx - b.idx)

    for (const entry of order) {
      if (remainder <= 0) break
      if (sanitizedBases[entry.idx]! - allocations[entry.idx]! > 0) {
        allocations[entry.idx]! += 1
        remainder -= 1
      }
    }
  }

  return allocations
}

export function computeItemManualDiscountAmount(
  item: PersistedTransactionItemRecord,
): number {
  const discountType = item.discountType?.trim() ?? ''
  const discountValue = item.discountAmount
  if (!discountType || discountValue == null || !Number.isFinite(discountValue) || discountValue === 0) {
    return 0
  }
  if (item.quantity <= 0) {
    return 0
  }

  const unitBeforeTax = item.price
  const unitTaxIncludedBefore =
    item.isTaxIncluded || item.taxRate <= 0
      ? unitBeforeTax
      : unitBeforeTax + Math.floor(unitBeforeTax * (item.taxRate / 100))
  const totalBeforeDiscount = unitTaxIncludedBefore * item.quantity
  return Math.max(0, totalBeforeDiscount - item.itemTotalPrice)
}

export interface BundleRuleTarget {
  itemIds: Set<string>
  deptIds: Set<string>
}

function computeDiscountedItemTotals(
  tx: PersistedTransactionRecord,
  itemCashlessEligibleMap: Map<string, boolean>,
  bundleRuleTargetsMap: Map<string, BundleRuleTarget>,
): number[] {
  // 1. 個品値引き（手動値引き）は itemTotalPrice に反映済みのため、そのまま初期値として開始
  const remaining = tx.items.map(i => Math.max(0, i.itemTotalPrice))
  const discounts = tx.discounts ?? []
  if (remaining.length === 0 || discounts.length === 0) {
    return remaining
  }

  // 2. セット割（バンドル割引）: 該当ルールの対象商品・対象部門のみから金額比で按分して引く
  const bundleDiscounts = discounts.filter(d => d.discountType === 'bundle' && d.amount > 0)
  for (const d of bundleDiscounts) {
    const ruleTarget =
      bundleRuleTargetsMap.get(`${tx.storeId}:${d.name}`) ??
      bundleRuleTargetsMap.get(d.name)

    let targetIndices: number[] = []
    if (ruleTarget) {
      targetIndices = remaining
        .map((amt, idx) => {
          const item = tx.items[idx]!
          const matched =
            ruleTarget.itemIds.has(item.itemId) ||
            (item.dept != null && ruleTarget.deptIds.has(item.dept))
          return { idx, amt, matched }
        })
        .filter(e => e.amt > 0 && e.matched)
        .map(e => e.idx)
    }

    if (targetIndices.length === 0) {
      targetIndices = remaining
        .map((amt, idx) => ({ idx, amt }))
        .filter(e => e.amt > 0)
        .map(e => e.idx)
    }

    if (targetIndices.length > 0) {
      const targetBases = targetIndices.map(idx => remaining[idx]!)
      const bundleAllocs = allocateDiscountProportionally(targetBases, d.amount)
      for (let i = 0; i < targetIndices.length; i++) {
        const idx = targetIndices[i]!
        remaining[idx] = Math.max(0, remaining[idx]! - bundleAllocs[i]!)
      }
    }
  }

  // 3. キャッシュレス値引き: 上記適用後の残額を使って、会計内のキャッシュレス対象商品から按分する
  const cashlessTotal = discounts
    .filter(d => d.discountType === 'cashless' && d.amount > 0)
    .reduce((s, d) => s + d.amount, 0)
  if (cashlessTotal > 0) {
    let eligibleIndices = remaining
      .map((amt, idx) => ({
        idx,
        amt,
        eligible: itemCashlessEligibleMap.get(tx.items[idx]!.itemId) ?? true,
      }))
      .filter(e => e.amt > 0 && e.eligible)
      .map(e => e.idx)

    if (eligibleIndices.length === 0) {
      eligibleIndices = remaining
        .map((amt, idx) => ({ idx, amt }))
        .filter(e => e.amt > 0)
        .map(e => e.idx)
    }

    if (eligibleIndices.length > 0) {
      const eligibleBases = eligibleIndices.map(idx => remaining[idx]!)
      const cashlessAllocs = allocateDiscountProportionally(eligibleBases, cashlessTotal)
      for (let i = 0; i < eligibleIndices.length; i++) {
        const idx = eligibleIndices[i]!
        remaining[idx] = Math.max(0, remaining[idx]! - cashlessAllocs[i]!)
      }
    }
  }

  return remaining
}

export function computeSalesAnalytics(
  records: PersistedTransactionRecord[],
  deptNameMap: Map<string, string>,
  itemCashlessEligibleMap: Map<string, boolean> = new Map(),
  bundleRuleTargetsMap: Map<string, BundleRuleTarget> = new Map(),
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
  const itemDiscountedMap = new Map<string, { itemId: string; name: string; deptId: string | null; quantity: number; sales: number }>()
  const deptDiscountedMap = new Map<string, { deptId: string; quantity: number; sales: number }>()
  const paymentMap = new Map<string, { name: string; methodType: string; amount: number; count: number }>()

  const manualDiscounts: ManualDiscountRow[] = []
  const bundleDiscountMap = new Map<string, GroupedDiscountRow>()
  const cashlessDiscountMap = new Map<string, GroupedDiscountRow>()

  let totalItemsSold = 0

  for (const tx of validSales) {
    const hRow = hourlyMap.get(toJstHour(tx.createdAt))!
    hRow.sales += tx.totalAmount
    hRow.transactionCount += 1

    const discountedTotals = computeDiscountedItemTotals(
      tx,
      itemCashlessEligibleMap,
      bundleRuleTargetsMap,
    )

    for (let i = 0; i < tx.items.length; i++) {
      const item = tx.items[i]!
      const discountedTotal = discountedTotals[i] ?? Math.max(0, item.itemTotalPrice)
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

      const curItemDisc = itemDiscountedMap.get(itemKey) ?? {
        itemId: item.itemId,
        name: item.name,
        deptId: item.dept,
        quantity: 0,
        sales: 0,
      }
      curItemDisc.quantity += item.quantity
      curItemDisc.sales += discountedTotal
      itemDiscountedMap.set(itemKey, curItemDisc)

      const deptKey = item.dept ?? '__none__'
      const curDept = deptMap.get(deptKey) ?? { deptId: deptKey, quantity: 0, sales: 0 }
      curDept.quantity += item.quantity
      curDept.sales += item.itemTotalPrice
      deptMap.set(deptKey, curDept)

      const curDeptDisc = deptDiscountedMap.get(deptKey) ?? { deptId: deptKey, quantity: 0, sales: 0 }
      curDeptDisc.quantity += item.quantity
      curDeptDisc.sales += discountedTotal
      deptDiscountedMap.set(deptKey, curDeptDisc)

      const manualDiscountAmount = computeItemManualDiscountAmount(item)
      if (manualDiscountAmount > 0) {
        manualDiscounts.push({
          transactionId: tx.transactionId,
          itemRowId: item.id,
          itemName: item.name,
          discountType: item.discountType,
          discountValue: item.discountAmount,
          discountAmount: manualDiscountAmount,
          createdAt: tx.createdAt,
        })
      }
    }

    for (const d of tx.discounts ?? []) {
      if (d.amount <= 0) continue
      if (d.discountType === 'bundle') {
        const cur = bundleDiscountMap.get(d.name) ?? { name: d.name, count: 0, totalAmount: 0 }
        cur.count += 1
        cur.totalAmount += d.amount
        bundleDiscountMap.set(d.name, cur)
      } else if (d.discountType === 'cashless') {
        const cur = cashlessDiscountMap.get(d.name) ?? { name: d.name, count: 0, totalAmount: 0 }
        cur.count += 1
        cur.totalAmount += d.amount
        cashlessDiscountMap.set(d.name, cur)
      }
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
  const itemDiscountedTotalSales =
    Array.from(itemDiscountedMap.values()).reduce((s, r) => s + r.sales, 0) || 1
  const paymentTotalAmount = Array.from(paymentMap.values()).reduce((s, r) => s + r.amount, 0) || 1

  const mapItemRows = (
    map: Map<string, { itemId: string; name: string; deptId: string | null; quantity: number; sales: number }>,
    total: number,
  ): ItemAnalyticsRow[] =>
    Array.from(map.values())
      .map(r => ({
        itemId: r.itemId,
        name: r.name,
        deptId: r.deptId,
        deptName: r.deptId ? (deptNameMap.get(r.deptId) ?? '未設定') : '未設定',
        quantity: r.quantity,
        sales: r.sales,
        sharePercent: Math.round((r.sales / total) * 1000) / 10,
      }))
      .sort((a, b) => b.sales - a.sales)

  const mapDeptRows = (
    map: Map<string, { deptId: string; quantity: number; sales: number }>,
    total: number,
  ): DeptAnalyticsRow[] =>
    Array.from(map.values())
      .map(r => ({
        deptId: r.deptId,
        deptName: r.deptId === '__none__' ? '未設定' : (deptNameMap.get(r.deptId) ?? '未設定'),
        quantity: r.quantity,
        sales: r.sales,
        sharePercent: Math.round((r.sales / total) * 1000) / 10,
      }))
      .sort((a, b) => b.sales - a.sales)

  const byItem = mapItemRows(itemMap, itemTotalSales)
  const byDept = mapDeptRows(deptMap, itemTotalSales)
  const byItemDiscounted = mapItemRows(itemDiscountedMap, itemDiscountedTotalSales)
  const byDeptDiscounted = mapDeptRows(deptDiscountedMap, itemDiscountedTotalSales)

  const byPayment: PaymentAnalyticsRow[] = Array.from(paymentMap.values())
    .map(r => ({
      name: r.name,
      methodType: r.methodType,
      amount: r.amount,
      count: r.count,
      sharePercent: Math.round((r.amount / paymentTotalAmount) * 1000) / 10,
    }))
    .sort((a, b) => b.amount - a.amount)

  manualDiscounts.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const bundleDiscounts = Array.from(bundleDiscountMap.values()).sort(
    (a, b) => b.totalAmount - a.totalAmount,
  )
  const cashlessDiscounts = Array.from(cashlessDiscountMap.values()).sort(
    (a, b) => b.totalAmount - a.totalAmount,
  )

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
    byItemDiscounted,
    byDeptDiscounted,
    byPayment,
    discounts: {
      manual: manualDiscounts,
      bundle: bundleDiscounts,
      cashless: cashlessDiscounts,
    },
  }
}
