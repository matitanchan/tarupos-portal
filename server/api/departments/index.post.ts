import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { createDepartmentForUser } from '../../services/accountMasterService'
import { departmentCreateSchema } from '../../services/masterValidationSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(departmentCreateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const department = await createDepartmentForUser(repo, authUser.userId, validated)
    setResponseStatus(event, 201)
    return { department }
  } catch (err) {
    throw toH3Error(err)
  }
})
