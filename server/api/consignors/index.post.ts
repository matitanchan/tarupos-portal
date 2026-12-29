import { createConsignorForUser } from '../../db/accountingRepository'
import { consignorCreateSchema } from '../../services/accountingSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(consignorCreateSchema, (await readBody(event)) ?? {})
    const consignor = await createConsignorForUser(authUser.userId, validated)
    setResponseStatus(event, 201)
    return { consignor }
  } catch (err) {
    throw toH3Error(err)
  }
})
