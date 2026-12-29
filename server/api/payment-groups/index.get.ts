import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const repo = createDrizzleAccountMasterRepository()
    const paymentGroups = await repo.listActivePaymentGroupsByUser(authUser.userId)
    return { paymentGroups }
  } catch (err) {
    throw toH3Error(err)
  }
})
