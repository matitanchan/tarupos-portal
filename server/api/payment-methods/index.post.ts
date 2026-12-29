import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { createPaymentMethodForUser } from '../../services/accountMasterService'
import { paymentMethodCreateSchema } from '../../services/masterValidationSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(paymentMethodCreateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const paymentMethod = await createPaymentMethodForUser(repo, authUser.userId, validated)
    setResponseStatus(event, 201)
    return { paymentMethod }
  } catch (err) {
    throw toH3Error(err)
  }
})
