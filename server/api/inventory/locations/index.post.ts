import { createInventoryLocationForUser } from '../../../db/accountingRepository'
import { inventoryLocationCreateSchema } from '../../../services/accountingSchemas'
import { parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(
      inventoryLocationCreateSchema,
      (await readBody(event)) ?? {},
    )
    const location = await createInventoryLocationForUser(authUser.userId, validated)
    setResponseStatus(event, 201)
    return { location }
  } catch (err) {
    throw toH3Error(err)
  }
})
