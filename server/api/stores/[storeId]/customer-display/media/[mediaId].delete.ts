import {
  createDrizzleCustomerDisplayRepository,
  createSeaweedCustomerDisplayStorageAdapter,
} from '../../../../../db/customerDisplayRepository'
import { deleteCustomerDisplayMediaForUser } from '../../../../../services/customerDisplayService'
import { assertValidUuid } from '../../../../../services/validationSchemas'
import { toH3Error } from '../../../../../utils/httpError'
import { requireAuthUser } from '../../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read'],
    })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const mediaId = assertValidUuid(getRouterParam(event, 'mediaId'), 'mediaId')

    const repo = createDrizzleCustomerDisplayRepository()
    const storage = createSeaweedCustomerDisplayStorageAdapter()
    await deleteCustomerDisplayMediaForUser(repo, storage, authUser.userId, storeId, mediaId)
    return { ok: true }
  } catch (err) {
    throw toH3Error(err)
  }
})
