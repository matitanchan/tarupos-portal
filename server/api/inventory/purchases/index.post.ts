import { createInventoryPurchaseForUser } from '../../../db/accountingRepository'
import { inventoryPurchaseCreateSchema } from '../../../services/accountingSchemas'
import { parseWithValidation } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(
      inventoryPurchaseCreateSchema,
      (await readBody(event)) ?? {},
    )
    const purchase = await createInventoryPurchaseForUser(authUser.userId, validated)
    setResponseStatus(event, 201)
    return { purchase }
  } catch (err) {
    throw toH3Error(err)
  }
})
