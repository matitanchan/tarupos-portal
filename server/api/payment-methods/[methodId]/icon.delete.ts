import { createDrizzleAccountMasterRepository } from '../../../db/masterRepositories'
import { deleteReceiptImageFromSeaweed } from '../../../lib/storage'
import { updatePaymentMethodIconForUser } from '../../../services/accountMasterService'
import { ServiceError } from '../../../services/errors'
import { assertValidUuid } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read'],
    })
    const methodId = assertValidUuid(getRouterParam(event, 'methodId'), 'methodId')
    const repo = createDrizzleAccountMasterRepository()
    const existing = await repo.findPaymentMethodById(methodId)
    if (!existing || existing.deletedAt !== null || existing.userId !== authUser.userId) {
      throw new ServiceError('NOT_FOUND', '対象の決済方法が見つかりません。')
    }

    const updated = await updatePaymentMethodIconForUser(repo, authUser.userId, methodId, {
      iconImageKey: null,
      iconImageSha256: null,
    })

    if (existing.iconImageKey) {
      await deleteReceiptImageFromSeaweed(existing.iconImageKey).catch(() => {})
    }

    return { version: updated.version }
  } catch (err) {
    throw toH3Error(err)
  }
})
