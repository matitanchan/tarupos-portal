import { createDrizzleAccountMasterRepository } from '../../../db/masterRepositories'
import { deleteReceiptImageFromSeaweed } from '../../../lib/storage'
import { updatePaymentGroupIconForUser } from '../../../services/accountMasterService'
import { ServiceError } from '../../../services/errors'
import { assertValidUuid } from '../../../services/validationSchemas'
import { toH3Error } from '../../../utils/httpError'
import { requireAuthUser } from '../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read'],
    })
    const groupId = assertValidUuid(getRouterParam(event, 'groupId'), 'groupId')
    const repo = createDrizzleAccountMasterRepository()
    const existing = await repo.findPaymentGroupById(groupId)
    if (!existing || existing.deletedAt !== null || existing.userId !== authUser.userId) {
      throw new ServiceError('NOT_FOUND', '対象の決済グループが見つかりません。')
    }

    const updated = await updatePaymentGroupIconForUser(repo, authUser.userId, groupId, {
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
