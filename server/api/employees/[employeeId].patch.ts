import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { toAdminEmployeeDto, updateEmployeeForUser } from '../../services/accountMasterService'
import { employeeUpdateSchema } from '../../services/masterValidationSchemas'
import { assertValidUuid, parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const employeeId = assertValidUuid(getRouterParam(event, 'employeeId'), 'employeeId')
    const validated = parseWithValidation(employeeUpdateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const updated = await updateEmployeeForUser(repo, authUser.userId, employeeId, validated)
    return { employee: toAdminEmployeeDto(updated) }
  } catch (err) {
    throw toH3Error(err)
  }
})
