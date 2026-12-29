import { createDrizzleCustomerDisplayRepository } from '../../../../db/customerDisplayRepository'
import { getCustomerDisplayForUser } from '../../../../services/customerDisplayService'
import { assertValidUuid } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const repo = createDrizzleCustomerDisplayRepository()
    const customerDisplay = await getCustomerDisplayForUser(repo, authUser.userId, storeId)
    return { customerDisplay }
  } catch (err) {
    throw toH3Error(err)
  }
})
