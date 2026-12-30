import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { getDb } from './index'
import { events, items, reservationItems, reservations } from './schema'
import type {
  ReservationItemRecord,
  ReservationRecord,
  ReservationRepository,
  ReservationStatus,
} from '../services/reservationService'

function toIso(d: Date | string | null | undefined): string | null {
  if (!d) return null
  return d instanceof Date ? d.toISOString() : d
}

function mapRow(
  row: typeof reservations.$inferSelect,
  rowItems: ReservationItemRecord[],
): ReservationRecord {
  return {
    id: row.id,
    userId: row.userId,
    storeId: row.storeId,
    eventId: row.eventId,
    reservationCode: row.reservationCode,
    pickupCode: row.pickupCode,
    customerName: row.customerName,
    status: row.status === 'fulfilled' ? 'fulfilled' : 'pending',
    fulfilledAt: toIso(row.fulfilledAt),
    fulfilledTransactionId: row.fulfilledTransactionId ?? null,
    items: rowItems,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: toIso(row.deletedAt),
  }
}

async function loadItemsByReservationIds(
  reservationIds: string[],
): Promise<Map<string, ReservationItemRecord[]>> {
  const map = new Map<string, ReservationItemRecord[]>()
  if (reservationIds.length === 0) return map

  const db = getDb()
  const rows = await db
    .select({
      id: reservationItems.id,
      reservationId: reservationItems.reservationId,
      itemId: reservationItems.itemId,
      itemName: items.name,
      quantity: reservationItems.quantity,
      sortOrder: reservationItems.sortOrder,
    })
    .from(reservationItems)
    .leftJoin(items, eq(reservationItems.itemId, items.id))
    .where(inArray(reservationItems.reservationId, reservationIds))
    .orderBy(asc(reservationItems.sortOrder))

  for (const r of rows) {
    const list = map.get(r.reservationId) ?? []
    list.push({
      id: r.id,
      itemId: r.itemId,
      itemName: r.itemName ?? '(削除済み商品)',
      quantity: r.quantity,
      sortOrder: r.sortOrder,
    })
    map.set(r.reservationId, list)
  }
  return map
}

export function createDrizzleReservationRepository(): ReservationRepository {
  const db = getDb()

  return {
    async countActiveByStore(userId, storeId) {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(reservations)
        .where(
          and(
            eq(reservations.userId, userId),
            eq(reservations.storeId, storeId),
            isNull(reservations.deletedAt),
          ),
        )
      return row?.count ?? 0
    },

    async findEventOwned(userId, storeId, eventId) {
      const [row] = await db
        .select({ id: events.id, storeId: events.storeId })
        .from(events)
        .where(
          and(
            eq(events.id, eventId),
            eq(events.userId, userId),
            eq(events.storeId, storeId),
            isNull(events.deletedAt),
          ),
        )
        .limit(1)
      return row ?? null
    },

    async findOwnedItems(userId, itemIds) {
      if (itemIds.length === 0) return []
      return await db
        .select({ id: items.id, name: items.name })
        .from(items)
        .where(
          and(
            eq(items.userId, userId),
            inArray(items.id, itemIds),
            isNull(items.deletedAt),
          ),
        )
    },

    async existsByCode(code) {
      const [row] = await db
        .select({ id: reservations.id })
        .from(reservations)
        .where(eq(reservations.reservationCode, code))
        .limit(1)
      return Boolean(row)
    },

    async existsByPickupCode(code) {
      const [row] = await db
        .select({ id: reservations.id })
        .from(reservations)
        .where(eq(reservations.pickupCode, code))
        .limit(1)
      return Boolean(row)
    },

    async insertReservation(record) {
      return await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(reservations)
          .values({
            id: record.id,
            userId: record.userId,
            storeId: record.storeId,
            eventId: record.eventId,
            reservationCode: record.reservationCode,
            pickupCode: record.pickupCode,
            customerName: record.customerName,
            status: record.status,
            fulfilledAt: record.fulfilledAt ? new Date(record.fulfilledAt) : null,
            fulfilledTransactionId: record.fulfilledTransactionId,
            version: record.version,
            createdAt: new Date(record.createdAt),
            updatedAt: new Date(record.updatedAt),
            deletedAt: null,
          })
          .returning()

        if (record.items.length > 0) {
          await tx.insert(reservationItems).values(
            record.items.map(i => ({
              id: i.id,
              reservationId: record.id,
              itemId: i.itemId,
              quantity: i.quantity,
              sortOrder: i.sortOrder,
            })),
          )
        }

        return mapRow(inserted!, record.items)
      })
    },

    async findByIdOwned(userId, storeId, reservationId) {
      const [row] = await db
        .select()
        .from(reservations)
        .where(
          and(
            eq(reservations.id, reservationId),
            eq(reservations.userId, userId),
            eq(reservations.storeId, storeId),
            isNull(reservations.deletedAt),
          ),
        )
        .limit(1)
      if (!row) return null
      const itemsMap = await loadItemsByReservationIds([row.id])
      return mapRow(row, itemsMap.get(row.id) ?? [])
    },

    async updateReservation(record) {
      return await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(reservations)
          .set({
            eventId: record.eventId,
            customerName: record.customerName,
            status: record.status as ReservationStatus,
            fulfilledAt: record.fulfilledAt ? new Date(record.fulfilledAt) : null,
            fulfilledTransactionId: record.fulfilledTransactionId,
            version: record.version,
            updatedAt: new Date(record.updatedAt),
          })
          .where(
            and(
              eq(reservations.id, record.id),
              eq(reservations.userId, record.userId),
              eq(reservations.storeId, record.storeId),
            ),
          )
          .returning()

        await tx
          .delete(reservationItems)
          .where(eq(reservationItems.reservationId, record.id))
        if (record.items.length > 0) {
          await tx.insert(reservationItems).values(
            record.items.map(i => ({
              id: i.id,
              reservationId: record.id,
              itemId: i.itemId,
              quantity: i.quantity,
              sortOrder: i.sortOrder,
            })),
          )
        }

        return mapRow(updated!, record.items)
      })
    },

    async listActiveByStore(userId, storeId, eventId) {
      const conditions = [
        eq(reservations.userId, userId),
        eq(reservations.storeId, storeId),
        isNull(reservations.deletedAt),
      ]
      if (eventId) {
        conditions.push(eq(reservations.eventId, eventId))
      }
      const rows = await db
        .select()
        .from(reservations)
        .where(and(...conditions))
        .orderBy(desc(reservations.createdAt))

      const itemsMap = await loadItemsByReservationIds(rows.map(r => r.id))
      return rows.map(r => mapRow(r, itemsMap.get(r.id) ?? []))
    },

    async softDeleteOwned(userId, storeId, reservationId) {
      const now = new Date()
      const updated = await db
        .update(reservations)
        .set({
          deletedAt: now,
          updatedAt: now,
          version: sql`${reservations.version} + 1`,
        })
        .where(
          and(
            eq(reservations.id, reservationId),
            eq(reservations.userId, userId),
            eq(reservations.storeId, storeId),
            isNull(reservations.deletedAt),
          ),
        )
        .returning({ id: reservations.id })
      return updated.length > 0
    },

    async fulfillOwned({
      userId,
      storeId,
      reservationId,
      reservationCode,
      fulfilledAt,
      transactionId,
    }) {
      const [existing] = await db
        .select({ id: reservations.id, status: reservations.status })
        .from(reservations)
        .where(
          and(
            eq(reservations.id, reservationId),
            eq(reservations.userId, userId),
            eq(reservations.storeId, storeId),
            eq(reservations.reservationCode, reservationCode),
            isNull(reservations.deletedAt),
          ),
        )
        .limit(1)
      if (!existing) return false
      if (existing.status === 'fulfilled') return true

      await db
        .update(reservations)
        .set({
          status: 'fulfilled',
          fulfilledAt: new Date(fulfilledAt),
          fulfilledTransactionId: transactionId ?? null,
          updatedAt: new Date(),
          version: sql`${reservations.version} + 1`,
        })
        .where(eq(reservations.id, existing.id))
      return true
    },
  }
}
