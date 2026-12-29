import { createDrizzleStoreMasterRepository } from '../../../../db/masterRepositories'
import { menuKeyUpdateSchema } from '../../../../services/masterValidationSchemas'
import { updateMenuKeyForStore } from '../../../../services/storeMasterService'
import { assertValidUuid, parseWithValidation } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const menuKeyId = assertValidUuid(getRouterParam(event, 'menuKeyId'), 'menuKeyId')
    const validated = parseWithValidation(menuKeyUpdateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleStoreMasterRepository()
    const menuKey = await updateMenuKeyForStore(repo, authUser.userId, storeId, menuKeyId, validated)
    return { menuKey }
  } catch (err) {
    throw toH3Error(err)
  }
})
