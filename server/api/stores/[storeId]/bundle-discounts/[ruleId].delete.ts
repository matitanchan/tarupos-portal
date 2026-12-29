import { createDrizzleStoreMasterRepository } from '../../../../db/masterRepositories'
import { softDeleteBundleDiscountForStore } from '../../../../services/storeMasterService'
import { assertValidUuid } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const ruleId = assertValidUuid(getRouterParam(event, 'ruleId'), 'ruleId')
    const storeRepo = createDrizzleStoreMasterRepository()
    await softDeleteBundleDiscountForStore(storeRepo, authUser.userId, storeId, ruleId)
    setResponseStatus(event, 204)
    return null
  } catch (err) {
    throw toH3Error(err)
  }
})
