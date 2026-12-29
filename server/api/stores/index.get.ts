import { createDrizzleStoreEventRepository } from '../../db'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requiredScopes: ['pos:stores:read'] })
    const repo = createDrizzleStoreEventRepository()
    const stores = await repo.listActiveStoresByUser(authUser.userId)
    return { stores }
  } catch (err) {
    throw toH3Error(err)
  }
})
