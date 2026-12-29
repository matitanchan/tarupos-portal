import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { softDeleteDepartmentForUser } from '../../services/accountMasterService'
import { assertValidUuid } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const deptId = assertValidUuid(getRouterParam(event, 'deptId'), 'deptId')
    const repo = createDrizzleAccountMasterRepository()
    await softDeleteDepartmentForUser(repo, authUser.userId, deptId)
    setResponseStatus(event, 204)
    return null
  } catch (err) {
    throw toH3Error(err)
  }
})
