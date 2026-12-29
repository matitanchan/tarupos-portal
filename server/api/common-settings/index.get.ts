import { getCommonSettingsForUser } from '../../db/taxAndCommonRepository'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const commonSettings = await getCommonSettingsForUser(authUser.userId)
    return { commonSettings }
  } catch (err) {
    throw toH3Error(err)
  }
})
