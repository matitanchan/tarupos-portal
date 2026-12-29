import {
  createDrizzleAccountMasterRepository,
  createDrizzleStoreMasterRepository,
} from '../../../../../../db/masterRepositories'
import { menuKeyItemUpdateSchema } from '../../../../../../services/masterValidationSchemas'
import { updateMenuKeyItemForStore } from '../../../../../../services/storeMasterService'
import { assertValidUuid, parseWithValidation } from '../../../../../../services/validationSchemas'
import { toH3Error } from '../../../../../../utils/httpError'
import { requireAuthUser } from '../../../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const menuKeyId = assertValidUuid(getRouterParam(event, 'menuKeyId'), 'menuKeyId')
    const menuKeyItemId = assertValidUuid(getRouterParam(event, 'menuKeyItemId'), 'menuKeyItemId')
    const validated = parseWithValidation(menuKeyItemUpdateSchema, (await readBody(event)) ?? {})
    const storeRepo = createDrizzleStoreMasterRepository()
    const accountRepo = createDrizzleAccountMasterRepository()
    const menuKeyItem = await updateMenuKeyItemForStore(
      storeRepo,
      accountRepo,
      authUser.userId,
      storeId,
      menuKeyId,
      menuKeyItemId,
      validated,
    )
    return { menuKeyItem }
  } catch (err) {
    throw toH3Error(err)
  }
})
