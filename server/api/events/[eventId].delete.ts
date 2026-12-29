import { createDrizzleStoreEventRepository } from '../../db'
import { softDeleteEventForUser } from '../../services/storeEventService'
import { assertValidUuid } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const eventId = assertValidUuid(getRouterParam(event, 'eventId'), 'eventId')
    const repo = createDrizzleStoreEventRepository()
    await softDeleteEventForUser(repo, authUser.userId, eventId)
    setResponseStatus(event, 204)
    return null
  } catch (err) {
    throw toH3Error(err)
  }
})
