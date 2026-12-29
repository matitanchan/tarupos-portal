import {
  createDrizzleAccountMasterRepository,
  createDrizzleStoreMasterRepository,
} from '../../../../db/masterRepositories'
import { bundleDiscountCreateSchema } from '../../../../services/masterValidationSchemas'
import { createBundleDiscountForStore } from '../../../../services/storeMasterService'
import { assertValidUuid, parseWithValidation } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const validated = parseWithValidation(bundleDiscountCreateSchema, (await readBody(event)) ?? {})
    const storeRepo = createDrizzleStoreMasterRepository()
    const accountRepo = createDrizzleAccountMasterRepository()
    const rule = await createBundleDiscountForStore(
      storeRepo,
      accountRepo,
      authUser.userId,
      storeId,
      validated,
    )
    setResponseStatus(event, 201)
    return { bundleDiscountRule: rule }
  } catch (err) {
    throw toH3Error(err)
  }
})
