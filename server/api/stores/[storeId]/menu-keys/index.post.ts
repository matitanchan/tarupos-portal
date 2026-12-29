import { createDrizzleStoreMasterRepository } from '../../../../db/masterRepositories'
import { menuKeyCreateSchema } from '../../../../services/masterValidationSchemas'
import { createMenuKeyForStore } from '../../../../services/storeMasterService'
import { assertValidUuid, parseWithValidation } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const validated = parseWithValidation(menuKeyCreateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleStoreMasterRepository()
    const menuKey = await createMenuKeyForStore(repo, authUser.userId, storeId, validated)
    setResponseStatus(event, 201)
    return { menuKey }
  } catch (err) {
    throw toH3Error(err)
  }
})
