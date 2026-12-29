import { createInventoryMovementForUser } from '../../../db/accountingRepository'
import { inventoryMovementCreateSchema } from '../../../services/accountingSchemas'
import { parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(
      inventoryMovementCreateSchema,
      (await readBody(event)) ?? {},
    )
    const movement = await createInventoryMovementForUser(authUser.userId, validated)
    setResponseStatus(event, 201)
    return { movement }
  } catch (err) {
    throw toH3Error(err)
  }
})
