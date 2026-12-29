import { listExternalSalesForUser } from '../../db/accountingRepository'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const externalSales = await listExternalSalesForUser(authUser.userId)
    return { externalSales }
  } catch (err) {
    throw toH3Error(err)
  }
})
