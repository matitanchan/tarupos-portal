import { createDrizzleStoreEventRepository } from '../../../db'
import { createEventForUser } from '../../../services/storeEventService'
import {
  assertValidUuid,
  eventCreateSchema,
  parseWithValidation,
} from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const rawBody = await readBody(event)
    const validated = parseWithValidation(eventCreateSchema, rawBody ?? {})
    const repo = createDrizzleStoreEventRepository()
    const created = await createEventForUser(repo, authUser.userId, storeId, {
      eventName: validated.eventName,
      eventShopName: validated.eventShopName,
      eventLocation: validated.eventLocation,
      eventDate: validated.eventDate,
      status: validated.status === 'closed' ? 'ended' : validated.status,
    })
    setResponseStatus(event, 201)
    return { event: created }
  } catch (err) {
    throw toH3Error(err)
  }
})
