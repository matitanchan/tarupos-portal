import { updateExpenseForUser } from '../../db/accountingRepository'
import { expenseUpdateSchema } from '../../services/accountingSchemas'
import { assertValidUuid, parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const id = assertValidUuid(getRouterParam(event, 'id'), 'id')
    const validated = parseWithValidation(expenseUpdateSchema, (await readBody(event)) ?? {})
    const expense = await updateExpenseForUser(authUser.userId, id, validated)
    return { expense }
  } catch (err) {
    throw toH3Error(err)
  }
})
