import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { reorderPaymentMethodsForUser } from '../../services/accountMasterService'
import { paymentMethodsReorderSchema } from '../../services/masterValidationSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(
      paymentMethodsReorderSchema,
      (await readBody(event)) ?? {},
    )
    const repo = createDrizzleAccountMasterRepository()
    const paymentMethods = await reorderPaymentMethodsForUser(
      repo,
      authUser.userId,
      validated.groupId,
      validated.orderedIds,
    )
    return { paymentMethods }
  } catch (err) {
    throw toH3Error(err)
  }
})
