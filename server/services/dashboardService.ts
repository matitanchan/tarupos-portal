import type { PersistedTransactionRecord } from './transactionSyncService'

export interface AccountProfitSummary {
  posSalesTotal: number
  externalSalesTotal: number
  selfConsumptionIncome: number
  totalRevenue: number
  otherExpensesTotal: number
  inventoryExpensesTotal: number
  totalExpenses: number
  estimatedProfit: number
}

export interface StoreDashboardSummary {
  today: {
    date: string
    sales: number
    transactionCount: number
    itemsSold: number
  }
  total: {
    sales: number
    transactionCount: number
    cancelledCount: number
  }
  counts: {
    terminals: number
    events: number
  }
  profitSummary?: AccountProfitSummary
  recentTransactions: Array<{
    transactionId: string
    type: string
    status: string
    createdAt: string
    registerId: string
    employeeId: string
    totalAmount: number
    itemCount: number
  }>
}

function toJstDateString(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return ''
  const jst = new Date(ms + 9 * 60 * 60 * 1000)
  return jst.toISOString().slice(0, 10)
}

export function getTodayJstDateString(nowMs = Date.now()): string {
  const jst = new Date(nowMs + 9 * 60 * 60 * 1000)
  return jst.toISOString().slice(0, 10)
}

export function buildAccountProfitSummary(params: {
  allTransactions: PersistedTransactionRecord[]
  externalSalesTotal: number
  selfConsumptionIncome: number
  otherExpensesTotal: number
  inventoryExpensesTotal: number
}): AccountProfitSummary {
  let posSalesTotal = 0
  for (const tx of params.allTransactions) {
    if (tx.type === 'sales' && tx.status === 'completed') {
      posSalesTotal += tx.totalAmount
    }
  }
  const totalRevenue =
    posSalesTotal + params.externalSalesTotal + params.selfConsumptionIncome
  const totalExpenses =
    params.otherExpensesTotal + params.inventoryExpensesTotal
  return {
    posSalesTotal,
    externalSalesTotal: params.externalSalesTotal,
    selfConsumptionIncome: params.selfConsumptionIncome,
    totalRevenue,
    otherExpensesTotal: params.otherExpensesTotal,
    inventoryExpensesTotal: params.inventoryExpensesTotal,
    totalExpenses,
    estimatedProfit: totalRevenue - totalExpenses,
  }
}

export function buildStoreDashboardSummary(params: {
  transactions: PersistedTransactionRecord[]
  terminalsCount: number
  eventsCount: number
  todayJstDate?: string
  profitSummary?: AccountProfitSummary
}): StoreDashboardSummary {
  const todayStr = params.todayJstDate ?? getTodayJstDateString()

  let todaySales = 0
  let todayTxCount = 0
  let todayItemsSold = 0

  let totalSales = 0
  let totalTxCount = 0
  let cancelledCount = 0

  for (const tx of params.transactions) {
    if (tx.type !== 'sales') continue
    if (tx.status === 'cancelled') {
      cancelledCount += 1
      continue
    }
    if (tx.status !== 'completed') continue

    totalSales += tx.totalAmount
    totalTxCount += 1

    if (toJstDateString(tx.createdAt) === todayStr) {
      todaySales += tx.totalAmount
      todayTxCount += 1
      todayItemsSold += tx.items.reduce((sum, i) => sum + i.quantity, 0)
    }
  }

  const recentTransactions = [...params.transactions]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)
    .map(tx => ({
      transactionId: tx.transactionId,
      type: tx.type,
      status: tx.status,
      createdAt: tx.createdAt,
      registerId: tx.registerId,
      employeeId: tx.employeeId,
      totalAmount: tx.totalAmount,
      itemCount: tx.items.length,
    }))

  return {
    today: {
      date: todayStr,
      sales: todaySales,
      transactionCount: todayTxCount,
      itemsSold: todayItemsSold,
    },
    total: {
      sales: totalSales,
      transactionCount: totalTxCount,
      cancelledCount,
    },
    counts: {
      terminals: params.terminalsCount,
      events: params.eventsCount,
    },
    ...(params.profitSummary ? { profitSummary: params.profitSummary } : {}),
    recentTransactions,
  }
}
