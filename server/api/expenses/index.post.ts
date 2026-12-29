import { createExpenseForUser } from '../../db/accountingRepository'
import { expenseCreateSchema } from '../../services/accountingSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(expenseCreateSchema, (await readBody(event)) ?? {})
    const expense = await createExpenseForUser(authUser.userId, validated)
    setResponseStatus(event, 201)
    return { expense }
  } catch (err) {
    throw toH3Error(err)
  }
})
