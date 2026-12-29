import { createDrizzleStoreEventRepository } from '../../db'
import { updateEventForUser } from '../../services/storeEventService'
import {
  assertValidUuid,
  eventUpdateSchema,
  parseWithValidation,
} from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const eventId = assertValidUuid(getRouterParam(event, 'eventId'), 'eventId')
    const rawBody = await readBody<Record<string, unknown>>(event)
    const validated = parseWithValidation(eventUpdateSchema, rawBody ?? {})
    const expectedVersion =
      typeof rawBody?.expectedVersion === 'number' ? rawBody.expectedVersion : undefined
    const repo = createDrizzleStoreEventRepository()
    const updated = await updateEventForUser(repo, authUser.userId, eventId, {
      ...validated,
      status: validated.status === 'closed' ? 'ended' : validated.status,
      expectedVersion,
    })
    return { event: updated }
  } catch (err) {
    throw toH3Error(err)
  }
})
