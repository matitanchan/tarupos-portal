import {
  createDrizzleAccountMasterRepository,
  createDrizzleStoreMasterRepository,
} from '../../../../db/masterRepositories'
import { bundleDiscountUpdateSchema } from '../../../../services/masterValidationSchemas'
import { updateBundleDiscountForStore } from '../../../../services/storeMasterService'
import { assertValidUuid, parseWithValidation } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const ruleId = assertValidUuid(getRouterParam(event, 'ruleId'), 'ruleId')
    const validated = parseWithValidation(bundleDiscountUpdateSchema, (await readBody(event)) ?? {})
    const storeRepo = createDrizzleStoreMasterRepository()
    const accountRepo = createDrizzleAccountMasterRepository()
    const rule = await updateBundleDiscountForStore(
      storeRepo,
      accountRepo,
      authUser.userId,
      storeId,
      ruleId,
      validated,
    )
    return { bundleDiscountRule: rule }
  } catch (err) {
    throw toH3Error(err)
  }
})
