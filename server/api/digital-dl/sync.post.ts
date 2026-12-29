import { syncDigitalDlToCloudflare } from '../../db/digitalDlRepository'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const result = await syncDigitalDlToCloudflare(authUser.userId, {
      throwOnUnconfigured: true,
    })
    return result
  } catch (err) {
    throw toH3Error(err)
  }
})
