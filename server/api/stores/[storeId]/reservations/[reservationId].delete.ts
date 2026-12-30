import { createDrizzleReservationRepository } from '../../../../db/reservationRepository'
import { deleteReservationForUser } from '../../../../services/reservationService'
import { assertValidUuid } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const reservationId = assertValidUuid(getRouterParam(event, 'reservationId'), 'reservationId')
    const repo = createDrizzleReservationRepository()
    await deleteReservationForUser(repo, authUser.userId, storeId, reservationId)
    return { ok: true }
  } catch (err) {
    throw toH3Error(err)
  }
})
