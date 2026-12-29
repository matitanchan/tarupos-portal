import { createDrizzleStoreMasterRepository } from '../../../../db/masterRepositories'
import { softDeleteMenuKeyForStore } from '../../../../services/storeMasterService'
import { assertValidUuid } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const menuKeyId = assertValidUuid(getRouterParam(event, 'menuKeyId'), 'menuKeyId')
    const repo = createDrizzleStoreMasterRepository()
    await softDeleteMenuKeyForStore(repo, authUser.userId, storeId, menuKeyId)
    setResponseStatus(event, 204)
    return null
  } catch (err) {
    throw toH3Error(err)
  }
})
