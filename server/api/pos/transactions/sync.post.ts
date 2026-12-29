import { createDrizzleTransactionRepository } from '../../../db/transactionRepository'
import { posTransactionSyncSchema } from '../../../services/posTransactionSchema'
import { syncPosTransactions } from '../../../services/transactionSyncService'
import { parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read'],
    })
    const validated = parseWithValidation(posTransactionSyncSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleTransactionRepository()
    return await syncPosTransactions(repo, authUser.userId, validated)
  } catch (err) {
    throw toH3Error(err)
  }
})
