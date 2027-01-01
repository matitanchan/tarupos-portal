import { and, eq, isNull } from 'drizzle-orm'
import {
  getInventorySummaryForUser,
  listExpensesForUser,
  listExternalSalesForUser,
} from '../../../../db/accountingRepository'
import { getDb } from '../../../../db/index'
import { events, posTerminals } from '../../../../db/schema'
import { createDrizzleTransactionRepository } from '../../../../db/transactionRepository'
import {
  buildAccountProfitSummary,
  buildStoreDashboardSummary,
} from '../../../../services/dashboardService'
import { ServiceError } from '../../../../services/errors'
import {
  assertValidUuid,
  parseOptionalDateRangeQuery,
} from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const rawStoreId = getRouterParam(event, 'storeId')
    const storeId = rawStoreId === 'all' ? 'all' : assertValidUuid(rawStoreId, 'storeId')
    const { dateFrom, dateTo } = parseOptionalDateRangeQuery(getQuery(event))

    const txRepo = createDrizzleTransactionRepository()
    if (storeId !== 'all') {
      const owned = await txRepo.isStoreOwnedByUser(storeId, authUser.userId)
      if (!owned) {
        throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
      }
    }

    const db = getDb()
    const eventsCondition =
      storeId === 'all'
        ? and(eq(events.userId, authUser.userId), isNull(events.deletedAt))
        : and(eq(events.userId, authUser.userId), eq(events.storeId, storeId), isNull(events.deletedAt))
    const [allTx, accountAllTx, storeEvents, userTerminals, extSales, allExpenses, invSummary] =
      await Promise.all([
        txRepo.listTransactionsByStore(authUser.userId, storeId),
        storeId === 'all'
          ? Promise.resolve(null)
          : txRepo.listTransactionsByStore(authUser.userId, 'all'),
        db.select({ id: events.id }).from(events).where(eventsCondition),
        db
          .select({ id: posTerminals.id })
          .from(posTerminals)
          .where(eq(posTerminals.userId, authUser.userId)),
        listExternalSalesForUser(authUser.userId),
        listExpensesForUser(authUser.userId),
        getInventorySummaryForUser(authUser.userId, { dateFrom, dateTo }),
      ])

    const inRange = (d: string) =>
      (!dateFrom || d >= dateFrom) && (!dateTo || d <= dateTo)

    const externalSalesTotal = extSales
      .filter(s => inRange(s.saleDate))
      .reduce((acc, s) => acc + s.totalAmount, 0)
    const otherExpensesTotal = allExpenses
      .filter(e => inRange(e.paymentDate))
      .reduce((acc, e) => acc + e.deductibleAmount, 0)
    const profitSummary = buildAccountProfitSummary({
      allTransactions: accountAllTx ?? allTx,
      externalSalesTotal,
      selfConsumptionIncome: invSummary.taxSummary.totalSelfConsumptionIncome,
      otherExpensesTotal,
      inventoryExpensesTotal: invSummary.taxSummary.totalInventoryExpenses,
      dateFrom,
      dateTo,
    })

    return buildStoreDashboardSummary({
      transactions: allTx,
      terminalsCount: userTerminals.length,
      eventsCount: storeEvents.length,
      profitSummary,
      dateFrom,
      dateTo,
    })
  } catch (err) {
    throw toH3Error(err)
  }
})
