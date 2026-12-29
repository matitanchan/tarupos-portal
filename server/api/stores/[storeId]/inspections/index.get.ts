import { createDrizzleTransactionRepository } from '../../../../db/transactionRepository'
import { ServiceError } from '../../../../services/errors'
import {
  extractInspectionRecords,
  summarizeInspections,
} from '../../../../services/inspectionService'
import { filterPersistedTransactions } from '../../../../services/transactionSyncService'
import { assertValidUuid } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const rawStoreId = getRouterParam(event, 'storeId')
    const storeId = rawStoreId === 'all' ? 'all' : assertValidUuid(rawStoreId, 'storeId')
    const query = getQuery(event)

    const repo = createDrizzleTransactionRepository()
    if (storeId !== 'all') {
      const owned = await repo.isStoreOwnedByUser(storeId, authUser.userId)
      if (!owned) {
        throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
      }
    }

    const all = await repo.listTransactionsByStore(authUser.userId, storeId)
    const filtered = filterPersistedTransactions(all, {
      eventId: typeof query.eventId === 'string' ? query.eventId : undefined,
      employeeId: typeof query.employeeId === 'string' ? query.employeeId : undefined,
      registerId: typeof query.registerId === 'string' ? query.registerId : undefined,
      dateFrom: typeof query.dateFrom === 'string' ? query.dateFrom : undefined,
      dateTo: typeof query.dateTo === 'string' ? query.dateTo : undefined,
    })

    const displayType = typeof query.type === 'string' ? query.type : undefined
    const records = extractInspectionRecords(filtered, displayType)
    const summary = summarizeInspections(records)

    return { summary, records }
  } catch (err) {
    throw toH3Error(err)
  }
})
