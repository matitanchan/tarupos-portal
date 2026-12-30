import { createDrizzleReservationRepository } from '../../../../db/reservationRepository'
import { reservationCreateSchema } from '../../../../services/masterValidationSchemas'
import { createReservationForUser } from '../../../../services/reservationService'
import { assertValidUuid, parseWithValidation } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const validated = parseWithValidation(reservationCreateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleReservationRepository()
    const reservation = await createReservationForUser(repo, authUser.userId, storeId, validated)
    setResponseStatus(event, 201)
    return { reservation }
  } catch (err) {
    throw toH3Error(err)
  }
})
