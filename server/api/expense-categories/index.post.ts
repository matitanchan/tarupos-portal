import { createExpenseCategoryForUser } from '../../db/accountingRepository'
import { expenseCategoryCreateSchema } from '../../services/accountingSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(
      expenseCategoryCreateSchema,
      (await readBody(event)) ?? {},
    )
    const category = await createExpenseCategoryForUser(authUser.userId, validated.name)
    setResponseStatus(event, 201)
    return { category }
  } catch (err) {
    throw toH3Error(err)
  }
})
