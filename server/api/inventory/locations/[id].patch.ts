import { updateInventoryLocationForUser } from '../../../db/accountingRepository'
import { inventoryLocationUpdateSchema } from '../../../services/accountingSchemas'
import { assertValidUuid, parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const id = assertValidUuid(getRouterParam(event, 'id'), 'id')
    const validated = parseWithValidation(
      inventoryLocationUpdateSchema,
      (await readBody(event)) ?? {},
    )
    const location = await updateInventoryLocationForUser(authUser.userId, id, validated)
    return { location }
  } catch (err) {
    throw toH3Error(err)
  }
})
