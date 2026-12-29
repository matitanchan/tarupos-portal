import { updateExpenseCategoryForUser } from '../../db/accountingRepository'
import { expenseCategoryUpdateSchema } from '../../services/accountingSchemas'
import { assertValidUuid, parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const id = assertValidUuid(getRouterParam(event, 'id'), 'id')
    const validated = parseWithValidation(
      expenseCategoryUpdateSchema,
      (await readBody(event)) ?? {},
    )
    const category = await updateExpenseCategoryForUser(authUser.userId, id, validated.name)
    return { category }
  } catch (err) {
    throw toH3Error(err)
  }
})
