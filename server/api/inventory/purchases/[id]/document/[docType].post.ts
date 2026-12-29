import { updateInventoryPurchaseDocument } from '../../../../../db/accountingRepository'
import {
  deleteReceiptImageFromSeaweed,
  uploadAccountingDocumentToSeaweed,
} from '../../../../../lib/storage'
import { ACCOUNTING_DOC_MAX_BYTES } from '../../../../../services/accountingSchemas'
import { ServiceError } from '../../../../../services/errors'
import {
  assertValidUuid,
  detectAccountingDocumentMimeFromMagicBytes,
} from '../../../../../services/validationSchemas'
import { toH3Error } from '../../../../../utils/httpError'
import { requireAuthUser } from '../../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const id = assertValidUuid(getRouterParam(event, 'id'), 'id')
    const docType = getRouterParam(event, 'docType')
    if (docType !== 'invoice' && docType !== 'receipt') {
      throw new ServiceError('VALIDATION_ERROR', '証憑種別は invoice または receipt を指定してください。')
    }

    const parts = await readMultipartFormData(event)
    const file = parts?.find(p => p.name === 'file')
    if (!file || !file.data || file.data.byteLength === 0) {
      throw new ServiceError('VALIDATION_ERROR', '証憑ファイル (file) を指定してください。')
    }
    if (file.data.byteLength > ACCOUNTING_DOC_MAX_BYTES) {
      throw new ServiceError('VALIDATION_ERROR', '証憑ファイルサイズは 10MB 以下にしてください。')
    }

    const detectedMime = detectAccountingDocumentMimeFromMagicBytes(file.data)
    if (!detectedMime) {
      throw new ServiceError('VALIDATION_ERROR', 'PNG / JPEG / WebP 画像または PDF ファイルを指定してください。')
    }
    if (file.type && file.type !== 'application/octet-stream' && file.type !== detectedMime) {
      throw new ServiceError('VALIDATION_ERROR', '申告されたファイル形式と実データが一致しません。')
    }

    const safeName = (file.filename ?? `${docType}.bin`)
      .replace(/[\x00-\x1f\x7f/\\]/g, '')
      .trim()
      .slice(0, 120) || `${docType}.bin`

    const uploaded = await uploadAccountingDocumentToSeaweed({
      userId: authUser.userId,
      scope: 'inventory-purchases',
      recordId: id,
      docType,
      bytes: file.data,
      contentType: detectedMime,
    })

    const { purchase, previousKey } = await updateInventoryPurchaseDocument(
      authUser.userId,
      id,
      docType,
      {
        key: uploaded.key,
        fileName: safeName,
        mimeType: detectedMime,
        sha256: uploaded.sha256,
      },
    )

    if (previousKey) {
      await deleteReceiptImageFromSeaweed(previousKey).catch(() => {})
    }
    return { purchase }
  } catch (err) {
    throw toH3Error(err)
  }
})
