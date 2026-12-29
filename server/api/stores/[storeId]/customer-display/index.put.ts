import { createDrizzleCustomerDisplayRepository } from '../../../../db/customerDisplayRepository'
import { updateCustomerDisplaySettingsForUser } from '../../../../services/customerDisplayService'
import { customerDisplaySettingsPutSchema } from '../../../../services/masterValidationSchemas'
import { assertValidUuid, parseWithValidation } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const validated = parseWithValidation(
      customerDisplaySettingsPutSchema,
      (await readBody(event)) ?? {},
    )
    const repo = createDrizzleCustomerDisplayRepository()
    const customerDisplay = await updateCustomerDisplaySettingsForUser(
      repo,
      authUser.userId,
      storeId,
      validated,
    )
    return { customerDisplay }
  } catch (err) {
    throw toH3Error(err)
  }
})
