import { createDrizzleAccountMasterRepository } from '../../../../db/masterRepositories'
import { createDrizzleTransactionRepository } from '../../../../db/transactionRepository'
import { ServiceError } from '../../../../services/errors'
import {
  computeSalesAnalytics,
  filterPersistedTransactions,
} from '../../../../services/transactionSyncService'
import { assertValidUuid } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const rawStoreId = getRouterParam(event, 'storeId')
    const storeId = rawStoreId === 'all' ? 'all' : assertValidUuid(rawStoreId, 'storeId')
    const query = getQuery(event)

    const txRepo = createDrizzleTransactionRepository()
    if (storeId !== 'all') {
      const owned = await txRepo.isStoreOwnedByUser(storeId, authUser.userId)
      if (!owned) {
        throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
      }
    }

    const masterRepo = createDrizzleAccountMasterRepository()
    const [allTx, depts, items] = await Promise.all([
      txRepo.listTransactionsByStore(authUser.userId, storeId),
      masterRepo.listActiveDepartmentsByUser(authUser.userId),
      masterRepo.listActiveItemsByUser(authUser.userId),
    ])

    const filtered = filterPersistedTransactions(allTx, {
      eventId: typeof query.eventId === 'string' ? query.eventId : undefined,
      dateFrom: typeof query.dateFrom === 'string' ? query.dateFrom : undefined,
      dateTo: typeof query.dateTo === 'string' ? query.dateTo : undefined,
      registerId: typeof query.registerId === 'string' ? query.registerId : undefined,
    })

    const deptNameMap = new Map(depts.map(d => [d.id, d.name]))
    const itemCashlessEligibleMap = new Map(items.map(i => [i.id, i.allowCashlessDiscount]))
    return computeSalesAnalytics(filtered, deptNameMap, itemCashlessEligibleMap)
  } catch (err) {
    throw toH3Error(err)
  }
})
