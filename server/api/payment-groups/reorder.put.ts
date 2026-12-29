import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { reorderPaymentGroupsForUser } from '../../services/accountMasterService'
import { paymentGroupsReorderSchema } from '../../services/masterValidationSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(paymentGroupsReorderSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const paymentGroups = await reorderPaymentGroupsForUser(
      repo,
      authUser.userId,
      validated.orderedIds,
    )
    return { paymentGroups }
  } catch (err) {
    throw toH3Error(err)
  }
})
