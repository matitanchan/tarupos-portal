import { createDrizzleReservationRepository } from '../../../../db/reservationRepository'
import { reservationUpdateSchema } from '../../../../services/masterValidationSchemas'
import { updateReservationForUser } from '../../../../services/reservationService'
import { assertValidUuid, parseWithValidation } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const reservationId = assertValidUuid(getRouterParam(event, 'reservationId'), 'reservationId')
    const validated = parseWithValidation(reservationUpdateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleReservationRepository()
    const reservation = await updateReservationForUser(
      repo,
      authUser.userId,
      storeId,
      reservationId,
      validated,
    )
    return { reservation }
  } catch (err) {
    throw toH3Error(err)
  }
})
