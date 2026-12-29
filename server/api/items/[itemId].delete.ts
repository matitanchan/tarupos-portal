import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { softDeleteItemForUser } from '../../services/accountMasterService'
import { assertValidUuid } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const itemId = assertValidUuid(getRouterParam(event, 'itemId'), 'itemId')
    const repo = createDrizzleAccountMasterRepository()
    await softDeleteItemForUser(repo, authUser.userId, itemId)
    setResponseStatus(event, 204)
    return null
  } catch (err) {
    throw toH3Error(err)
  }
})
