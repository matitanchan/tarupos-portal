import { createDrizzleStoreMasterRepository } from '../../../db/masterRepositories'
import { getCashlessDiscountForStore } from '../../../services/storeMasterService'
import { assertValidUuid } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const storeRepo = createDrizzleStoreMasterRepository()
    const setting = await getCashlessDiscountForStore(storeRepo, authUser.userId, storeId)
    return { cashlessDiscountSetting: setting }
  } catch (err) {
    throw toH3Error(err)
  }
})
