import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { softDeletePaymentMethodForUser } from '../../services/accountMasterService'
import { assertValidUuid } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const methodId = assertValidUuid(getRouterParam(event, 'methodId'), 'methodId')
    const repo = createDrizzleAccountMasterRepository()
    await softDeletePaymentMethodForUser(repo, authUser.userId, methodId)
    setResponseStatus(event, 204)
    return null
  } catch (err) {
    throw toH3Error(err)
  }
})
