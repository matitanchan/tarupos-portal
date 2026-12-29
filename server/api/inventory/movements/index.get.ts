import { listInventoryMovementsForUser } from '../../../db/accountingRepository'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const movements = await listInventoryMovementsForUser(authUser.userId)
    return { movements }
  } catch (err) {
    throw toH3Error(err)
  }
})
