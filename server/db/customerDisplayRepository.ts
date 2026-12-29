import { and, asc, eq, isNull } from 'drizzle-orm'
import { getDb } from './index'
import { customerDisplayMedia, customerDisplaySettings, stores } from './schema'
import {
  deleteReceiptImageFromSeaweed,
  uploadCustomerDisplayMediaToSeaweed,
} from '../lib/storage'
import type {
  CustomerDisplayMediaRecord,
  CustomerDisplayRepository,
  CustomerDisplaySettingsRecord,
  CustomerDisplayStorageAdapter,
} from '../services/customerDisplayService'
import type { CustomerDisplayMediaCategory } from '../services/validationSchemas'

export function createDrizzleCustomerDisplayRepository(): CustomerDisplayRepository {
  return {
    async isStoreOwnedByUser(storeId, userId) {
      const db = getDb()
      const rows = await db
        .select({ id: stores.id })
        .from(stores)
        .where(and(eq(stores.id, storeId), eq(stores.userId, userId), isNull(stores.deletedAt)))
        .limit(1)
      return rows.length > 0
    },

    async getSettings(storeId): Promise<CustomerDisplaySettingsRecord | null> {
      const db = getDb()
      const rows = await db
        .select()
        .from(customerDisplaySettings)
        .where(eq(customerDisplaySettings.storeId, storeId))
        .limit(1)
      const row = rows[0]
      if (!row) return null
      return {
        storeId: row.storeId,
        userId: row.userId,
        slideshowIntervalSeconds: row.slideshowIntervalSeconds,
        slideshowMuted: row.slideshowMuted,
        completionAutoReturnSeconds: row.completionAutoReturnSeconds,
        version: row.version,
        updatedAt: row.updatedAt.toISOString(),
      }
    },

    async upsertSettings(storeId, userId, input): Promise<CustomerDisplaySettingsRecord> {
      const db = getDb()
      const existing = await this.getSettings(storeId)
      const now = new Date()
      if (!existing) {
        const [inserted] = await db
          .insert(customerDisplaySettings)
          .values({
            storeId,
            userId,
            slideshowIntervalSeconds: input.slideshowIntervalSeconds,
            slideshowMuted: input.slideshowMuted,
            completionAutoReturnSeconds: input.completionAutoReturnSeconds,
            version: 1,
            createdAt: now,
            updatedAt: now,
          })
          .returning()
        return {
          storeId: inserted!.storeId,
          userId: inserted!.userId,
          slideshowIntervalSeconds: inserted!.slideshowIntervalSeconds,
          slideshowMuted: inserted!.slideshowMuted,
          completionAutoReturnSeconds: inserted!.completionAutoReturnSeconds,
          version: inserted!.version,
          updatedAt: inserted!.updatedAt.toISOString(),
        }
      }

      const [updated] = await db
        .update(customerDisplaySettings)
        .set({
          slideshowIntervalSeconds: input.slideshowIntervalSeconds,
          slideshowMuted: input.slideshowMuted,
          completionAutoReturnSeconds: input.completionAutoReturnSeconds,
          version: existing.version + 1,
          updatedAt: now,
        })
        .where(eq(customerDisplaySettings.storeId, storeId))
        .returning()
      return {
        storeId: updated!.storeId,
        userId: updated!.userId,
        slideshowIntervalSeconds: updated!.slideshowIntervalSeconds,
        slideshowMuted: updated!.slideshowMuted,
        completionAutoReturnSeconds: updated!.completionAutoReturnSeconds,
        version: updated!.version,
        updatedAt: updated!.updatedAt.toISOString(),
      }
    },

    async listMedia(storeId): Promise<CustomerDisplayMediaRecord[]> {
      const db = getDb()
      const rows = await db
        .select()
        .from(customerDisplayMedia)
        .where(eq(customerDisplayMedia.storeId, storeId))
        .orderBy(asc(customerDisplayMedia.sortOrder), asc(customerDisplayMedia.createdAt))
      return rows.map(r => ({
        id: r.id,
        storeId: r.storeId,
        userId: r.userId,
        category: r.category as CustomerDisplayMediaCategory,
        fileName: r.fileName,
        mimeType: r.mimeType,
        extension: r.extension,
        sizeBytes: r.sizeBytes,
        storageKey: r.storageKey,
        sha256: r.sha256,
        sortOrder: r.sortOrder,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      }))
    },

    async findMediaById(mediaId): Promise<CustomerDisplayMediaRecord | null> {
      const db = getDb()
      const rows = await db
        .select()
        .from(customerDisplayMedia)
        .where(eq(customerDisplayMedia.id, mediaId))
        .limit(1)
      const r = rows[0]
      if (!r) return null
      return {
        id: r.id,
        storeId: r.storeId,
        userId: r.userId,
        category: r.category as CustomerDisplayMediaCategory,
        fileName: r.fileName,
        mimeType: r.mimeType,
        extension: r.extension,
        sizeBytes: r.sizeBytes,
        storageKey: r.storageKey,
        sha256: r.sha256,
        sortOrder: r.sortOrder,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      }
    },

    async insertMedia(record): Promise<CustomerDisplayMediaRecord> {
      const db = getDb()
      const now = new Date()
      const [r] = await db
        .insert(customerDisplayMedia)
        .values({
          storeId: record.storeId,
          userId: record.userId,
          category: record.category,
          fileName: record.fileName,
          mimeType: record.mimeType,
          extension: record.extension,
          sizeBytes: record.sizeBytes,
          storageKey: record.storageKey,
          sha256: record.sha256,
          sortOrder: record.sortOrder,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
      return {
        id: r!.id,
        storeId: r!.storeId,
        userId: r!.userId,
        category: r!.category as CustomerDisplayMediaCategory,
        fileName: r!.fileName,
        mimeType: r!.mimeType,
        extension: r!.extension,
        sizeBytes: r!.sizeBytes,
        storageKey: r!.storageKey,
        sha256: r!.sha256,
        sortOrder: r!.sortOrder,
        createdAt: r!.createdAt.toISOString(),
        updatedAt: r!.updatedAt.toISOString(),
      }
    },

    async updateMediaSortOrders(storeId, category, orderedIds) {
      const db = getDb()
      const now = new Date()
      for (let i = 0; i < orderedIds.length; i++) {
        await db
          .update(customerDisplayMedia)
          .set({ sortOrder: i, updatedAt: now })
          .where(
            and(
              eq(customerDisplayMedia.id, orderedIds[i]!),
              eq(customerDisplayMedia.storeId, storeId),
              eq(customerDisplayMedia.category, category),
            ),
          )
      }
    },

    async deleteMedia(mediaId) {
      const db = getDb()
      await db.delete(customerDisplayMedia).where(eq(customerDisplayMedia.id, mediaId))
    },
  }
}

export function createSeaweedCustomerDisplayStorageAdapter(): CustomerDisplayStorageAdapter {
  return {
    upload: uploadCustomerDisplayMediaToSeaweed,
    delete: deleteReceiptImageFromSeaweed,
  }
}
