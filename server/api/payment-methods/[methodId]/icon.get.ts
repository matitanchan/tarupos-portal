import { createDrizzleAccountMasterRepository } from '../../../db/masterRepositories'
import { getReceiptImageFromSeaweed } from '../../../lib/storage'
import { ServiceError } from '../../../services/errors'
import { assertValidUuid } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requiredScopes: ['pos:stores:read'] })
    const methodId = assertValidUuid(getRouterParam(event, 'methodId'), 'methodId')
    const repo = createDrizzleAccountMasterRepository()
    const method = await repo.findPaymentMethodById(methodId)
    if (!method || method.deletedAt !== null || method.userId !== authUser.userId) {
      throw new ServiceError('NOT_FOUND', '対象の決済方法が見つかりません。')
    }
    if (!method.iconImageKey) {
      throw new ServiceError('NOT_FOUND', 'アイコン画像は設定されていません。')
    }

    const image = await getReceiptImageFromSeaweed(method.iconImageKey)
    if (!image) {
      throw new ServiceError('NOT_FOUND', 'ストレージから画像を取得できませんでした。')
    }

    setHeader(event, 'Content-Type', image.contentType)
    setHeader(event, 'X-Content-Type-Options', 'nosniff')
    setHeader(event, 'Cache-Control', 'private, max-age=3600')
    if (method.iconImageSha256) {
      setHeader(event, 'ETag', method.iconImageSha256)
    }
    return image.bytes
  } catch (err) {
    throw toH3Error(err)
  }
})
