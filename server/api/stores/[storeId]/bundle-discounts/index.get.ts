import { createDrizzleStoreMasterRepository } from '../../../../db/masterRepositories'
import { ServiceError } from '../../../../services/errors'
import { assertValidUuid } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const repo = createDrizzleStoreMasterRepository()
    if (!(await repo.hasOwnedActiveStore(authUser.userId, storeId))) {
      throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
    }
    const bundleDiscountRules = await repo.listActiveBundleRulesByStore(authUser.userId, storeId)
    return { bundleDiscountRules }
  } catch (err) {
    throw toH3Error(err)
  }
})
