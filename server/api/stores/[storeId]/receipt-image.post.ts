import { createDrizzleStoreEventRepository } from '../../../db'
import {
  deleteReceiptImageFromSeaweed,
  uploadReceiptImageToSeaweed,
} from '../../../lib/storage'
import { ServiceError } from '../../../services/errors'
import { updateStoreReceiptImageForUser } from '../../../services/storeEventService'
import {
  assertValidUuid,
  detectImageMimeFromMagicBytes,
} from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

const MAX_BYTES = 5 * 1024 * 1024

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')

    const parts = await readMultipartFormData(event)
    const file = parts?.find(p => p.name === 'file')
    if (!file || !file.data) {
      throw new ServiceError('VALIDATION_ERROR', '画像ファイル (file) を指定してください。')
    }
    if (file.data.byteLength > MAX_BYTES) {
      throw new ServiceError('VALIDATION_ERROR', '画像サイズは 5MB 以下にしてください。')
    }

    // SEC-09: クライアント申告の file.type を信用せず Magic Bytes でバイナリ検証
    const detectedMime = detectImageMimeFromMagicBytes(file.data)
    if (!detectedMime) {
      throw new ServiceError(
        'VALIDATION_ERROR',
        '画像データの内容が PNG / JPEG / WebP 形式ではありません。',
      )
    }
    if (file.type && file.type !== detectedMime) {
      throw new ServiceError(
        'VALIDATION_ERROR',
        '申告されたファイル形式と実際の画像データ形式が一致しません。',
      )
    }

    const repo = createDrizzleStoreEventRepository()
    const existing = await repo.findStoreById(storeId)
    if (!existing || existing.deletedAt !== null || existing.userId !== authUser.userId) {
      throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
    }

    const uploaded = await uploadReceiptImageToSeaweed({
      userId: authUser.userId,
      storeId,
      bytes: file.data,
      contentType: detectedMime,
    })

    const updated = await updateStoreReceiptImageForUser(repo, authUser.userId, storeId, {
      receiptImageKey: uploaded.key,
      receiptImageSha256: uploaded.sha256,
    })

    if (existing.receiptImageKey) {
      await deleteReceiptImageFromSeaweed(existing.receiptImageKey).catch(() => {})
    }

    return {
      receiptImageSha256: updated.receiptImageSha256,
      version: updated.version,
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
