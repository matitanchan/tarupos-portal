import { findInventoryPurchaseRaw } from '../../../../../db/accountingRepository'
import { getReceiptImageFromSeaweed } from '../../../../../lib/storage'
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

    const row = await findInventoryPurchaseRaw(authUser.userId, id)
    if (!row) throw new ServiceError('NOT_FOUND', '対象の入荷記録が見つかりません。')

    const key = docType === 'invoice' ? row.invoiceFileKey : row.receiptFileKey
    const mime = docType === 'invoice' ? row.invoiceMimeType : row.receiptMimeType
    const sha = docType === 'invoice' ? row.invoiceSha256 : row.receiptSha256
    if (!key) throw new ServiceError('NOT_FOUND', '証憑ファイルは登録されていません。')

    const asset = await getReceiptImageFromSeaweed(key)
    if (!asset) throw new ServiceError('NOT_FOUND', 'ストレージからファイルを取得できませんでした。')

    setHeader(event, 'Content-Type', mime || asset.contentType)
    setHeader(event, 'X-Content-Type-Options', 'nosniff')
    setHeader(event, 'Cache-Control', 'private, max-age=3600')
    if (sha) setHeader(event, 'ETag', sha)
    return asset.bytes
  } catch (err) {
    throw toH3Error(err)
  }
})
