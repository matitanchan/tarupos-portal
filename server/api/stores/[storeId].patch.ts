import { createDrizzleStoreEventRepository } from '../../db'
import { updateStoreForUser } from '../../services/storeEventService'
import {
  assertValidUuid,
  parseWithValidation,
  storeUpdateSchema,
} from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const rawBody = await readBody<Record<string, unknown>>(event)
    const validated = parseWithValidation(storeUpdateSchema, rawBody ?? {})
    const expectedVersion =
      typeof rawBody?.expectedVersion === 'number' ? rawBody.expectedVersion : undefined
    const repo = createDrizzleStoreEventRepository()
    const store = await updateStoreForUser(repo, authUser.userId, storeId, {
      ...validated,
      expectedVersion,
    })
    return { store }
  } catch (err) {
    throw toH3Error(err)
  }
})
