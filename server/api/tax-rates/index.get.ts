import { listActiveTaxRatesForUser } from '../../db/taxAndCommonRepository'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const taxRates = await listActiveTaxRatesForUser(authUser.userId)
    return { taxRates }
  } catch (err) {
    throw toH3Error(err)
  }
})
