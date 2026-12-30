import { createDrizzleReservationRepository } from '../../../db/reservationRepository'
import { reservationFulfillPushSchema } from '../../../services/masterValidationSchemas'
import { fulfillReservationsForUser } from '../../../services/reservationService'
import { parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read'],
    })
    const validated = parseWithValidation(
      reservationFulfillPushSchema,
      (await readBody(event)) ?? {},
    )
    const repo = createDrizzleReservationRepository()
    const result = await fulfillReservationsForUser(
      repo,
      authUser.userId,
      validated.storeId,
      validated.fulfillments,
    )
    return result
  } catch (err) {
    throw toH3Error(err)
  }
})
