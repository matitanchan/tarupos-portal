import { updateConsignorForUser } from '../../db/accountingRepository'
import { consignorUpdateSchema } from '../../services/accountingSchemas'
import { assertValidUuid, parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const id = assertValidUuid(getRouterParam(event, 'id'), 'id')
    const validated = parseWithValidation(consignorUpdateSchema, (await readBody(event)) ?? {})
    const consignor = await updateConsignorForUser(authUser.userId, id, validated)
    return { consignor }
  } catch (err) {
    throw toH3Error(err)
  }
})
