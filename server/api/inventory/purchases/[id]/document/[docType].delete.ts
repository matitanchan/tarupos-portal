import { updateInventoryPurchaseDocument } from '../../../../../db/accountingRepository'
import { deleteReceiptImageFromSeaweed } from '../../../../../lib/storage'
import { ServiceError } from '../../../../../services/errors'
import { assertValidUuid } from '../../../../../services/validationSchemas'
import { toH3Error } from '../../../../../utils/httpError'
import { requireAuthUser } from '../../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const id = assertValidUuid(getRouterParam(event, 'id'), 'id')
    const docType = getRouterParam(event, 'docType')
    if (docType !== 'invoice' && docType !== 'receipt') {
      throw new ServiceError('VALIDATION_ERROR', '証憑種別が不正です。')
    }

    const { purchase, previousKey } = await updateInventoryPurchaseDocument(
      authUser.userId,
      id,
      docType,
      { key: null, fileName: null, mimeType: null, sha256: null },
    )
    if (previousKey) {
      await deleteReceiptImageFromSeaweed(previousKey).catch(() => {})
    }
    return { purchase }
  } catch (err) {
    throw toH3Error(err)
  }
})
