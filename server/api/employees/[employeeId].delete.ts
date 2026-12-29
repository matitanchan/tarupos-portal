import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { softDeleteEmployeeForUser } from '../../services/accountMasterService'
import { assertValidUuid } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const employeeId = assertValidUuid(getRouterParam(event, 'employeeId'), 'employeeId')
    const repo = createDrizzleAccountMasterRepository()
    await softDeleteEmployeeForUser(repo, authUser.userId, employeeId)
    setResponseStatus(event, 204)
    return null
  } catch (err) {
    throw toH3Error(err)
  }
})
