import { createDrizzleStoreEventRepository } from '../../db'
import { createStoreForUser } from '../../services/storeEventService'
import { parseWithValidation, storeCreateSchema } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const rawBody = await readBody(event)
    const validated = parseWithValidation(storeCreateSchema, rawBody ?? {})
    const repo = createDrizzleStoreEventRepository()
    const store = await createStoreForUser(repo, authUser.userId, validated)
    setResponseStatus(event, 201)
    return { store }
  } catch (err) {
    throw toH3Error(err)
  }
})
