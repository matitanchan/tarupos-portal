import { ServiceError } from './errors'
import {
  detectCustomerDisplayMediaMimeFromMagicBytes,
  type CustomerDisplayMediaCategory,
  type SupportedCustomerDisplayMediaMime,
} from './validationSchemas'

export const CUSTOMER_DISPLAY_LIMITS = {
  maxImageBytes: 10 * 1024 * 1024, // 10MB
  maxVideoBytes: 50 * 1024 * 1024, // 50MB
  maxMediaCount: 20,
  maxAcceptanceCount: 10,
  maxSuspendedCount: 1,
} as const

export interface CustomerDisplaySettingsRecord {
  storeId: string
  userId: string
  slideshowIntervalSeconds: number
  slideshowMuted: boolean
  completionAutoReturnSeconds: number
  version: number
  updatedAt: string
}

export interface CustomerDisplayMediaRecord {
  id: string
  storeId: string
  userId: string
  category: CustomerDisplayMediaCategory
  fileName: string
  mimeType: string
  extension: string
  sizeBytes: number
  storageKey: string
  sha256: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface CustomerDisplayMediaPublicItem {
  id: string
  category: CustomerDisplayMediaCategory
  fileName: string
  mimeType: string
  extension: string
  sizeBytes: number
  sha256: string
  sortOrder: number
}

export interface CustomerDisplayPayload {
  slideshowIntervalSeconds: number
  slideshowMuted: boolean
  completionAutoReturnSeconds: number
  version: number
  media: CustomerDisplayMediaPublicItem[]
  acceptance: CustomerDisplayMediaPublicItem[]
  suspended: CustomerDisplayMediaPublicItem[]
}

export interface CustomerDisplayRepository {
  isStoreOwnedByUser(storeId: string, userId: string): Promise<boolean>
  getSettings(storeId: string): Promise<CustomerDisplaySettingsRecord | null>
  upsertSettings(
    storeId: string,
    userId: string,
    input: {
      slideshowIntervalSeconds: number
      slideshowMuted: boolean
      completionAutoReturnSeconds: number
    },
  ): Promise<CustomerDisplaySettingsRecord>
  listMedia(storeId: string): Promise<CustomerDisplayMediaRecord[]>
  findMediaById(mediaId: string): Promise<CustomerDisplayMediaRecord | null>
  insertMedia(record: {
    storeId: string
    userId: string
    category: CustomerDisplayMediaCategory
    fileName: string
    mimeType: string
    extension: string
    sizeBytes: number
    storageKey: string
    sha256: string
    sortOrder: number
  }): Promise<CustomerDisplayMediaRecord>
  updateMediaSortOrders(
    storeId: string,
    category: CustomerDisplayMediaCategory,
    orderedIds: string[],
  ): Promise<void>
  deleteMedia(mediaId: string): Promise<void>
}

export interface CustomerDisplayStorageAdapter {
  upload(params: {
    userId: string
    storeId: string
    category: CustomerDisplayMediaCategory
    bytes: Uint8Array
    contentType: SupportedCustomerDisplayMediaMime
  }): Promise<{ key: string; sha256: string }>
  delete(key: string): Promise<void>
}

function toPublicItem(r: CustomerDisplayMediaRecord): CustomerDisplayMediaPublicItem {
  return {
    id: r.id,
    category: r.category,
    fileName: r.fileName,
    mimeType: r.mimeType,
    extension: r.extension,
    sizeBytes: r.sizeBytes,
    sha256: r.sha256,
    sortOrder: r.sortOrder,
  }
}

function sanitizeFileName(raw: string | undefined, fallbackExt: string): string {
  const base = (raw ?? '')
    .replace(/[\x00-\x1f\x7f/\\]/g, '')
    .trim()
    .slice(0, 120)
  return base.length > 0 ? base : `file.${fallbackExt}`
}

function mimeToExtension(mime: SupportedCustomerDisplayMediaMime): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg'
    case 'image/webp':
      return 'webp'
    case 'video/mp4':
      return 'mp4'
    default:
      return 'png'
  }
}

async function assertStoreOwnership(
  repo: CustomerDisplayRepository,
  userId: string,
  storeId: string,
): Promise<void> {
  const owned = await repo.isStoreOwnedByUser(storeId, userId)
  if (!owned) {
    throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
  }
}

export async function getCustomerDisplayForUser(
  repo: CustomerDisplayRepository,
  userId: string,
  storeId: string,
): Promise<CustomerDisplayPayload> {
  await assertStoreOwnership(repo, userId, storeId)
  const [settings, allMedia] = await Promise.all([
    repo.getSettings(storeId),
    repo.listMedia(storeId),
  ])

  const media = allMedia
    .filter(m => m.category === 'media')
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(toPublicItem)
  const acceptance = allMedia
    .filter(m => m.category === 'acceptance')
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(toPublicItem)
  const suspended = allMedia
    .filter(m => m.category === 'suspended')
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, CUSTOMER_DISPLAY_LIMITS.maxSuspendedCount)
    .map(toPublicItem)

  return {
    slideshowIntervalSeconds: settings?.slideshowIntervalSeconds ?? 8,
    slideshowMuted: settings?.slideshowMuted ?? true,
    completionAutoReturnSeconds: settings?.completionAutoReturnSeconds ?? 0,
    version: settings?.version ?? 1,
    media,
    acceptance,
    suspended,
  }
}

export async function updateCustomerDisplaySettingsForUser(
  repo: CustomerDisplayRepository,
  userId: string,
  storeId: string,
  input: {
    slideshowIntervalSeconds: number
    slideshowMuted: boolean
    completionAutoReturnSeconds: number
    mediaOrder?: string[]
    acceptanceOrder?: string[]
  },
): Promise<CustomerDisplayPayload> {
  await assertStoreOwnership(repo, userId, storeId)

  if (input.mediaOrder || input.acceptanceOrder) {
    const existing = await repo.listMedia(storeId)
    if (input.mediaOrder) {
      const validIds = new Set(existing.filter(m => m.category === 'media').map(m => m.id))
      for (const id of input.mediaOrder) {
        if (!validIds.has(id)) {
          throw new ServiceError('VALIDATION_ERROR', '並び替え対象に不正な待機メディア ID が含まれています。')
        }
      }
      await repo.updateMediaSortOrders(storeId, 'media', input.mediaOrder)
    }
    if (input.acceptanceOrder) {
      const validIds = new Set(existing.filter(m => m.category === 'acceptance').map(m => m.id))
      for (const id of input.acceptanceOrder) {
        if (!validIds.has(id)) {
          throw new ServiceError('VALIDATION_ERROR', '並び替え対象に不正なアクセプタンス画像 ID が含まれています。')
        }
      }
      await repo.updateMediaSortOrders(storeId, 'acceptance', input.acceptanceOrder)
    }
  }

  await repo.upsertSettings(storeId, userId, {
    slideshowIntervalSeconds: input.slideshowIntervalSeconds,
    slideshowMuted: input.slideshowMuted,
    completionAutoReturnSeconds: input.completionAutoReturnSeconds,
  })

  return getCustomerDisplayForUser(repo, userId, storeId)
}

export async function uploadCustomerDisplayMediaForUser(
  repo: CustomerDisplayRepository,
  storage: CustomerDisplayStorageAdapter,
  params: {
    userId: string
    storeId: string
    category: CustomerDisplayMediaCategory
    fileName?: string
    bytes: Uint8Array
    declaredMime?: string
  },
): Promise<CustomerDisplayMediaRecord> {
  await assertStoreOwnership(repo, params.userId, params.storeId)

  if (!params.bytes || params.bytes.byteLength === 0) {
    throw new ServiceError('VALIDATION_ERROR', 'ファイルを選択してください。')
  }

  const detectedMime = detectCustomerDisplayMediaMimeFromMagicBytes(params.bytes, params.category)
  if (!detectedMime) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      params.category === 'media'
        ? 'PNG / JPEG / WebP 画像または MP4 動画を指定してください。'
        : 'PNG / JPEG / WebP 形式の画像を指定してください。',
    )
  }

  if (
    params.declaredMime &&
    params.declaredMime !== 'application/octet-stream' &&
    params.declaredMime !== detectedMime
  ) {
    throw new ServiceError('VALIDATION_ERROR', '申告されたファイル形式と実データが一致しません。')
  }

  const maxBytes =
    detectedMime === 'video/mp4'
      ? CUSTOMER_DISPLAY_LIMITS.maxVideoBytes
      : CUSTOMER_DISPLAY_LIMITS.maxImageBytes
  if (params.bytes.byteLength > maxBytes) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      detectedMime === 'video/mp4'
        ? '動画サイズは 50MB 以下にしてください。'
        : '画像サイズは 10MB 以下にしてください。',
    )
  }

  const existing = await repo.listMedia(params.storeId)
  const sameCategory = existing.filter(m => m.category === params.category)
  if (params.category !== 'suspended') {
    const maxCount =
      params.category === 'media'
        ? CUSTOMER_DISPLAY_LIMITS.maxMediaCount
        : CUSTOMER_DISPLAY_LIMITS.maxAcceptanceCount
    if (sameCategory.length >= maxCount) {
      throw new ServiceError(
        'VALIDATION_ERROR',
        params.category === 'media'
          ? `待機メディアは 1 サークルあたり最大 ${maxCount} 件まで登録できます。`
          : `アクセプタンス画像は 1 サークルあたり最大 ${maxCount} 件まで登録できます。`,
      )
    }
  }

  const uploaded = await storage.upload({
    userId: params.userId,
    storeId: params.storeId,
    category: params.category,
    bytes: params.bytes,
    contentType: detectedMime,
  })

  const ext = mimeToExtension(detectedMime)
  const nextOrder =
    params.category === 'suspended'
      ? 0
      : sameCategory.length > 0
        ? Math.max(...sameCategory.map(m => m.sortOrder)) + 1
        : 0

  const inserted = await repo.insertMedia({
    storeId: params.storeId,
    userId: params.userId,
    category: params.category,
    fileName: sanitizeFileName(params.fileName, ext),
    mimeType: detectedMime,
    extension: ext,
    sizeBytes: params.bytes.byteLength,
    storageKey: uploaded.key,
    sha256: uploaded.sha256,
    sortOrder: nextOrder,
  })

  // suspended（休止中画像）は新規保存成功後に旧画像を安全に削除（上書き置換・失敗時保護）
  if (params.category === 'suspended' && sameCategory.length > 0) {
    for (const old of sameCategory) {
      await repo.deleteMedia(old.id)
      await storage.delete(old.storageKey).catch(() => {})
    }
  }

  return inserted
}

export async function deleteCustomerDisplayMediaForUser(
  repo: CustomerDisplayRepository,
  storage: CustomerDisplayStorageAdapter,
  userId: string,
  storeId: string,
  mediaId: string,
): Promise<void> {
  await assertStoreOwnership(repo, userId, storeId)
  const target = await repo.findMediaById(mediaId)
  if (!target || target.storeId !== storeId || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象のメディアが見つかりません。')
  }
  await repo.deleteMedia(mediaId)
  await storage.delete(target.storageKey).catch(() => {})
}
