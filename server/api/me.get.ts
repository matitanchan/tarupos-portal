import { toH3Error } from '../utils/httpError'
import { requireAuthUser } from '../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const user = await requireAuthUser(event)
    return {
      id: user.userId,
      email: user.email,
      name: user.name,
      passkeyRole: user.passkeyRole,
      passkeyRegistered: user.passkeyRegistered,
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
