import { createDrizzleStoreEventRepository } from '../../../db'
import { assertValidUuid } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requiredScopes: ['pos:events:read'] })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const repo = createDrizzleStoreEventRepository()
    const events = await repo.listActiveEventsByStore(authUser.userId, storeId)
    return { events }
  } catch (err) {
    throw toH3Error(err)
  }
})
