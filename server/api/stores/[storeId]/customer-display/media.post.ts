import {
  createDrizzleCustomerDisplayRepository,
  createSeaweedCustomerDisplayStorageAdapter,
} from '../../../../db/customerDisplayRepository'
import { uploadCustomerDisplayMediaForUser } from '../../../../services/customerDisplayService'
import { ServiceError } from '../../../../services/errors'
import { assertValidUuid } from '../../../../services/validationSchemas'
import { toH3Error } from '../../../../utils/httpError'
import { requireAuthUser } from '../../../../utils/requireAuth'

export default defineEventHandler(async (event) => {
  try {
    const authUser = await requireAuthUser(event, {
      requiredScopes: ['pos:stores:read'],
    })
    const storeId = assertValidUuid(getRouterParam(event, 'storeId'), 'storeId')
    const parts = await readMultipartFormData(event)
    const filePart = parts?.find(p => p.name === 'file')
    const categoryPart = parts?.find(p => p.name === 'category')

    const rawCategory = categoryPart?.data?.toString('utf-8').trim() || 'media'
    if (
      rawCategory !== 'media' &&
      rawCategory !== 'acceptance' &&
      rawCategory !== 'suspended'
    ) {
      throw new ServiceError(
        'VALIDATION_ERROR',
        'category は media / acceptance / suspended のいずれかを指定してください。',
      )
    }
    if (!filePart || !filePart.data) {
      throw new ServiceError('VALIDATION_ERROR', 'ファイル (file) を指定してください。')
    }

    const repo = createDrizzleCustomerDisplayRepository()
    const storage = createSeaweedCustomerDisplayStorageAdapter()
    const saved = await uploadCustomerDisplayMediaForUser(repo, storage, {
      userId: authUser.userId,
      storeId,
      category: rawCategory,
      fileName: filePart.filename,
      bytes: filePart.data,
      declaredMime: filePart.type,
    })

    return {
      item: {
        id: saved.id,
        category: saved.category,
        fileName: saved.fileName,
        mimeType: saved.mimeType,
        extension: saved.extension,
        sizeBytes: saved.sizeBytes,
        sha256: saved.sha256,
        sortOrder: saved.sortOrder,
      },
    }
  } catch (err) {
    throw toH3Error(err)
  }
})
