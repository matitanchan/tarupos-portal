import { createDrizzleTerminalRepository } from '../../db'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const repo = createDrizzleTerminalRepository()
    const terminals = await repo.listActiveByUser(authUser.userId)
    return { terminals }
  } catch (err) {
    throw toH3Error(err)
  }
})
