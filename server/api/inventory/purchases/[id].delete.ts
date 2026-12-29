import { deleteInventoryPurchaseForUser } from '../../../db/accountingRepository'
import { deleteReceiptImageFromSeaweed } from '../../../lib/storage'
import { assertValidUuid } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const id = assertValidUuid(getRouterParam(event, 'id'), 'id')
    const keys = await deleteInventoryPurchaseForUser(authUser.userId, id)
    if (keys.invoiceFileKey) await deleteReceiptImageFromSeaweed(keys.invoiceFileKey).catch(() => {})
    if (keys.receiptFileKey) await deleteReceiptImageFromSeaweed(keys.receiptFileKey).catch(() => {})
    return { ok: true }
  } catch (err) {
    throw toH3Error(err)
  }
})
