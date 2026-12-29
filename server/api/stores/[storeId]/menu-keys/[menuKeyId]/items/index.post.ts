import {
  createDrizzleAccountMasterRepository,
  createDrizzleStoreMasterRepository,
} from '../../../../../../db/masterRepositories'
import { menuKeyItemCreateSchema } from '../../../../../../services/masterValidationSchemas'
import { createMenuKeyItemForStore } from '../../../../../../services/storeMasterService'
import { assertValidUuid, parseWithValidation } from '../../../../../../services/validationSchemas'
import { toH3Error } from '../../../../../../utils/httpError'
import { requireAuthUser } from '../../../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const menuKeyId = assertValidUuid(getRouterParam(event, 'menuKeyId'), 'menuKeyId')
    const validated = parseWithValidation(menuKeyItemCreateSchema, (await readBody(event)) ?? {})
    const storeRepo = createDrizzleStoreMasterRepository()
    const accountRepo = createDrizzleAccountMasterRepository()
    const menuKeyItem = await createMenuKeyItemForStore(
      storeRepo,
      accountRepo,
      authUser.userId,
      storeId,
      menuKeyId,
      validated,
    )
    setResponseStatus(event, 201)
    return { menuKeyItem }
  } catch (err) {
    throw toH3Error(err)
  }
})
