import { createDrizzleStoreEventRepository } from '../../db'
import { softDeleteStoreForUser } from '../../services/storeEventService'
import { assertValidUuid } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const repo = createDrizzleStoreEventRepository()
    await softDeleteStoreForUser(repo, authUser.userId, storeId)
    setResponseStatus(event, 204)
    return null
  } catch (err) {
    throw toH3Error(err)
  }
})
