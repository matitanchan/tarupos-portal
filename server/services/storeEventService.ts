import { randomUUID } from 'node:crypto'
import { ServiceError } from './errors'

export const MAX_STORES_PER_USER = 50
export const MAX_EVENTS_PER_USER = 200

export interface StoreRecord {
  id: string
  userId: string
  storeName: string
  description: string | null
  receiptImageKey: string | null
  receiptImageSha256: string | null
  website: string | null
  mailAddr: string | null
  headerMessage: string | null
  footerMessage: string | null
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface EventRecord {
  id: string
  userId: string
  storeId: string
  eventName: string
  eventShopName: string | null
  eventLocation: string | null
  eventDate: string | null
  status: 'scheduled' | 'active' | 'ended'
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface CreateStoreInput {
  storeName: string
  description?: string | null
  website?: string | null
  mailAddr?: string | null
  headerMessage?: string | null
  footerMessage?: string | null
}

export interface UpdateStoreInput {
  storeName?: string
  description?: string | null
  website?: string | null
  mailAddr?: string | null
  headerMessage?: string | null
  footerMessage?: string | null
  expectedVersion?: number
}

export interface CreateEventInput {
  eventName: string
  eventShopName?: string | null
  eventLocation?: string | null
  eventDate?: string | null
  status?: 'scheduled' | 'active' | 'ended'
}

export interface UpdateEventInput {
  eventName?: string
  eventShopName?: string | null
  eventLocation?: string | null
  eventDate?: string | null
  status?: 'scheduled' | 'active' | 'ended'
  expectedVersion?: number
}

export interface StoreEventRepository {
  insertStore(store: StoreRecord): Promise<StoreRecord>
  findStoreById(id: string): Promise<StoreRecord | null>
  updateStore(store: StoreRecord): Promise<StoreRecord>
  listActiveStoresByUser(userId: string): Promise<StoreRecord[]>

  insertEvent(event: EventRecord): Promise<EventRecord>
  findEventById(id: string): Promise<EventRecord | null>
  updateEvent(event: EventRecord): Promise<EventRecord>
  listActiveEventsByUser(userId: string): Promise<EventRecord[]>
  listActiveEventsByStore(userId: string, storeId: string): Promise<EventRecord[]>
}

export function createInMemoryStoreEventRepository(): StoreEventRepository {
  const stores = new Map<string, StoreRecord>()
  const events = new Map<string, EventRecord>()

  return {
    async insertStore(store) {
      stores.set(store.id, { ...store })
      return { ...store }
    },
    async findStoreById(id) {
      const found = stores.get(id)
      return found ? { ...found } : null
    },
    async updateStore(store) {
      stores.set(store.id, { ...store })
      return { ...store }
    },
    async listActiveStoresByUser(userId) {
      return [...stores.values()]
        .filter(s => s.userId === userId && s.deletedAt === null)
        .map(s => ({ ...s }))
    },
    async insertEvent(event) {
      events.set(event.id, { ...event })
      return { ...event }
    },
    async findEventById(id) {
      const found = events.get(id)
      return found ? { ...found } : null
    },
    async updateEvent(event) {
      events.set(event.id, { ...event })
      return { ...event }
    },
    async listActiveEventsByUser(userId) {
      return [...events.values()]
        .filter(e => e.userId === userId && e.deletedAt === null)
        .map(e => ({ ...e }))
    },
    async listActiveEventsByStore(userId, storeId) {
      return [...events.values()]
        .filter(e => e.userId === userId && e.storeId === storeId && e.deletedAt === null)
        .map(e => ({ ...e }))
    },
  }
}

export async function createStoreForUser(
  repo: StoreEventRepository,
  userId: string,
  input: CreateStoreInput,
): Promise<StoreRecord> {
  const storeName = input.storeName.trim()
  if (!storeName) {
    throw new ServiceError('VALIDATION_ERROR', '店舗名 / サークル名は必須です。')
  }
  const activeStores = await repo.listActiveStoresByUser(userId)
  if (activeStores.length >= MAX_STORES_PER_USER) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      `1 アカウントあたり登録できるサークル（店舗）の上限（${MAX_STORES_PER_USER} 件）に達しています。`,
    )
  }
  const now = new Date().toISOString()
  return repo.insertStore({
    id: randomUUID(),
    userId,
    storeName,
    description: input.description?.trim() || null,
    receiptImageKey: null,
    receiptImageSha256: null,
    website: input.website?.trim() || null,
    mailAddr: input.mailAddr?.trim() || null,
    headerMessage: input.headerMessage?.trim() || null,
    footerMessage: input.footerMessage?.trim() || null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  })
}

async function requireOwnedActiveStore(
  repo: StoreEventRepository,
  userId: string,
  storeId: string,
): Promise<StoreRecord> {
  const store = await repo.findStoreById(storeId)
  if (!store || store.deletedAt !== null || store.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
  }
  return store
}

export async function updateStoreForUser(
  repo: StoreEventRepository,
  userId: string,
  storeId: string,
  input: UpdateStoreInput,
): Promise<StoreRecord> {
  const store = await requireOwnedActiveStore(repo, userId, storeId)
  if (input.expectedVersion !== undefined && store.version !== input.expectedVersion) {
    throw new ServiceError('CONFLICT', '別の場所で更新されています。最新データを再取得してください。')
  }
  const nextName = input.storeName !== undefined ? input.storeName.trim() : store.storeName
  if (!nextName) {
    throw new ServiceError('VALIDATION_ERROR', '店舗名 / サークル名は必須です。')
  }

  return repo.updateStore({
    ...store,
    storeName: nextName,
    description: input.description !== undefined ? (input.description?.trim() || null) : store.description,
    website: input.website !== undefined ? (input.website?.trim() || null) : store.website,
    mailAddr: input.mailAddr !== undefined ? (input.mailAddr?.trim() || null) : store.mailAddr,
    headerMessage:
      input.headerMessage !== undefined ? (input.headerMessage?.trim() || null) : store.headerMessage,
    footerMessage:
      input.footerMessage !== undefined ? (input.footerMessage?.trim() || null) : store.footerMessage,
    version: store.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function updateStoreReceiptImageForUser(
  repo: StoreEventRepository,
  userId: string,
  storeId: string,
  image: { receiptImageKey: string | null; receiptImageSha256: string | null },
): Promise<StoreRecord> {
  const store = await requireOwnedActiveStore(repo, userId, storeId)
  return repo.updateStore({
    ...store,
    receiptImageKey: image.receiptImageKey,
    receiptImageSha256: image.receiptImageSha256,
    version: store.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function softDeleteStoreForUser(
  repo: StoreEventRepository,
  userId: string,
  storeId: string,
): Promise<void> {
  const store = await requireOwnedActiveStore(repo, userId, storeId)
  const now = new Date().toISOString()
  await repo.updateStore({
    ...store,
    version: store.version + 1,
    updatedAt: now,
    deletedAt: now,
  })
}

export async function createEventForUser(
  repo: StoreEventRepository,
  userId: string,
  storeId: string,
  input: CreateEventInput,
): Promise<EventRecord> {
  await requireOwnedActiveStore(repo, userId, storeId)
  const eventName = input.eventName.trim()
  if (!eventName) {
    throw new ServiceError('VALIDATION_ERROR', 'イベント名は必須です。')
  }
  const activeEvents = await repo.listActiveEventsByUser(userId)
  if (activeEvents.length >= MAX_EVENTS_PER_USER) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      `1 アカウントあたり登録できるイベントの上限（${MAX_EVENTS_PER_USER} 件）に達しています。`,
    )
  }
  const now = new Date().toISOString()
  return repo.insertEvent({
    id: randomUUID(),
    userId,
    storeId,
    eventName,
    eventShopName: input.eventShopName?.trim() || null,
    eventLocation: input.eventLocation?.trim() || null,
    eventDate: input.eventDate?.trim() || null,
    status: input.status ?? 'scheduled',
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  })
}

export async function updateEventForUser(
  repo: StoreEventRepository,
  userId: string,
  eventId: string,
  input: UpdateEventInput,
): Promise<EventRecord> {
  const event = await repo.findEventById(eventId)
  if (!event || event.deletedAt !== null || event.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象のイベントが見つかりません。')
  }
  if (input.expectedVersion !== undefined && event.version !== input.expectedVersion) {
    throw new ServiceError('CONFLICT', 'イベントが別の場所で更新されています。')
  }
  const nextName = input.eventName !== undefined ? input.eventName.trim() : event.eventName
  if (!nextName) {
    throw new ServiceError('VALIDATION_ERROR', 'イベント名は必須です。')
  }

  return repo.updateEvent({
    ...event,
    eventName: nextName,
    eventShopName:
      input.eventShopName !== undefined ? (input.eventShopName?.trim() || null) : event.eventShopName,
    eventLocation:
      input.eventLocation !== undefined ? (input.eventLocation?.trim() || null) : event.eventLocation,
    eventDate: input.eventDate !== undefined ? (input.eventDate?.trim() || null) : event.eventDate,
    status: input.status ?? event.status,
    version: event.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function softDeleteEventForUser(
  repo: StoreEventRepository,
  userId: string,
  eventId: string,
): Promise<void> {
  const event = await repo.findEventById(eventId)
  if (!event || event.deletedAt !== null || event.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象のイベントが見つかりません。')
  }
  const now = new Date().toISOString()
  await repo.updateEvent({
    ...event,
    version: event.version + 1,
    updatedAt: now,
    deletedAt: now,
  })
}

export async function listBootstrapForUser(
  repo: StoreEventRepository,
  userId: string,
): Promise<{ stores: StoreRecord[]; events: EventRecord[] }> {
  const stores = await repo.listActiveStoresByUser(userId)
  const activeStoreIds = new Set(stores.map(s => s.id))
  const events = (await repo.listActiveEventsByUser(userId)).filter(e =>
    activeStoreIds.has(e.storeId),
  )
  return { stores, events }
}
