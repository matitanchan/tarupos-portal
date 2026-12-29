import { updateTaxRateForUser } from '../../db/taxAndCommonRepository'
import { taxRateUpdateSchema } from '../../services/masterValidationSchemas'
import { assertValidUuid, parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const taxId = assertValidUuid(getRouterParam(event, 'taxId'), 'taxId')
    const validated = parseWithValidation(taxRateUpdateSchema, (await readBody(event)) ?? {})
    const taxRate = await updateTaxRateForUser(authUser.userId, taxId, validated)
    return { taxRate }
  } catch (err) {
    throw toH3Error(err)
  }
})
