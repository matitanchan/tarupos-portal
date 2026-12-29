import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { updateDepartmentForUser } from '../../services/accountMasterService'
import { departmentUpdateSchema } from '../../services/masterValidationSchemas'
import { assertValidUuid, parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const deptId = assertValidUuid(getRouterParam(event, 'deptId'), 'deptId')
    const validated = parseWithValidation(departmentUpdateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const department = await updateDepartmentForUser(repo, authUser.userId, deptId, validated)
    return { department }
  } catch (err) {
    throw toH3Error(err)
  }
})
