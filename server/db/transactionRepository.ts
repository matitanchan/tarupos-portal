import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { getDb } from './index'
import {
  stores,
  transactionDiscounts,
  transactionItems,
  transactionPayments,
  transactions,
} from './schema'
import type {
  PersistedTransactionRecord,
  TransactionSyncRepository,
} from '../services/transactionSyncService'

export function createDrizzleTransactionRepository(): TransactionSyncRepository {
  const db = getDb()
  return {
    async isStoreOwnedByUser(storeId: string, userId: string): Promise<boolean> {
      const [row] = await db
        .select({ id: stores.id })
        .from(stores)
        .where(and(eq(stores.id, storeId), eq(stores.userId, userId), isNull(stores.deletedAt)))
        .limit(1)
      return Boolean(row)
    },

    async findTransactionOwner(transactionId: string): Promise<string | null> {
      const [row] = await db
        .select({ userId: transactions.userId })
        .from(transactions)
        .where(eq(transactions.transactionId, transactionId))
        .limit(1)
      return row?.userId ?? null
    },

    async upsertTransaction(record: PersistedTransactionRecord): Promise<void> {
      await db.transaction(async (tx) => {
        await tx
          .insert(transactions)
          .values({
            transactionId: record.transactionId,
            userId: record.userId,
            storeId: record.storeId,
            type: record.type,
            status: record.status,
            createdAt: new Date(record.createdAt),
            updatedAt: record.updatedAt ? new Date(record.updatedAt) : null,
            registerId: record.registerId,
            employeeId: record.employeeId,
            eventId: record.eventId,
            totalAmount: record.totalAmount,
            subtotalAmount: record.subtotalAmount,
            taxAmount: record.taxAmount,
            taxInfo: record.taxInfo,
            additionalInfo: record.additionalInfo,
            syncedAt: new Date(record.syncedAt),
          })
          .onConflictDoUpdate({
            target: transactions.transactionId,
            set: {
              type: record.type,
              status: record.status,
              updatedAt: record.updatedAt ? new Date(record.updatedAt) : null,
              eventId: record.eventId,
              totalAmount: record.totalAmount,
              subtotalAmount: record.subtotalAmount,
              taxAmount: record.taxAmount,
              taxInfo: record.taxInfo,
              additionalInfo: record.additionalInfo,
              syncedAt: new Date(record.syncedAt),
            },
          })

        await tx
          .delete(transactionItems)
          .where(eq(transactionItems.transactionId, record.transactionId))
        if (record.items.length > 0) {
          await tx.insert(transactionItems).values(
            record.items.map(i => ({
              id: i.id,
              transactionId: record.transactionId,
              itemId: i.itemId,
              barcodeId: i.barcodeId,
              name: i.name,
              price: i.price,
              quantity: i.quantity,
              taxRate: i.taxRate,
              taxName: i.taxName,
              taxSymbol: i.taxSymbol,
              isTaxIncluded: i.isTaxIncluded,
              discountType: i.discountType,
              discountAmount: i.discountAmount,
              itemTotalPrice: i.itemTotalPrice,
              dept: i.dept,
              createdAt: new Date(i.createdAt),
            })),
          )
        }

        await tx
          .delete(transactionPayments)
          .where(eq(transactionPayments.transactionId, record.transactionId))
        if (record.payments.length > 0) {
          await tx.insert(transactionPayments).values(
            record.payments.map(p => ({
              id: p.id,
              transactionId: record.transactionId,
              originalPaymentId: p.originalPaymentId,
              paymentMethodId: p.paymentMethodId,
              name: p.name,
              methodType: p.methodType,
              linkType: p.linkType,
              amount: p.amount,
              paymentType: p.paymentType,
              status: p.status,
              createdAt: new Date(p.createdAt),
              additionalInfo: p.additionalInfo,
            })),
          )
        }

        await tx
          .delete(transactionDiscounts)
          .where(eq(transactionDiscounts.transactionId, record.transactionId))
        const discounts = record.discounts ?? []
        if (discounts.length > 0) {
          await tx.insert(transactionDiscounts).values(
            discounts.map(d => ({
              id: d.id,
              transactionId: record.transactionId,
              discountType: d.discountType,
              name: d.name,
              amount: d.amount,
              createdAt: new Date(d.createdAt),
            })),
          )
        }
      })
    },

    async listTransactionsByStore(
      userId: string,
      storeId: string,
    ): Promise<PersistedTransactionRecord[]> {
      const condition =
        storeId === 'all'
          ? eq(transactions.userId, userId)
          : and(eq(transactions.userId, userId), eq(transactions.storeId, storeId))
      const txRows = await db
        .select()
        .from(transactions)
        .where(condition)
        .orderBy(desc(transactions.createdAt))
        .limit(2000)

      if (txRows.length === 0) return []
      const txIds = txRows.map(r => r.transactionId)

      const [itemRows, paymentRows, discountRows] = await Promise.all([
        db.select().from(transactionItems).where(inArray(transactionItems.transactionId, txIds)),
        db
          .select()
          .from(transactionPayments)
          .where(inArray(transactionPayments.transactionId, txIds)),
        db
          .select()
          .from(transactionDiscounts)
          .where(inArray(transactionDiscounts.transactionId, txIds)),
      ])

      const itemsByTx = new Map<string, PersistedTransactionRecord['items']>()
      for (const i of itemRows) {
        const list = itemsByTx.get(i.transactionId) ?? []
        list.push({
          id: i.id,
          itemId: i.itemId,
          barcodeId: i.barcodeId,
          name: i.name,
          price: i.price,
          quantity: i.quantity,
          taxRate: i.taxRate,
          taxName: i.taxName,
          taxSymbol: i.taxSymbol,
          isTaxIncluded: i.isTaxIncluded,
          discountType: i.discountType,
          discountAmount: i.discountAmount,
          itemTotalPrice: i.itemTotalPrice,
          dept: i.dept,
          createdAt: i.createdAt.toISOString(),
        })
        itemsByTx.set(i.transactionId, list)
      }

      const paymentsByTx = new Map<string, PersistedTransactionRecord['payments']>()
      for (const p of paymentRows) {
        const list = paymentsByTx.get(p.transactionId) ?? []
        list.push({
          id: p.id,
          originalPaymentId: p.originalPaymentId,
          paymentMethodId: p.paymentMethodId,
          name: p.name,
          methodType: p.methodType,
          linkType: p.linkType,
          amount: p.amount,
          paymentType: p.paymentType,
          status: p.status,
          createdAt: p.createdAt.toISOString(),
          additionalInfo: p.additionalInfo,
        })
        paymentsByTx.set(p.transactionId, list)
      }

      const discountsByTx = new Map<string, NonNullable<PersistedTransactionRecord['discounts']>>()
      for (const d of discountRows) {
        const list = discountsByTx.get(d.transactionId) ?? []
        list.push({
          id: d.id,
          discountType: d.discountType,
          name: d.name,
          amount: d.amount,
          createdAt: d.createdAt.toISOString(),
        })
        discountsByTx.set(d.transactionId, list)
      }

      return txRows.map(r => ({
        transactionId: r.transactionId,
        userId: r.userId,
        storeId: r.storeId,
        type: r.type,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt ? r.updatedAt.toISOString() : null,
        registerId: r.registerId,
        employeeId: r.employeeId,
        eventId: r.eventId,
        totalAmount: r.totalAmount,
        subtotalAmount: r.subtotalAmount,
        taxAmount: r.taxAmount,
        taxInfo: r.taxInfo,
        additionalInfo: r.additionalInfo,
        syncedAt: r.syncedAt.toISOString(),
        items: itemsByTx.get(r.transactionId) ?? [],
        payments: paymentsByTx.get(r.transactionId) ?? [],
        discounts: discountsByTx.get(r.transactionId) ?? [],
      }))
    },
  }
}
