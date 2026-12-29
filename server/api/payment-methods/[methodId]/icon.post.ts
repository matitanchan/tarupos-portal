import { createDrizzleAccountMasterRepository } from '../../../db/masterRepositories'
import {
  deleteReceiptImageFromSeaweed,
  uploadPaymentIconToSeaweed,
} from '../../../lib/storage'
import { updatePaymentMethodIconForUser } from '../../../services/accountMasterService'
import { ServiceError } from '../../../services/errors'
import { assertValidUuid, detectImageMimeFromMagicBytes } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

const MAX_BYTES = 10 * 1024 * 1024

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read'],
    })
    const methodId = assertValidUuid(getRouterParam(event, 'methodId'), 'methodId')

    const parts = await readMultipartFormData(event)
    const file = parts?.find(p => p.name === 'file')
    if (!file || !file.data) {
      throw new ServiceError('VALIDATION_ERROR', '画像ファイル (file) を指定してください。')
    }
    if (file.data.byteLength > MAX_BYTES) {
      throw new ServiceError('VALIDATION_ERROR', '画像サイズは 10MB 以下にしてください。')
    }

    const detectedMime = detectImageMimeFromMagicBytes(file.data)
    if (!detectedMime) {
      throw new ServiceError('VALIDATION_ERROR', 'PNG / JPEG / WebP 形式の画像を指定してください。')
    }
    if (file.type && file.type !== 'application/octet-stream' && file.type !== detectedMime) {
      throw new ServiceError('VALIDATION_ERROR', '申告されたファイル形式と画像データが一致しません。')
    }

    const repo = createDrizzleAccountMasterRepository()
    const existing = await repo.findPaymentMethodById(methodId)
    if (!existing || existing.deletedAt !== null || existing.userId !== authUser.userId) {
      throw new ServiceError('NOT_FOUND', '対象の決済方法が見つかりません。')
    }

    const uploaded = await uploadPaymentIconToSeaweed({
      userId: authUser.userId,
      targetType: 'methods',
      targetId: methodId,
      bytes: file.data,
      contentType: detectedMime,
    })

    const updated = await updatePaymentMethodIconForUser(repo, authUser.userId, methodId, {
      iconImageKey: uploaded.key,
      iconImageSha256: uploaded.sha256,
    })

    if (existing.iconImageKey) {
      await deleteReceiptImageFromSeaweed(existing.iconImageKey).catch(() => {})
    }

    return {
      iconImageSha256: updated.iconImageSha256,
      version: updated.version,
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
