import { createDrizzleStoreMasterRepository } from '../../../db/masterRepositories'
import { cashlessDiscountPutSchema } from '../../../services/masterValidationSchemas'
import { upsertCashlessDiscountForStore } from '../../../services/storeMasterService'
import { assertValidUuid, parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const validated = parseWithValidation(cashlessDiscountPutSchema, (await readBody(event)) ?? {})
    const storeRepo = createDrizzleStoreMasterRepository()
    const setting = await upsertCashlessDiscountForStore(
      storeRepo,
      authUser.userId,
      storeId,
      validated,
    )
    return { cashlessDiscountSetting: setting }
  } catch (err) {
    throw toH3Error(err)
  }
})
