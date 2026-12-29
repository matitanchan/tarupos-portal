import { createDrizzleStoreEventRepository } from '../../../db'
import { deleteReceiptImageFromSeaweed } from '../../../lib/storage'
import { ServiceError } from '../../../services/errors'
import { updateStoreReceiptImageForUser } from '../../../services/storeEventService'
import { assertValidUuid } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, { requireAdmin: true })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const repo = createDrizzleStoreEventRepository()
    const existing = await repo.findStoreById(storeId)
    if (!existing || existing.deletedAt !== null || existing.userId !== authUser.userId) {
      throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
    }

    const updated = await updateStoreReceiptImageForUser(repo, authUser.userId, storeId, {
      receiptImageKey: null,
      receiptImageSha256: null,
    })

    if (existing.receiptImageKey) {
      await deleteReceiptImageFromSeaweed(existing.receiptImageKey).catch(() => {})
    }

    return { version: updated.version }
  } catch (err) {
    throw toH3Error(err)
  }
})
