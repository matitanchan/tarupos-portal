import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { updatePaymentMethodForUser } from '../../services/accountMasterService'
import { paymentMethodUpdateSchema } from '../../services/masterValidationSchemas'
import { assertValidUuid, parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const methodId = assertValidUuid(getRouterParam(event, 'methodId'), 'methodId')
    const validated = parseWithValidation(paymentMethodUpdateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const paymentMethod = await updatePaymentMethodForUser(repo, authUser.userId, methodId, validated)
    return { paymentMethod }
  } catch (err) {
    throw toH3Error(err)
  }
})
