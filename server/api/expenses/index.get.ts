import { listExpensesForUser } from '../../db/accountingRepository'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const expenses = await listExpensesForUser(authUser.userId)
    return { expenses }
  } catch (err) {
    throw toH3Error(err)
  }
})
