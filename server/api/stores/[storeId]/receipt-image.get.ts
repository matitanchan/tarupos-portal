import { createDrizzleStoreEventRepository } from '../../../db'
import { getReceiptImageFromSeaweed } from '../../../lib/storage'
import { ServiceError } from '../../../services/errors'
import { assertValidUuid } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requiredScopes: ['pos:stores:read'] })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const repo = createDrizzleStoreEventRepository()
    const store = await repo.findStoreById(storeId)
    if (!store || store.deletedAt !== null || store.userId !== authUser.userId) {
      throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
    }
    if (!store.receiptImageKey) {
      throw new ServiceError('NOT_FOUND', 'レシートロゴ画像は設定されていません。')
    }

    const image = await getReceiptImageFromSeaweed(store.receiptImageKey)
    if (!image) {
      throw new ServiceError('NOT_FOUND', 'ストレージから画像を取得できませんでした。')
    }

    setHeader(event, 'Content-Type', image.contentType)
    setHeader(event, 'X-Content-Type-Options', 'nosniff')
    setHeader(event, 'Cache-Control', 'private, max-age=3600')
    if (store.receiptImageSha256) {
      setHeader(event, 'ETag', store.receiptImageSha256)
    }
    return image.bytes
  } catch (err) {
    throw toH3Error(err)
  }
})
