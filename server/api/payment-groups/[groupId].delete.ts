import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { softDeletePaymentGroupForUser } from '../../services/accountMasterService'
import { assertValidUuid } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const groupId = assertValidUuid(getRouterParam(event, 'groupId'), 'groupId')
    const repo = createDrizzleAccountMasterRepository()
    await softDeletePaymentGroupForUser(repo, authUser.userId, groupId)
    setResponseStatus(event, 204)
    return null
  } catch (err) {
    throw toH3Error(err)
  }
})
