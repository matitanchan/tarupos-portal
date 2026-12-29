import { listConsignorsForUser } from '../../db/accountingRepository'
import { toH3Error } from '../../utils/httpError'
import { requireAuthUser } from '../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const consignors = await listConsignorsForUser(authUser.userId)
    return { consignors }
  } catch (err) {
    throw toH3Error(err)
  }
})
