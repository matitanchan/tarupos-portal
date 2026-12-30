import { createDrizzleReservationRepository } from '../../../../db/reservationRepository'
import { listReservationsForUser } from '../../../../services/reservationService'
import { assertValidUuid } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const query = getQuery(event)
    const eventId =
      typeof query.eventId === 'string' && query.eventId.trim()
        ? assertValidUuid(query.eventId.trim(), 'eventId')
        : undefined
    const repo = createDrizzleReservationRepository()
    const reservations = await listReservationsForUser(repo, authUser.userId, storeId, eventId)
    return { reservations }
  } catch (err) {
    throw toH3Error(err)
  }
})
