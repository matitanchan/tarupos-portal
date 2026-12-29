import { updateInventoryPurchaseForUser } from '../../../db/accountingRepository'
import { inventoryPurchaseUpdateSchema } from '../../../services/accountingSchemas'
import { assertValidUuid, parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const id = assertValidUuid(getRouterParam(event, 'id'), 'id')
    const validated = parseWithValidation(
      inventoryPurchaseUpdateSchema,
      (await readBody(event)) ?? {},
    )
    const purchase = await updateInventoryPurchaseForUser(authUser.userId, id, validated)
    return { purchase }
  } catch (err) {
    throw toH3Error(err)
  }
})
