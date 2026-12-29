import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { listAdminEmployeesForUser } from '../../services/accountMasterService'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const repo = createDrizzleAccountMasterRepository()
    const employees = await listAdminEmployeesForUser(repo, authUser.userId)
    return { employees }
  } catch (err) {
    throw toH3Error(err)
  }
})
