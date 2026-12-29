import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const repo = createDrizzleAccountMasterRepository()
    const departments = await repo.listActiveDepartmentsByUser(authUser.userId)
    return { departments }
  } catch (err) {
    throw toH3Error(err)
  }
})
