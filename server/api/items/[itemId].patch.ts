import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { updateItemForUser } from '../../services/accountMasterService'
import { itemUpdateSchema } from '../../services/masterValidationSchemas'
import { assertValidUuid, parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const itemId = assertValidUuid(getRouterParam(event, 'itemId'), 'itemId')
    const validated = parseWithValidation(itemUpdateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const item = await updateItemForUser(repo, authUser.userId, itemId, validated)
    return { item }
  } catch (err) {
    throw toH3Error(err)
  }
})
