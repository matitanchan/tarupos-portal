import { createTaxRateForUser } from '../../db/taxAndCommonRepository'
import { taxRateCreateSchema } from '../../services/masterValidationSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(taxRateCreateSchema, (await readBody(event)) ?? {})
    const taxRate = await createTaxRateForUser(authUser.userId, validated)
    setResponseStatus(event, 201)
    return { taxRate }
  } catch (err) {
    throw toH3Error(err)
  }
})
