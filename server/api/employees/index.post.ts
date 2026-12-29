import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { createEmployeeForUser, toAdminEmployeeDto } from '../../services/accountMasterService'
import { employeeCreateSchema } from '../../services/masterValidationSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(employeeCreateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const created = await createEmployeeForUser(repo, authUser.userId, validated)
    setResponseStatus(event, 201)
    return { employee: toAdminEmployeeDto(created) }
  } catch (err) {
    throw toH3Error(err)
  }
})
