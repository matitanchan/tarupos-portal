import { ensureAndListExpenseCategoriesForUser } from '../../db/accountingRepository'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const categories = await ensureAndListExpenseCategoriesForUser(authUser.userId)
    return { categories }
  } catch (err) {
    throw toH3Error(err)
  }
})
