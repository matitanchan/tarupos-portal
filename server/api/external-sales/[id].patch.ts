import { updateExternalSaleForUser } from '../../db/accountingRepository'
import { externalSaleUpdateSchema } from '../../services/accountingSchemas'
import { assertValidUuid, parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const id = assertValidUuid(getRouterParam(event, 'id'), 'id')
    const validated = parseWithValidation(externalSaleUpdateSchema, (await readBody(event)) ?? {})
    const externalSale = await updateExternalSaleForUser(authUser.userId, id, validated)
    return { externalSale }
  } catch (err) {
    throw toH3Error(err)
  }
})
