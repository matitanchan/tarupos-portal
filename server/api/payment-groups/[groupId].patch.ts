import { createDrizzleAccountMasterRepository } from '../../db/masterRepositories'
import { updatePaymentGroupForUser } from '../../services/accountMasterService'
import { paymentGroupUpdateSchema } from '../../services/masterValidationSchemas'
import { assertValidUuid, parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const groupId = assertValidUuid(getRouterParam(event, 'groupId'), 'groupId')
    const validated = parseWithValidation(paymentGroupUpdateSchema, (await readBody(event)) ?? {})
    const repo = createDrizzleAccountMasterRepository()
    const paymentGroup = await updatePaymentGroupForUser(repo, authUser.userId, groupId, validated)
    return { paymentGroup }
  } catch (err) {
    throw toH3Error(err)
  }
})
