import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { createItemForUser } from '../../services/accountMasterService'
import { itemCreateSchema } from '../../services/masterValidationSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(itemCreateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const item = await createItemForUser(repo, authUser.userId, validated)
    setResponseStatus(event, 201)
    return { item }
  } catch (err) {
    throw toH3Error(err)
  }
})
