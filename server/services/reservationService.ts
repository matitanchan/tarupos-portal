import { randomUUID } from 'node:crypto'
import { ServiceError } from './errors'
import {
  MAX_RESERVATION_QTY_PER_SKU,
  MAX_RESERVATION_TOTAL_QTY,
  MAX_RESERVATIONS_PER_STORE,
  generatePickupCode,
  generateReservationCode,
} from './reservationCode'

export type ReservationStatus = 'pending' | 'fulfilled'

export interface ReservationItemRecord {
  id: string
  itemId: string
  itemName: string
  quantity: number
  sortOrder: number
}

export interface ReservationRecord {
  id: string
  userId: string
  storeId: string
  eventId: string
  reservationCode: string
  pickupCode: string
  customerName: string
  status: ReservationStatus
  fulfilledAt: string | null
  fulfilledTransactionId: string | null
  items: ReservationItemRecord[]
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface ReservationRepository {
  countActiveByStore(userId: string, storeId: string): Promise<number>
  findEventOwned(userId: string, storeId: string, eventId: string): Promise<{ id: string; storeId: string } | null>
  findOwnedItems(userId: string, itemIds: string[]): Promise<Array<{ id: string; name: string }>>
  existsByCode(code: string): Promise<boolean>
  existsByPickupCode(code: string): Promise<boolean>
  insertReservation(record: ReservationRecord): Promise<ReservationRecord>
  findByIdOwned(userId: string, storeId: string, reservationId: string): Promise<ReservationRecord | null>
  updateReservation(record: ReservationRecord): Promise<ReservationRecord>
  listActiveByStore(userId: string, storeId: string, eventId?: string): Promise<ReservationRecord[]>
  softDeleteOwned(userId: string, storeId: string, reservationId: string): Promise<boolean>
  fulfillOwned(params: {
    userId: string
    storeId: string
    reservationId: string
    reservationCode: string
    fulfilledAt: string
    transactionId?: string | null
  }): Promise<boolean>
}

export interface ReservationItemInput {
  itemId: string
  quantity: number
}

function validateReservationItemsLimits(items: ReservationItemInput[]): void {
  if (items.length === 0) {
    throw new ServiceError('VALIDATION_ERROR', '取り置き商品を 1 点以上選択してください。')
  }
  const seen = new Set<string>()
  let total = 0
  for (const item of items) {
    if (seen.has(item.itemId)) {
      throw new ServiceError('VALIDATION_ERROR', '同じ商品が重複して指定されています。')
    }
    seen.add(item.itemId)
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_RESERVATION_QTY_PER_SKU) {
      throw new ServiceError(
        'VALIDATION_ERROR',
        `1 SKU あたりの個数は 1〜${MAX_RESERVATION_QTY_PER_SKU} の整数で指定してください。`,
      )
    }
    total += item.quantity
  }
  if (total > MAX_RESERVATION_TOTAL_QTY) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      `取り置き商品の合計個数は ${MAX_RESERVATION_TOTAL_QTY} 個以下にしてください（1,000 個以上は不可）。`,
    )
  }
}

async function allocateUniqueReservationCode(repo: ReservationRepository): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generateReservationCode()
    if (!(await repo.existsByCode(candidate))) {
      return candidate
    }
  }
  throw new ServiceError('CONFLICT', '取り置きバーコード番号の採番に失敗しました。もう一度お試しください。')
}

async function allocateUniquePickupCode(
  repo: ReservationRepository,
  reservationCode: string,
): Promise<string> {
  const reservedRandomBody = reservationCode.slice(4, 16)
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generatePickupCode()
    if (candidate.slice(4, 16) === reservedRandomBody) continue
    if (!(await repo.existsByPickupCode(candidate))) {
      return candidate
    }
  }
  throw new ServiceError('CONFLICT', '受け取り用バーコード番号の採番に失敗しました。もう一度お試しください。')
}

export async function createReservationForUser(
  repo: ReservationRepository,
  userId: string,
  storeId: string,
  input: {
    eventId: string
    customerName: string
    items: ReservationItemInput[]
  },
): Promise<ReservationRecord> {
  validateReservationItemsLimits(input.items)

  const currentCount = await repo.countActiveByStore(userId, storeId)
  if (currentCount >= MAX_RESERVATIONS_PER_STORE) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      `1 サークルあたりの取り置き上限（${MAX_RESERVATIONS_PER_STORE} 件）に達しています。`,
    )
  }

  const event = await repo.findEventOwned(userId, storeId, input.eventId)
  if (!event) {
    throw new ServiceError('NOT_FOUND', '指定されたイベントが見つからないか、このサークルに属していません。')
  }

  const itemIds = input.items.map(i => i.itemId)
  const ownedItems = await repo.findOwnedItems(userId, itemIds)
  const itemNameMap = new Map(ownedItems.map(i => [i.id, i.name]))
  for (const id of itemIds) {
    if (!itemNameMap.has(id)) {
      throw new ServiceError('NOT_FOUND', '指定された商品が見つからないか、アクセス権がありません。')
    }
  }

  const reservationCode = await allocateUniqueReservationCode(repo)
  const pickupCode = await allocateUniquePickupCode(repo, reservationCode)
  const now = new Date().toISOString()

  const record: ReservationRecord = {
    id: randomUUID(),
    userId,
    storeId,
    eventId: input.eventId,
    reservationCode,
    pickupCode,
    customerName: input.customerName.trim(),
    status: 'pending',
    fulfilledAt: null,
    fulfilledTransactionId: null,
    items: input.items.map((item, idx) => ({
      id: randomUUID(),
      itemId: item.itemId,
      itemName: itemNameMap.get(item.itemId) ?? '',
      quantity: item.quantity,
      sortOrder: idx,
    })),
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }

  return await repo.insertReservation(record)
}

export async function updateReservationForUser(
  repo: ReservationRepository,
  userId: string,
  storeId: string,
  reservationId: string,
  input: {
    eventId?: string
    customerName?: string
    items?: ReservationItemInput[]
    status?: ReservationStatus
  },
): Promise<ReservationRecord> {
  const existing = await repo.findByIdOwned(userId, storeId, reservationId)
  if (!existing) {
    throw new ServiceError('NOT_FOUND', '対象の取り置き情報が見つかりません。')
  }

  let nextEventId = existing.eventId
  if (input.eventId !== undefined && input.eventId !== existing.eventId) {
    const event = await repo.findEventOwned(userId, storeId, input.eventId)
    if (!event) {
      throw new ServiceError('NOT_FOUND', '指定されたイベントが見つからないか、このサークルに属していません。')
    }
    nextEventId = input.eventId
  }

  let nextItems = existing.items
  if (input.items !== undefined) {
    validateReservationItemsLimits(input.items)
    const itemIds = input.items.map(i => i.itemId)
    const ownedItems = await repo.findOwnedItems(userId, itemIds)
    const itemNameMap = new Map(ownedItems.map(i => [i.id, i.name]))
    for (const id of itemIds) {
      if (!itemNameMap.has(id)) {
        throw new ServiceError('NOT_FOUND', '指定された商品が見つからないか、アクセス権がありません。')
      }
    }
    nextItems = input.items.map((item, idx) => ({
      id: randomUUID(),
      itemId: item.itemId,
      itemName: itemNameMap.get(item.itemId) ?? '',
      quantity: item.quantity,
      sortOrder: idx,
    }))
  }

  const nextStatus = input.status ?? existing.status
  const now = new Date().toISOString()

  const updated: ReservationRecord = {
    ...existing,
    eventId: nextEventId,
    customerName: input.customerName !== undefined ? input.customerName.trim() : existing.customerName,
    status: nextStatus,
    fulfilledAt: nextStatus === 'pending' ? null : (existing.fulfilledAt ?? now),
    fulfilledTransactionId: nextStatus === 'pending' ? null : existing.fulfilledTransactionId,
    items: nextItems,
    version: existing.version + 1,
    updatedAt: now,
  }

  return await repo.updateReservation(updated)
}

export async function listReservationsForUser(
  repo: ReservationRepository,
  userId: string,
  storeId: string,
  eventId?: string,
): Promise<ReservationRecord[]> {
  return await repo.listActiveByStore(userId, storeId, eventId)
}

export async function deleteReservationForUser(
  repo: ReservationRepository,
  userId: string,
  storeId: string,
  reservationId: string,
): Promise<void> {
  const deleted = await repo.softDeleteOwned(userId, storeId, reservationId)
  if (!deleted) {
    throw new ServiceError('NOT_FOUND', '対象の取り置き情報が見つかりません。')
  }
}

export async function fulfillReservationsForUser(
  repo: ReservationRepository,
  userId: string,
  storeId: string,
  fulfillments: Array<{
    reservationId: string
    reservationCode: string
    fulfilledAt: string
    transactionId?: string | null
  }>,
): Promise<{ updatedCount: number }> {
  let updatedCount = 0
  for (const entry of fulfillments) {
    const ok = await repo.fulfillOwned({
      userId,
      storeId,
      reservationId: entry.reservationId,
      reservationCode: entry.reservationCode,
      fulfilledAt: entry.fulfilledAt,
      transactionId: entry.transactionId ?? null,
    })
    if (ok) updatedCount++
  }
  return { updatedCount }
}
