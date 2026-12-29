import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'
import type {
  OnboardingRepository,
  OnboardingUserRecord,
} from '../services/onboardingService'
import type {
  EventRecord,
  StoreEventRepository,
  StoreRecord,
} from '../services/storeEventService'
import type {
  PosTerminalRecord,
  TerminalRepository,
} from '../services/terminalService'

let pool: Pool | null = null

export function getDbPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString:
        process.env.DATABASE_URL || 'postgres://tarupos:tarupos_dev_password@localhost:5432/tarupos',
    })
  }
  return pool
}

export function getDb() {
  return drizzle(getDbPool(), { schema })
}

function toIso(d: Date | string | null | undefined): string | null {
  if (!d) return null
  return d instanceof Date ? d.toISOString() : d
}

function mapStoreRow(row: typeof schema.stores.$inferSelect): StoreRecord {
  return {
    id: row.id,
    userId: row.userId,
    storeName: row.storeName,
    description: row.description ?? null,
    receiptImageKey: row.receiptImageKey ?? null,
    receiptImageSha256: row.receiptImageSha256 ?? null,
    website: row.website ?? null,
    mailAddr: row.mailAddr ?? null,
    headerMessage: row.headerMessage ?? null,
    footerMessage: row.footerMessage ?? null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: toIso(row.deletedAt),
  }
}

function mapEventRow(row: typeof schema.events.$inferSelect): EventRecord {
  return {
    id: row.id,
    userId: row.userId,
    storeId: row.storeId,
    eventName: row.eventName,
    eventShopName: row.eventShopName ?? null,
    eventLocation: row.eventLocation ?? null,
    eventDate: row.eventDate ?? null,
    status: (row.status as EventRecord['status']) || 'scheduled',
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: toIso(row.deletedAt),
  }
}

function mapTerminalRow(row: typeof schema.posTerminals.$inferSelect): PosTerminalRecord {
  return {
    id: row.id,
    userId: row.userId,
    deviceUid: row.deviceUid,
    registerId: row.registerId,
    terminalName: row.terminalName ?? null,
    currentStoreId: row.currentStoreId ?? null,
    currentEventId: row.currentEventId ?? null,
    lastSyncedAt: toIso(row.lastSyncedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: toIso(row.deletedAt),
  }
}

export function createDrizzleTerminalRepository(): TerminalRepository {
  const db = getDb()
  return {
    async findByUserAndDeviceUid(userId, deviceUid) {
      const rows = await db
        .select()
        .from(schema.posTerminals)
        .where(
          and(
            eq(schema.posTerminals.userId, userId),
            eq(schema.posTerminals.deviceUid, deviceUid),
          ),
        )
        .limit(1)
      return rows[0] ? mapTerminalRow(rows[0]) : null
    },
    async allocateNextRegisterId(userId) {
      const result = await db
        .insert(schema.userRegisterCounters)
        .values({ userId, lastRegisterNumber: 1 })
        .onConflictDoUpdate({
          target: schema.userRegisterCounters.userId,
          set: {
            lastRegisterNumber: sql`${schema.userRegisterCounters.lastRegisterNumber} + 1`,
          },
        })
        .returning({ next: schema.userRegisterCounters.lastRegisterNumber })
      return result[0]!.next
    },
    async insertTerminal(record) {
      const rows = await db
        .insert(schema.posTerminals)
        .values({
          id: record.id,
          userId: record.userId,
          deviceUid: record.deviceUid,
          registerId: record.registerId,
          terminalName: record.terminalName,
          currentStoreId: record.currentStoreId,
          currentEventId: record.currentEventId,
          lastSyncedAt: record.lastSyncedAt ? new Date(record.lastSyncedAt) : null,
          createdAt: new Date(record.createdAt),
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .returning()
      return mapTerminalRow(rows[0]!)
    },
    async updateTerminal(record) {
      const rows = await db
        .update(schema.posTerminals)
        .set({
          terminalName: record.terminalName,
          currentStoreId: record.currentStoreId,
          currentEventId: record.currentEventId,
          lastSyncedAt: record.lastSyncedAt ? new Date(record.lastSyncedAt) : null,
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .where(eq(schema.posTerminals.id, record.id))
        .returning()
      return mapTerminalRow(rows[0]!)
    },
    async listActiveByUser(userId) {
      const rows = await db
        .select()
        .from(schema.posTerminals)
        .where(
          and(
            eq(schema.posTerminals.userId, userId),
            isNull(schema.posTerminals.deletedAt),
          ),
        )
        .orderBy(asc(schema.posTerminals.registerId))
      return rows.map(mapTerminalRow)
    },
    async softDelete(id, userId) {
      const now = new Date()
      await db
        .update(schema.posTerminals)
        .set({ deletedAt: now, updatedAt: now })
        .where(and(eq(schema.posTerminals.id, id), eq(schema.posTerminals.userId, userId)))
    },
  }
}

export function createDrizzleStoreEventRepository(): StoreEventRepository {
  const db = getDb()
  return {
    async insertStore(store) {
      const rows = await db
        .insert(schema.stores)
        .values({
          id: store.id,
          userId: store.userId,
          storeName: store.storeName,
          description: store.description,
          receiptImageKey: store.receiptImageKey,
          receiptImageSha256: store.receiptImageSha256,
          website: store.website,
          mailAddr: store.mailAddr,
          headerMessage: store.headerMessage,
          footerMessage: store.footerMessage,
          version: store.version,
          createdAt: new Date(store.createdAt),
          updatedAt: new Date(store.updatedAt),
          deletedAt: store.deletedAt ? new Date(store.deletedAt) : null,
        })
        .returning()
      return mapStoreRow(rows[0]!)
    },
    async findStoreById(id) {
      const rows = await db.select().from(schema.stores).where(eq(schema.stores.id, id)).limit(1)
      return rows[0] ? mapStoreRow(rows[0]) : null
    },
    async updateStore(store) {
      const rows = await db
        .update(schema.stores)
        .set({
          storeName: store.storeName,
          description: store.description,
          receiptImageKey: store.receiptImageKey,
          receiptImageSha256: store.receiptImageSha256,
          website: store.website,
          mailAddr: store.mailAddr,
          headerMessage: store.headerMessage,
          footerMessage: store.footerMessage,
          version: store.version,
          updatedAt: new Date(store.updatedAt),
          deletedAt: store.deletedAt ? new Date(store.deletedAt) : null,
        })
        .where(eq(schema.stores.id, store.id))
        .returning()
      return mapStoreRow(rows[0]!)
    },
    async listActiveStoresByUser(userId) {
      const rows = await db
        .select()
        .from(schema.stores)
        .where(and(eq(schema.stores.userId, userId), isNull(schema.stores.deletedAt)))
        .orderBy(asc(schema.stores.createdAt))
      return rows.map(mapStoreRow)
    },
    async insertEvent(event) {
      const rows = await db
        .insert(schema.events)
        .values({
          id: event.id,
          userId: event.userId,
          storeId: event.storeId,
          eventName: event.eventName,
          eventShopName: event.eventShopName,
          eventLocation: event.eventLocation,
          eventDate: event.eventDate,
          status: event.status,
          version: event.version,
          createdAt: new Date(event.createdAt),
          updatedAt: new Date(event.updatedAt),
          deletedAt: event.deletedAt ? new Date(event.deletedAt) : null,
        })
        .returning()
      return mapEventRow(rows[0]!)
    },
    async findEventById(id) {
      const rows = await db.select().from(schema.events).where(eq(schema.events.id, id)).limit(1)
      return rows[0] ? mapEventRow(rows[0]) : null
    },
    async updateEvent(event) {
      const rows = await db
        .update(schema.events)
        .set({
          eventName: event.eventName,
          eventShopName: event.eventShopName,
          eventLocation: event.eventLocation,
          eventDate: event.eventDate,
          status: event.status,
          version: event.version,
          updatedAt: new Date(event.updatedAt),
          deletedAt: event.deletedAt ? new Date(event.deletedAt) : null,
        })
        .where(eq(schema.events.id, event.id))
        .returning()
      return mapEventRow(rows[0]!)
    },
    async listActiveEventsByUser(userId) {
      const rows = await db
        .select()
        .from(schema.events)
        .where(and(eq(schema.events.userId, userId), isNull(schema.events.deletedAt)))
        .orderBy(asc(schema.events.createdAt))
      return rows.map(mapEventRow)
    },
    async listActiveEventsByStore(userId, storeId) {
      const rows = await db
        .select()
        .from(schema.events)
        .where(
          and(
            eq(schema.events.userId, userId),
            eq(schema.events.storeId, storeId),
            isNull(schema.events.deletedAt),
          ),
        )
        .orderBy(asc(schema.events.createdAt))
      return rows.map(mapEventRow)
    },
  }
}

export function createDrizzleOnboardingRepository(): OnboardingRepository {
  const db = getDb()
  return {
    async findUserByEmail(normalizedEmail) {
      const rows = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.email, normalizedEmail))
        .limit(1)
      if (!rows[0]) return null
      const pkRows = await db
        .select({ id: schema.passkey.id })
        .from(schema.passkey)
        .where(eq(schema.passkey.userId, rows[0].id))
        .limit(1)
      return {
        id: rows[0].id,
        email: rows[0].email,
        name: rows[0].name,
        passkeyRegistered: pkRows.length > 0,
        createdAt: rows[0].createdAt.toISOString(),
      }
    },
    async deleteProvisionalUser(userId) {
      await db.delete(schema.users).where(eq(schema.users.id, userId))
    },
    async createProvisionalUser({ user, pending }) {
      await db.transaction(async (tx) => {
        await tx.insert(schema.users).values({
          id: user.id,
          name: user.name,
          email: user.email,
          emailVerified: false,
          createdAt: new Date(user.createdAt),
          updatedAt: new Date(user.createdAt),
        })
        await tx.insert(schema.pendingRegistrations).values({
          userId: pending.userId,
          circleName: pending.circleName,
          email: pending.email,
          adminName: pending.adminName,
          expiresAt: new Date(pending.expiresAt),
        })
      })
      return { user: user as OnboardingUserRecord, pending }
    },
    async findPendingByUserId(userId) {
      const rows = await db
        .select()
        .from(schema.pendingRegistrations)
        .where(eq(schema.pendingRegistrations.userId, userId))
        .limit(1)
      if (!rows[0]) return null
      return {
        userId: rows[0].userId,
        circleName: rows[0].circleName,
        email: rows[0].email,
        adminName: rows[0].adminName,
        expiresAt: rows[0].expiresAt.toISOString(),
      }
    },
    async completeRegistration({ userId, passkeyId, initialStore }) {
      const userRows = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, userId))
        .limit(1)
      const userRow = userRows[0]!
      await db.transaction(async (tx) => {
        await tx
          .insert(schema.passkeyMeta)
          .values({
            passkeyId,
            userId,
            role: 'admin',
            label: `${userRow.name}のパスキー`,
          })
          .onConflictDoNothing()
        await tx.insert(schema.stores).values({
          id: initialStore.id,
          userId: initialStore.userId,
          storeName: initialStore.storeName,
          mailAddr: initialStore.mailAddr,
          version: initialStore.version,
          createdAt: new Date(initialStore.createdAt),
          updatedAt: new Date(initialStore.updatedAt),
        })
        await tx
          .delete(schema.pendingRegistrations)
          .where(eq(schema.pendingRegistrations.userId, userId))
      })
      return {
        user: {
          id: userRow.id,
          email: userRow.email,
          name: userRow.name,
          passkeyRegistered: true,
          createdAt: userRow.createdAt.toISOString(),
        },
        initialStore,
      }
    },
  }
}
