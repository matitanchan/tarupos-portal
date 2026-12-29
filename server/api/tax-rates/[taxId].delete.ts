import { softDeleteTaxRateForUser } from '../../db/taxAndCommonRepository'
import { assertValidUuid } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const taxId = assertValidUuid(getRouterParam(event, 'taxId'), 'taxId')
    await softDeleteTaxRateForUser(authUser.userId, taxId)
    return { deleted: true }
  } catch (err) {
    throw toH3Error(err)
  }
})
