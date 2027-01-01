import { and, asc, desc, eq, inArray, isNull, ne } from 'drizzle-orm'
import { getDb } from './index'
import {
  consignors,
  expenseCategories,
  expenses,
  externalSaleItems,
  externalSales,
  inventoryLocations,
  inventoryMovements,
  inventoryPurchases,
  items,
  transactionItems,
  transactions,
} from './schema'
import {
  PRESET_EXPENSE_CATEGORY_NAMES,
  calculateDeductibleAmount,
  computeInventorySummary,
  computePeriodInventoryTaxSummary,
  type PeriodInventoryTaxInput,
} from '../services/accountingSchemas'
import { ServiceError } from '../services/errors'

// =========================================================================
// Helpers (Ownership assertions)
// =========================================================================

async function assertOwnedItem(userId: string, itemId: string) {
  const db = getDb()
  const [row] = await db
    .select()
    .from(items)
    .where(and(eq(items.id, itemId), eq(items.userId, userId), isNull(items.deletedAt)))
    .limit(1)
  if (!row) throw new ServiceError('NOT_FOUND', '指定された商品が見つかりません。')
  return row
}

async function assertOwnedLocation(userId: string, locationId: string) {
  const db = getDb()
  const [row] = await db
    .select()
    .from(inventoryLocations)
    .where(
      and(
        eq(inventoryLocations.id, locationId),
        eq(inventoryLocations.userId, userId),
        isNull(inventoryLocations.deletedAt),
      ),
    )
    .limit(1)
  if (!row) throw new ServiceError('NOT_FOUND', '指定された在庫拠点が見つかりません。')
  return row
}

async function assertOwnedExpenseCategory(userId: string, categoryId: string) {
  const db = getDb()
  const [row] = await db
    .select()
    .from(expenseCategories)
    .where(
      and(
        eq(expenseCategories.id, categoryId),
        eq(expenseCategories.userId, userId),
        isNull(expenseCategories.deletedAt),
      ),
    )
    .limit(1)
  if (!row) throw new ServiceError('NOT_FOUND', '指定された経費区分が見つかりません。')
  return row
}

// =========================================================================
// 1. Consignors (委託元マスタ)
// =========================================================================

export async function listConsignorsForUser(userId: string) {
  const db = getDb()
  const rows = await db
    .select()
    .from(consignors)
    .where(and(eq(consignors.userId, userId), isNull(consignors.deletedAt)))
    .orderBy(asc(consignors.createdAt))
  return rows.map(r => ({
    id: r.id,
    circleName: r.circleName,
    representativeName: r.representativeName ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }))
}

export async function createConsignorForUser(
  userId: string,
  input: { circleName: string; representativeName?: string | null },
) {
  const db = getDb()
  const now = new Date()
  const [row] = await db
    .insert(consignors)
    .values({
      userId,
      circleName: input.circleName.trim(),
      representativeName: input.representativeName?.trim() || null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
  return {
    id: row!.id,
    circleName: row!.circleName,
    representativeName: row!.representativeName ?? null,
    createdAt: row!.createdAt.toISOString(),
    updatedAt: row!.updatedAt.toISOString(),
  }
}

export async function updateConsignorForUser(
  userId: string,
  id: string,
  input: { circleName?: string; representativeName?: string | null },
) {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(consignors)
    .where(and(eq(consignors.id, id), eq(consignors.userId, userId), isNull(consignors.deletedAt)))
    .limit(1)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の委託元が見つかりません。')

  const [updated] = await db
    .update(consignors)
    .set({
      circleName: input.circleName !== undefined ? input.circleName.trim() : existing.circleName,
      representativeName:
        input.representativeName !== undefined
          ? input.representativeName?.trim() || null
          : existing.representativeName,
      updatedAt: new Date(),
    })
    .where(eq(consignors.id, id))
    .returning()
  return {
    id: updated!.id,
    circleName: updated!.circleName,
    representativeName: updated!.representativeName ?? null,
    createdAt: updated!.createdAt.toISOString(),
    updatedAt: updated!.updatedAt.toISOString(),
  }
}

export async function deleteConsignorForUser(userId: string, id: string) {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(consignors)
    .where(and(eq(consignors.id, id), eq(consignors.userId, userId), isNull(consignors.deletedAt)))
    .limit(1)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の委託元が見つかりません。')

  const now = new Date()
  await db.update(consignors).set({ deletedAt: now, updatedAt: now }).where(eq(consignors.id, id))
  await db
    .update(items)
    .set({ consignorId: null, updatedAt: now })
    .where(and(eq(items.userId, userId), eq(items.consignorId, id)))
}

// =========================================================================
// 2. Inventory Locations (拠点マスタ + デフォルト拠点自動生成)
// =========================================================================

export async function ensureAndListInventoryLocationsForUser(userId: string) {
  const db = getDb()
  let rows = await db
    .select()
    .from(inventoryLocations)
    .where(and(eq(inventoryLocations.userId, userId), isNull(inventoryLocations.deletedAt)))
    .orderBy(desc(inventoryLocations.isDefault), asc(inventoryLocations.createdAt))

  if (!rows.some(r => r.isDefault)) {
    const now = new Date()
    const [created] = await db
      .insert(inventoryLocations)
      .values({
        userId,
        name: '手元在庫（自宅）',
        partnerName: '自社',
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    rows = [created!, ...rows]
  }

  return rows.map(r => ({
    id: r.id,
    name: r.name,
    partnerName: r.partnerName,
    isDefault: r.isDefault,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }))
}

export async function createInventoryLocationForUser(
  userId: string,
  input: { name: string; partnerName: string },
) {
  await ensureAndListInventoryLocationsForUser(userId)
  const db = getDb()
  const now = new Date()
  const [row] = await db
    .insert(inventoryLocations)
    .values({
      userId,
      name: input.name.trim(),
      partnerName: input.partnerName.trim(),
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
  return {
    id: row!.id,
    name: row!.name,
    partnerName: row!.partnerName,
    isDefault: row!.isDefault,
    createdAt: row!.createdAt.toISOString(),
    updatedAt: row!.updatedAt.toISOString(),
  }
}

export async function updateInventoryLocationForUser(
  userId: string,
  id: string,
  input: { name?: string; partnerName?: string },
) {
  const existing = await assertOwnedLocation(userId, id)
  const db = getDb()
  const [updated] = await db
    .update(inventoryLocations)
    .set({
      name: input.name !== undefined ? input.name.trim() : existing.name,
      partnerName: input.partnerName !== undefined ? input.partnerName.trim() : existing.partnerName,
      updatedAt: new Date(),
    })
    .where(eq(inventoryLocations.id, id))
    .returning()
  return {
    id: updated!.id,
    name: updated!.name,
    partnerName: updated!.partnerName,
    isDefault: updated!.isDefault,
    createdAt: updated!.createdAt.toISOString(),
    updatedAt: updated!.updatedAt.toISOString(),
  }
}

export async function deleteInventoryLocationForUser(userId: string, id: string) {
  const existing = await assertOwnedLocation(userId, id)
  if (existing.isDefault) {
    throw new ServiceError('VALIDATION_ERROR', 'デフォルト拠点は削除できません。')
  }
  const db = getDb()
  const now = new Date()
  await db
    .update(inventoryLocations)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(inventoryLocations.id, id))
}

// =========================================================================
// 3. Inventory Purchases (入荷登録 = 棚卸資産)
// =========================================================================

function mapPurchase(r: typeof inventoryPurchases.$inferSelect) {
  return {
    id: r.id,
    itemId: r.itemId,
    locationId: r.locationId,
    purchaseDate: r.purchaseDate,
    supplierName: r.supplierName,
    quantity: r.quantity,
    totalCost: r.totalCost,
    memo: r.memo ?? null,
    hasInvoice: Boolean(r.invoiceFileKey),
    invoiceFileName: r.invoiceFileName ?? null,
    invoiceMimeType: r.invoiceMimeType ?? null,
    invoiceSha256: r.invoiceSha256 ?? null,
    hasReceipt: Boolean(r.receiptFileKey),
    receiptFileName: r.receiptFileName ?? null,
    receiptMimeType: r.receiptMimeType ?? null,
    receiptSha256: r.receiptSha256 ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }
}

export async function listInventoryPurchasesForUser(userId: string) {
  const db = getDb()
  const rows = await db
    .select()
    .from(inventoryPurchases)
    .where(and(eq(inventoryPurchases.userId, userId), isNull(inventoryPurchases.deletedAt)))
    .orderBy(desc(inventoryPurchases.purchaseDate), desc(inventoryPurchases.createdAt))
  return rows.map(mapPurchase)
}

export async function findInventoryPurchaseRaw(userId: string, id: string) {
  const db = getDb()
  const [row] = await db
    .select()
    .from(inventoryPurchases)
    .where(
      and(
        eq(inventoryPurchases.id, id),
        eq(inventoryPurchases.userId, userId),
        isNull(inventoryPurchases.deletedAt),
      ),
    )
    .limit(1)
  return row ?? null
}

export async function createInventoryPurchaseForUser(
  userId: string,
  input: {
    itemId: string
    locationId: string
    purchaseDate: string
    supplierName: string
    quantity: number
    totalCost: number
    memo?: string | null
  },
) {
  await assertOwnedItem(userId, input.itemId)
  await assertOwnedLocation(userId, input.locationId)
  const db = getDb()
  const now = new Date()
  const [row] = await db
    .insert(inventoryPurchases)
    .values({
      userId,
      itemId: input.itemId,
      locationId: input.locationId,
      purchaseDate: input.purchaseDate,
      supplierName: input.supplierName.trim(),
      quantity: input.quantity,
      totalCost: input.totalCost,
      memo: input.memo ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
  return mapPurchase(row!)
}

export async function updateInventoryPurchaseForUser(
  userId: string,
  id: string,
  input: {
    itemId?: string
    locationId?: string
    purchaseDate?: string
    supplierName?: string
    quantity?: number
    totalCost?: number
    memo?: string | null
  },
) {
  const existing = await findInventoryPurchaseRaw(userId, id)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の入荷記録が見つかりません。')
  if (input.itemId) await assertOwnedItem(userId, input.itemId)
  if (input.locationId) await assertOwnedLocation(userId, input.locationId)

  const db = getDb()
  const [updated] = await db
    .update(inventoryPurchases)
    .set({
      itemId: input.itemId ?? existing.itemId,
      locationId: input.locationId ?? existing.locationId,
      purchaseDate: input.purchaseDate ?? existing.purchaseDate,
      supplierName: input.supplierName !== undefined ? input.supplierName.trim() : existing.supplierName,
      quantity: input.quantity ?? existing.quantity,
      totalCost: input.totalCost ?? existing.totalCost,
      memo: input.memo !== undefined ? input.memo : existing.memo,
      updatedAt: new Date(),
    })
    .where(eq(inventoryPurchases.id, id))
    .returning()
  return mapPurchase(updated!)
}

export async function updateInventoryPurchaseDocument(
  userId: string,
  id: string,
  docType: 'invoice' | 'receipt',
  doc: { key: string | null; fileName: string | null; mimeType: string | null; sha256: string | null },
) {
  const existing = await findInventoryPurchaseRaw(userId, id)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の入荷記録が見つかりません。')

  const db = getDb()
  const patch =
    docType === 'invoice'
      ? {
          invoiceFileKey: doc.key,
          invoiceFileName: doc.fileName,
          invoiceMimeType: doc.mimeType,
          invoiceSha256: doc.sha256,
          updatedAt: new Date(),
        }
      : {
          receiptFileKey: doc.key,
          receiptFileName: doc.fileName,
          receiptMimeType: doc.mimeType,
          receiptSha256: doc.sha256,
          updatedAt: new Date(),
        }
  const [updated] = await db
    .update(inventoryPurchases)
    .set(patch)
    .where(eq(inventoryPurchases.id, id))
    .returning()
  return {
    purchase: mapPurchase(updated!),
    previousKey: docType === 'invoice' ? existing.invoiceFileKey : existing.receiptFileKey,
  }
}

export async function deleteInventoryPurchaseForUser(userId: string, id: string) {
  const existing = await findInventoryPurchaseRaw(userId, id)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の入荷記録が見つかりません。')
  const db = getDb()
  const now = new Date()
  await db
    .update(inventoryPurchases)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(inventoryPurchases.id, id))
  return {
    invoiceFileKey: existing.invoiceFileKey,
    receiptFileKey: existing.receiptFileKey,
  }
}

// =========================================================================
// 4. Inventory Movements (出荷 / 返本 / 廃棄 / 見本誌)
// =========================================================================

export async function listInventoryMovementsForUser(userId: string) {
  const db = getDb()
  const rows = await db
    .select()
    .from(inventoryMovements)
    .where(and(eq(inventoryMovements.userId, userId), isNull(inventoryMovements.deletedAt)))
    .orderBy(desc(inventoryMovements.movementDate), desc(inventoryMovements.createdAt))
  return rows.map(r => ({
    id: r.id,
    itemId: r.itemId,
    movementType: r.movementType as 'shipment' | 'return_in' | 'disposal' | 'sample' | 'self_consumption',
    fromLocationId: r.fromLocationId ?? null,
    toLocationId: r.toLocationId ?? null,
    movementDate: r.movementDate,
    quantity: r.quantity,
    memo: r.memo ?? null,
    createdAt: r.createdAt.toISOString(),
  }))
}

export async function createInventoryMovementForUser(
  userId: string,
  input: {
    itemId: string
    movementType: 'shipment' | 'return_in' | 'disposal' | 'sample' | 'self_consumption'
    fromLocationId?: string | null
    toLocationId?: string | null
    movementDate: string
    quantity: number
    memo?: string | null
  },
) {
  await assertOwnedItem(userId, input.itemId)
  if (input.fromLocationId) await assertOwnedLocation(userId, input.fromLocationId)
  if (input.toLocationId) await assertOwnedLocation(userId, input.toLocationId)

  const db = getDb()
  const now = new Date()
  const [row] = await db
    .insert(inventoryMovements)
    .values({
      userId,
      itemId: input.itemId,
      movementType: input.movementType,
      fromLocationId: input.fromLocationId ?? null,
      toLocationId: input.movementType === 'shipment' || input.movementType === 'return_in'
        ? (input.toLocationId ?? null)
        : null,
      movementDate: input.movementDate,
      quantity: input.quantity,
      memo: input.memo ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
  return {
    id: row!.id,
    itemId: row!.itemId,
    movementType: row!.movementType as 'shipment' | 'return_in' | 'disposal' | 'sample' | 'self_consumption',
    fromLocationId: row!.fromLocationId ?? null,
    toLocationId: row!.toLocationId ?? null,
    movementDate: row!.movementDate,
    quantity: row!.quantity,
    memo: row!.memo ?? null,
    createdAt: row!.createdAt.toISOString(),
  }
}

export async function deleteInventoryMovementForUser(userId: string, id: string) {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(inventoryMovements)
    .where(
      and(
        eq(inventoryMovements.id, id),
        eq(inventoryMovements.userId, userId),
        isNull(inventoryMovements.deletedAt),
      ),
    )
    .limit(1)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の在庫移動記録が見つかりません。')
  const now = new Date()
  await db
    .update(inventoryMovements)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(inventoryMovements.id, id))
}

// =========================================================================
// 5. External Sales (POS外売上)
// =========================================================================

export async function listExternalSalesForUser(userId: string) {
  const db = getDb()
  const salesRows = await db
    .select()
    .from(externalSales)
    .where(and(eq(externalSales.userId, userId), isNull(externalSales.deletedAt)))
    .orderBy(desc(externalSales.saleDate), desc(externalSales.createdAt))

  if (salesRows.length === 0) return []
  const saleIds = salesRows.map(s => s.id)
  const itemRows = await db
    .select()
    .from(externalSaleItems)
    .where(inArray(externalSaleItems.externalSaleId, saleIds))

  const itemsBySale = new Map<string, Array<{ id: string; itemId: string; quantity: number }>>()
  for (const r of itemRows) {
    const arr = itemsBySale.get(r.externalSaleId) ?? []
    arr.push({ id: r.id, itemId: r.itemId, quantity: r.quantity })
    itemsBySale.set(r.externalSaleId, arr)
  }

  return salesRows.map(s => ({
    id: s.id,
    locationId: s.locationId,
    saleDate: s.saleDate,
    channel: s.channel,
    totalAmount: s.totalAmount,
    memo: s.memo ?? null,
    items: itemsBySale.get(s.id) ?? [],
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  }))
}

export async function createExternalSaleForUser(
  userId: string,
  input: {
    saleDate: string
    channel: string
    locationId: string
    totalAmount: number
    memo?: string | null
    items: Array<{ itemId: string; quantity: number }>
  },
) {
  await assertOwnedLocation(userId, input.locationId)
  for (const line of input.items) {
    await assertOwnedItem(userId, line.itemId)
  }

  const db = getDb()
  const now = new Date()
  const [sale] = await db
    .insert(externalSales)
    .values({
      userId,
      locationId: input.locationId,
      saleDate: input.saleDate,
      channel: input.channel.trim(),
      totalAmount: input.totalAmount,
      memo: input.memo ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()

  const insertedItems = await db
    .insert(externalSaleItems)
    .values(
      input.items.map(line => ({
        externalSaleId: sale!.id,
        itemId: line.itemId,
        quantity: line.quantity,
      })),
    )
    .returning()

  return {
    id: sale!.id,
    locationId: sale!.locationId,
    saleDate: sale!.saleDate,
    channel: sale!.channel,
    totalAmount: sale!.totalAmount,
    memo: sale!.memo ?? null,
    items: insertedItems.map(r => ({ id: r.id, itemId: r.itemId, quantity: r.quantity })),
    createdAt: sale!.createdAt.toISOString(),
    updatedAt: sale!.updatedAt.toISOString(),
  }
}

export async function updateExternalSaleForUser(
  userId: string,
  id: string,
  input: {
    saleDate?: string
    channel?: string
    locationId?: string
    totalAmount?: number
    memo?: string | null
    items?: Array<{ itemId: string; quantity: number }>
  },
) {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(externalSales)
    .where(and(eq(externalSales.id, id), eq(externalSales.userId, userId), isNull(externalSales.deletedAt)))
    .limit(1)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の POS 外売上が見つかりません。')

  if (input.locationId) await assertOwnedLocation(userId, input.locationId)
  if (input.items) {
    for (const line of input.items) {
      await assertOwnedItem(userId, line.itemId)
    }
  }

  const [updated] = await db
    .update(externalSales)
    .set({
      locationId: input.locationId ?? existing.locationId,
      saleDate: input.saleDate ?? existing.saleDate,
      channel: input.channel !== undefined ? input.channel.trim() : existing.channel,
      totalAmount: input.totalAmount ?? existing.totalAmount,
      memo: input.memo !== undefined ? input.memo : existing.memo,
      updatedAt: new Date(),
    })
    .where(eq(externalSales.id, id))
    .returning()

  let currentItems: Array<{ id: string; itemId: string; quantity: number }>
  if (input.items) {
    await db.delete(externalSaleItems).where(eq(externalSaleItems.externalSaleId, id))
    const inserted = await db
      .insert(externalSaleItems)
      .values(
        input.items.map(line => ({
          externalSaleId: id,
          itemId: line.itemId,
          quantity: line.quantity,
        })),
      )
      .returning()
    currentItems = inserted.map(r => ({ id: r.id, itemId: r.itemId, quantity: r.quantity }))
  } else {
    const rows = await db
      .select()
      .from(externalSaleItems)
      .where(eq(externalSaleItems.externalSaleId, id))
    currentItems = rows.map(r => ({ id: r.id, itemId: r.itemId, quantity: r.quantity }))
  }

  return {
    id: updated!.id,
    locationId: updated!.locationId,
    saleDate: updated!.saleDate,
    channel: updated!.channel,
    totalAmount: updated!.totalAmount,
    memo: updated!.memo ?? null,
    items: currentItems,
    createdAt: updated!.createdAt.toISOString(),
    updatedAt: updated!.updatedAt.toISOString(),
  }
}

export async function deleteExternalSaleForUser(userId: string, id: string) {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(externalSales)
    .where(and(eq(externalSales.id, id), eq(externalSales.userId, userId), isNull(externalSales.deletedAt)))
    .limit(1)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の POS 外売上が見つかりません。')
  const now = new Date()
  await db.update(externalSales).set({ deletedAt: now, updatedAt: now }).where(eq(externalSales.id, id))
}

// =========================================================================
// 6. Inventory Summary (拠点別・商品別在庫サマリー)
// =========================================================================

function toJstYmd(date: Date): string {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export async function getInventorySummaryForUser(
  userId: string,
  dateRange?: { dateFrom?: string; dateTo?: string },
) {
  const dateFrom = dateRange?.dateFrom
  const dateTo = dateRange?.dateTo
  const db = getDb()
  const [locations, consignorRows, itemRows, purchaseRows, movementRows, extSales] =
    await Promise.all([
      ensureAndListInventoryLocationsForUser(userId),
      listConsignorsForUser(userId),
      db
        .select()
        .from(items)
        .where(and(eq(items.userId, userId), isNull(items.deletedAt)))
        .orderBy(asc(items.createdAt)),
      listInventoryPurchasesForUser(userId),
      listInventoryMovementsForUser(userId),
      listExternalSalesForUser(userId),
    ])

  // POS 本番取引（売上・完了のみ、取消除外）の商品別販売数量を集計
  const validTxs = await db
    .select({
      transactionId: transactions.transactionId,
      createdAt: transactions.createdAt,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'sales'),
        eq(transactions.status, 'completed'),
      ),
    )

  const txDateById = new Map<string, string>()
  for (const t of validTxs) {
    txDateById.set(t.transactionId, toJstYmd(t.createdAt))
  }

  const posSoldByItemId = new Map<string, number>()
  const priorPosSoldByItemId = new Map<string, number>()
  const periodPosSoldByItemId = new Map<string, number>()

  if (validTxs.length > 0) {
    const txIds = validTxs.map(t => t.transactionId)
    const txItems = await db
      .select({
        transactionId: transactionItems.transactionId,
        itemId: transactionItems.itemId,
        quantity: transactionItems.quantity,
      })
      .from(transactionItems)
      .where(inArray(transactionItems.transactionId, txIds))
    for (const ti of txItems) {
      if (!ti.itemId) continue
      posSoldByItemId.set(ti.itemId, (posSoldByItemId.get(ti.itemId) ?? 0) + ti.quantity)

      const txDate = txDateById.get(ti.transactionId) ?? ''
      if (dateFrom && txDate < dateFrom) {
        priorPosSoldByItemId.set(ti.itemId, (priorPosSoldByItemId.get(ti.itemId) ?? 0) + ti.quantity)
      } else if (!dateTo || txDate <= dateTo) {
        periodPosSoldByItemId.set(ti.itemId, (periodPosSoldByItemId.get(ti.itemId) ?? 0) + ti.quantity)
      }
    }
  }

  const consignorMap = new Map(consignorRows.map(c => [c.id, c.circleName]))
  const externalSaleFlat = extSales.flatMap(es =>
    es.items.map(line => ({
      locationId: es.locationId,
      itemId: line.itemId,
      quantity: line.quantity,
    })),
  )

  const rows = computeInventorySummary({
    items: itemRows.map(i => ({
      id: i.id,
      name: i.name,
      price: i.price,
      isConsignment: i.isConsignment,
      consignorId: i.consignorId ?? null,
      consignorName: i.consignorId ? (consignorMap.get(i.consignorId) ?? null) : null,
    })),
    locations,
    purchases: purchaseRows,
    movements: movementRows,
    posSoldByItemId,
    externalSales: externalSaleFlat,
  })

  // FIFO（先入先出法）による期間在庫由来経費＆家事消費の算出
  const taxInputs: PeriodInventoryTaxInput[] = itemRows.map((item) => {
    const lots = purchaseRows
      .filter(p => p.itemId === item.id && (!dateTo || p.purchaseDate <= dateTo))
      .map(p => ({
        purchaseDate: p.purchaseDate,
        createdAt: p.createdAt,
        quantity: p.quantity,
        totalCost: p.totalCost,
      }))

    let priorOut = priorPosSoldByItemId.get(item.id) ?? 0
    const periodPosSold = periodPosSoldByItemId.get(item.id) ?? 0
    let periodExtSold = 0
    let periodSampled = 0
    let periodDisposed = 0
    let periodSelfConsumed = 0

    for (const es of extSales) {
      for (const line of es.items) {
        if (line.itemId !== item.id) continue
        if (dateFrom && es.saleDate < dateFrom) {
          priorOut += line.quantity
        } else if (!dateTo || es.saleDate <= dateTo) {
          periodExtSold += line.quantity
        }
      }
    }

    for (const mv of movementRows) {
      if (mv.itemId !== item.id) continue
      if (mv.movementType !== 'sample' && mv.movementType !== 'disposal' && mv.movementType !== 'self_consumption') {
        continue
      }
      if (dateFrom && mv.movementDate < dateFrom) {
        priorOut += mv.quantity
      } else if (!dateTo || mv.movementDate <= dateTo) {
        if (mv.movementType === 'sample') periodSampled += mv.quantity
        else if (mv.movementType === 'disposal') periodDisposed += mv.quantity
        else if (mv.movementType === 'self_consumption') periodSelfConsumed += mv.quantity
      }
    }

    return {
      itemId: item.id,
      itemName: item.name,
      unitPrice: item.price ?? 0,
      isConsignment: item.isConsignment,
      lots,
      priorOutQuantity: priorOut,
      periodSoldAndSelfConsumedQuantity: periodPosSold + periodExtSold + periodSelfConsumed,
      periodSampledQuantity: periodSampled,
      periodDisposedQuantity: periodDisposed,
      periodSelfConsumedQuantity: periodSelfConsumed,
    }
  })

  const taxSummary = computePeriodInventoryTaxSummary(taxInputs)
  return { locations, rows, taxSummary }
}

// =========================================================================
// 7. Expense Categories (経費区分マスタ + プリセット 18 区分自動生成)
// =========================================================================

export async function ensureAndListExpenseCategoriesForUser(userId: string) {
  const db = getDb()
  let rows = await db
    .select()
    .from(expenseCategories)
    .where(and(eq(expenseCategories.userId, userId), isNull(expenseCategories.deletedAt)))
    .orderBy(asc(expenseCategories.sortOrder), asc(expenseCategories.createdAt))

  if (rows.length === 0) {
    const now = new Date()
    rows = await db
      .insert(expenseCategories)
      .values(
        PRESET_EXPENSE_CATEGORY_NAMES.map((name, idx) => ({
          userId,
          name,
          isPreset: true,
          sortOrder: idx * 10,
          createdAt: now,
          updatedAt: now,
        })),
      )
      .returning()
  }

  return rows.map(r => ({
    id: r.id,
    name: r.name,
    isPreset: r.isPreset,
    sortOrder: r.sortOrder,
  }))
}

export async function createExpenseCategoryForUser(userId: string, name: string) {
  const existing = await ensureAndListExpenseCategoriesForUser(userId)
  const trimmed = name.trim()
  if (existing.some(c => c.name === trimmed)) {
    throw new ServiceError('CONFLICT', '同じ名前の経費区分が既に存在します。')
  }
  const db = getDb()
  const now = new Date()
  const maxOrder = existing.reduce((acc, c) => Math.max(acc, c.sortOrder), 0)
  const [row] = await db
    .insert(expenseCategories)
    .values({
      userId,
      name: trimmed,
      isPreset: false,
      sortOrder: maxOrder + 10,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
  return {
    id: row!.id,
    name: row!.name,
    isPreset: row!.isPreset,
    sortOrder: row!.sortOrder,
  }
}

export async function updateExpenseCategoryForUser(userId: string, id: string, name: string) {
  const target = await assertOwnedExpenseCategory(userId, id)
  if (target.isPreset) {
    throw new ServiceError('VALIDATION_ERROR', '標準の経費区分は名称変更できません。')
  }
  const existing = await ensureAndListExpenseCategoriesForUser(userId)
  const trimmed = name.trim()
  if (existing.some(c => c.id !== id && c.name === trimmed)) {
    throw new ServiceError('CONFLICT', '同じ名前の経費区分が既に存在します。')
  }
  const db = getDb()
  const [updated] = await db
    .update(expenseCategories)
    .set({ name: trimmed, updatedAt: new Date() })
    .where(eq(expenseCategories.id, id))
    .returning()
  return {
    id: updated!.id,
    name: updated!.name,
    isPreset: updated!.isPreset,
    sortOrder: updated!.sortOrder,
  }
}

export async function deleteExpenseCategoryForUser(userId: string, id: string) {
  const target = await assertOwnedExpenseCategory(userId, id)
  if (target.isPreset) {
    throw new ServiceError('VALIDATION_ERROR', '標準の経費区分は削除できません。')
  }
  const db = getDb()
  const used = await db
    .select({ id: expenses.id })
    .from(expenses)
    .where(and(eq(expenses.userId, userId), eq(expenses.categoryId, id), isNull(expenses.deletedAt)))
    .limit(1)
  if (used.length > 0) {
    throw new ServiceError('CONFLICT', 'この経費区分は登録済みの経費で使用されているため削除できません。')
  }
  const now = new Date()
  await db
    .update(expenseCategories)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(expenseCategories.id, id))
}

// =========================================================================
// 8. Expenses (その他経費)
// =========================================================================

function mapExpense(r: typeof expenses.$inferSelect) {
  return {
    id: r.id,
    categoryId: r.categoryId,
    paymentDate: r.paymentDate,
    payee: r.payee,
    amount: r.amount,
    purpose: r.purpose,
    excludedAmount: r.excludedAmount,
    excludedReason: r.excludedReason ?? null,
    allocationRatio: r.allocationRatio ?? null,
    allocationReason: r.allocationReason ?? null,
    deductibleAmount: r.deductibleAmount,
    hasInvoice: Boolean(r.invoiceFileKey),
    invoiceFileName: r.invoiceFileName ?? null,
    invoiceMimeType: r.invoiceMimeType ?? null,
    invoiceSha256: r.invoiceSha256 ?? null,
    hasReceipt: Boolean(r.receiptFileKey),
    receiptFileName: r.receiptFileName ?? null,
    receiptMimeType: r.receiptMimeType ?? null,
    receiptSha256: r.receiptSha256 ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }
}

export async function listExpensesForUser(userId: string) {
  const db = getDb()
  const rows = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.userId, userId), isNull(expenses.deletedAt)))
    .orderBy(desc(expenses.paymentDate), desc(expenses.createdAt))
  return rows.map(mapExpense)
}

export async function findExpenseRaw(userId: string, id: string) {
  const db = getDb()
  const [row] = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.id, id), eq(expenses.userId, userId), isNull(expenses.deletedAt)))
    .limit(1)
  return row ?? null
}

export async function createExpenseForUser(
  userId: string,
  input: {
    categoryId: string
    paymentDate: string
    payee: string
    amount: number
    purpose: string
    excludedAmount: number
    excludedReason: string | null
    allocationRatio: number | null
    allocationReason: string | null
  },
) {
  await assertOwnedExpenseCategory(userId, input.categoryId)
  const deductibleAmount = calculateDeductibleAmount(
    input.amount,
    input.excludedAmount,
    input.allocationRatio,
  )
  const db = getDb()
  const now = new Date()
  const [row] = await db
    .insert(expenses)
    .values({
      userId,
      categoryId: input.categoryId,
      paymentDate: input.paymentDate,
      payee: input.payee.trim(),
      amount: input.amount,
      purpose: input.purpose.trim(),
      excludedAmount: input.excludedAmount,
      excludedReason: input.excludedAmount > 0 ? input.excludedReason : null,
      allocationRatio: input.allocationRatio,
      allocationReason: input.allocationRatio !== null ? input.allocationReason : null,
      deductibleAmount,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
  return mapExpense(row!)
}

export async function updateExpenseForUser(
  userId: string,
  id: string,
  input: {
    categoryId: string
    paymentDate: string
    payee: string
    amount: number
    purpose: string
    excludedAmount: number
    excludedReason: string | null
    allocationRatio: number | null
    allocationReason: string | null
  },
) {
  const existing = await findExpenseRaw(userId, id)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の経費記録が見つかりません。')
  await assertOwnedExpenseCategory(userId, input.categoryId)

  const deductibleAmount = calculateDeductibleAmount(
    input.amount,
    input.excludedAmount,
    input.allocationRatio,
  )
  const db = getDb()
  const [updated] = await db
    .update(expenses)
    .set({
      categoryId: input.categoryId,
      paymentDate: input.paymentDate,
      payee: input.payee.trim(),
      amount: input.amount,
      purpose: input.purpose.trim(),
      excludedAmount: input.excludedAmount,
      excludedReason: input.excludedAmount > 0 ? input.excludedReason : null,
      allocationRatio: input.allocationRatio,
      allocationReason: input.allocationRatio !== null ? input.allocationReason : null,
      deductibleAmount,
      updatedAt: new Date(),
    })
    .where(eq(expenses.id, id))
    .returning()
  return mapExpense(updated!)
}

export async function updateExpenseDocument(
  userId: string,
  id: string,
  docType: 'invoice' | 'receipt',
  doc: { key: string | null; fileName: string | null; mimeType: string | null; sha256: string | null },
) {
  const existing = await findExpenseRaw(userId, id)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の経費記録が見つかりません。')

  const db = getDb()
  const patch =
    docType === 'invoice'
      ? {
          invoiceFileKey: doc.key,
          invoiceFileName: doc.fileName,
          invoiceMimeType: doc.mimeType,
          invoiceSha256: doc.sha256,
          updatedAt: new Date(),
        }
      : {
          receiptFileKey: doc.key,
          receiptFileName: doc.fileName,
          receiptMimeType: doc.mimeType,
          receiptSha256: doc.sha256,
          updatedAt: new Date(),
        }
  const [updated] = await db
    .update(expenses)
    .set(patch)
    .where(eq(expenses.id, id))
    .returning()
  return {
    expense: mapExpense(updated!),
    previousKey: docType === 'invoice' ? existing.invoiceFileKey : existing.receiptFileKey,
  }
}

export async function deleteExpenseForUser(userId: string, id: string) {
  const existing = await findExpenseRaw(userId, id)
  if (!existing) throw new ServiceError('NOT_FOUND', '対象の経費記録が見つかりません。')
  const db = getDb()
  const now = new Date()
  await db.update(expenses).set({ deletedAt: now, updatedAt: now }).where(eq(expenses.id, id))
  return {
    invoiceFileKey: existing.invoiceFileKey,
    receiptFileKey: existing.receiptFileKey,
  }
}
