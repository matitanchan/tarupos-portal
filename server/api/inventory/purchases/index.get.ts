import { listInventoryPurchasesForUser } from '../../../db/accountingRepository'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const purchases = await listInventoryPurchasesForUser(authUser.userId)
    return { purchases }
  } catch (err) {
    throw toH3Error(err)
  }
})
