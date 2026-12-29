import { deleteInventoryMovementForUser } from '../../../db/accountingRepository'
import { assertValidUuid } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const id = assertValidUuid(getRouterParam(event, 'id'), 'id')
    await deleteInventoryMovementForUser(authUser.userId, id)
    return { ok: true }
  } catch (err) {
    throw toH3Error(err)
  }
})
