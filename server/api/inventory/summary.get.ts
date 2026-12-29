import { getInventorySummaryForUser } from '../../db/accountingRepository'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const summary = await getInventorySummaryForUser(authUser.userId)
    return summary
  } catch (err) {
    throw toH3Error(err)
  }
})
