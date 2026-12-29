import { createExternalSaleForUser } from '../../db/accountingRepository'
import { externalSaleCreateSchema } from '../../services/accountingSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(externalSaleCreateSchema, (await readBody(event)) ?? {})
    const externalSale = await createExternalSaleForUser(authUser.userId, validated)
    setResponseStatus(event, 201)
    return { externalSale }
  } catch (err) {
    throw toH3Error(err)
  }
})
