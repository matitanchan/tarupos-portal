import { getInventorySummaryForUser } from '../../db/accountingRepository'
import { parseOptionalDateRangeQuery } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const dateRange = parseOptionalDateRangeQuery(getQuery(event))
    const summary = await getInventorySummaryForUser(authUser.userId, dateRange)
    return summary
  } catch (err) {
    throw toH3Error(err)
  }
})
