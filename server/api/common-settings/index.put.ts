import { upsertCommonSettingsForUser } from '../../db/taxAndCommonRepository'
import { commonSettingsPutSchema } from '../../services/masterValidationSchemas'
import { parseWithValidation } from '../../services/validationSchemas'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const validated = parseWithValidation(commonSettingsPutSchema, (await readBody(event)) ?? {})
    const commonSettings = await upsertCommonSettingsForUser(authUser.userId, validated)
    return { commonSettings }
  } catch (err) {
    throw toH3Error(err)
  }
})
