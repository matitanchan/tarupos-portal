import { createDrizzleCustomerDisplayRepository } from '../../../../../db/customerDisplayRepository'
import { getReceiptImageFromSeaweed } from '../../../../../lib/storage'
import { ServiceError } from '../../../../../services/errors'
import { assertValidUuid } from '../../../../../services/validationSchemas'
import { toH3Error } from '../../../../../utils/httpError'
import { requireAuthUser } from '../../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read'],
    })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const mediaId = assertValidUuid(getRouterParam(event, 'mediaId'), 'mediaId')

    const repo = createDrizzleCustomerDisplayRepository()
    const owned = await repo.isStoreOwnedByUser(storeId, authUser.userId)
    if (!owned) {
      throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
    }

    const record = await repo.findMediaById(mediaId)
    if (!record || record.storeId !== storeId || record.userId !== authUser.userId) {
      throw new ServiceError('NOT_FOUND', '対象のメディアが見つかりません。')
    }

    const asset = await getReceiptImageFromSeaweed(record.storageKey)
    if (!asset) {
      throw new ServiceError('NOT_FOUND', 'ストレージからファイルを取得できませんでした。')
    }

    setHeader(event, 'Content-Type', record.mimeType)
    setHeader(event, 'X-Content-Type-Options', 'nosniff')
    setHeader(event, 'Cache-Control', 'private, max-age=3600')
    setHeader(event, 'ETag', record.sha256)
    return asset.bytes
  } catch (err) {
    throw toH3Error(err)
  }
})
