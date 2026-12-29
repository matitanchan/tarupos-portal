import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { createPaymentGroupForUser } from '../../services/accountMasterService'
import { paymentGroupCreateSchema } from '../../services/masterValidationSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(paymentGroupCreateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const paymentGroup = await createPaymentGroupForUser(repo, authUser.userId, validated)
    setResponseStatus(event, 201)
    return { paymentGroup }
  } catch (err) {
    throw toH3Error(err)
  }
})
