import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import type {
  AccountMasterRepository,
  ActiveStatus,
  DepartmentRecord,
  EmployeeRecord,
  EmployeeRole,
  ItemRecord,
  PaymentGroupRecord,
  PaymentMethodRecord,
} from '../services/accountMasterService'
import type {
  BundleDiscountRuleItemRecord,
  BundleDiscountRuleRecord,
  CashlessDiscountSettingRecord,
  MenuKeyItemRecord,
  MenuKeyRecord,
  StoreMasterRepository,
} from '../services/storeMasterService'
import { getDb } from './index'
import * as schema from './schema'

function toIso(d: Date | string | null | undefined): string | null {
  if (!d) return null
  return d instanceof Date ? d.toISOString() : d
}

function mapEmployee(r: typeof schema.employees.$inferSelect): EmployeeRecord {
  return {
    id: r.id,
    userId: r.userId,
    name: r.name,
    userRole: r.userRole as EmployeeRole,
    manualId: r.manualId,
    barcodeId: r.barcodeId,
    passcodeHash: r.passcodeHash,
    status: r.status as ActiveStatus,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: toIso(r.deletedAt),
  }
}

function mapDepartment(r: typeof schema.departments.$inferSelect): DepartmentRecord {
  return {
    id: r.id,
    userId: r.userId,
    name: r.name,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: toIso(r.deletedAt),
  }
}

function mapItem(r: typeof schema.items.$inferSelect): ItemRecord {
  return {
    id: r.id,
    userId: r.userId,
    barcodeId: r.barcodeId ?? null,
    name: r.name,
    price: r.price,
    taxType: r.taxType ?? null,
    isTaxIncluded: r.isTaxIncluded,
    allowQuantityChange: r.allowQuantityChange,
    allowDiscount: r.allowDiscount,
    allowCashlessDiscount: r.allowCashlessDiscount,
    deptId: r.deptId ?? null,
    isConsignment: r.isConsignment,
    consignorId: r.consignorId ?? null,
    digitalDlEnabled: r.digitalDlEnabled,
    digitalDlSeq: r.digitalDlSeq ?? null,
    digitalDlPdfFilename: r.digitalDlPdfFilename ?? null,
    digitalDlPdfSize: r.digitalDlPdfSize ?? null,
    digitalDlR2Synced: Boolean(
      r.digitalDlPdfSha256 && r.digitalDlR2SyncedSha256 === r.digitalDlPdfSha256,
    ),
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: toIso(r.deletedAt),
  }
}

function mapPaymentGroup(r: typeof schema.paymentGroups.$inferSelect): PaymentGroupRecord {
  return {
    id: r.id,
    userId: r.userId,
    name: r.name,
    color: r.color,
    weight: r.weight,
    isActive: r.isActive,
    allowCashlessDiscount: r.allowCashlessDiscount,
    iconImageKey: r.iconImageKey ?? null,
    iconImageSha256: r.iconImageSha256 ?? null,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: toIso(r.deletedAt),
  }
}

function mapPaymentMethod(r: typeof schema.paymentMethods.$inferSelect): PaymentMethodRecord {
  return {
    id: r.id,
    userId: r.userId,
    groupId: r.groupId,
    name: r.name,
    methodType: r.methodType,
    linkType: r.linkType,
    canIssueInvoice: r.canIssueInvoice,
    canDelete: r.canDelete,
    canUseSelfRegister: r.canUseSelfRegister,
    minAmount: r.minAmount,
    weight: r.weight,
    isActive: r.isActive,
    walletAddress: r.walletAddress ?? null,
    contractAddress: r.contractAddress ?? null,
    chainId: r.chainId ?? null,
    tokenDecimals: r.tokenDecimals ?? null,
    iconImageKey: r.iconImageKey ?? null,
    iconImageSha256: r.iconImageSha256 ?? null,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: toIso(r.deletedAt),
  }
}

function mapMenuKey(r: typeof schema.menuKeys.$inferSelect): MenuKeyRecord {
  return {
    id: r.id,
    userId: r.userId,
    storeId: r.storeId,
    status: r.status as ActiveStatus,
    weight: r.weight,
    menuName: r.menuName,
    menuColor: r.menuColor,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: toIso(r.deletedAt),
  }
}

function mapMenuKeyItem(r: typeof schema.menuKeyItems.$inferSelect): MenuKeyItemRecord {
  return {
    id: r.id,
    userId: r.userId,
    storeId: r.storeId,
    menuId: r.menuId,
    itemId: r.itemId,
    status: r.status as ActiveStatus,
    weight: r.weight,
    keyName: r.keyName,
    keyColor: r.keyColor,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    deletedAt: toIso(r.deletedAt),
  }
}

export function createDrizzleAccountMasterRepository(): AccountMasterRepository {
  const db = getDb()
  return {
    // Employees
    async listActiveEmployeesByUser(userId) {
      const rows = await db
        .select()
        .from(schema.employees)
        .where(and(eq(schema.employees.userId, userId), isNull(schema.employees.deletedAt)))
        .orderBy(asc(schema.employees.createdAt))
      return rows.map(mapEmployee)
    },
    async findEmployeeById(id) {
      const rows = await db.select().from(schema.employees).where(eq(schema.employees.id, id)).limit(1)
      return rows[0] ? mapEmployee(rows[0]) : null
    },
    async insertEmployee(record) {
      const rows = await db
        .insert(schema.employees)
        .values({
          id: record.id,
          userId: record.userId,
          name: record.name,
          userRole: record.userRole,
          manualId: record.manualId,
          barcodeId: record.barcodeId,
          passcodeHash: record.passcodeHash,
          status: record.status,
          version: record.version,
          createdAt: new Date(record.createdAt),
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .returning()
      return mapEmployee(rows[0]!)
    },
    async updateEmployee(record) {
      const rows = await db
        .update(schema.employees)
        .set({
          name: record.name,
          userRole: record.userRole,
          manualId: record.manualId,
          barcodeId: record.barcodeId,
          passcodeHash: record.passcodeHash,
          status: record.status,
          version: record.version,
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .where(and(eq(schema.employees.id, record.id), eq(schema.employees.userId, record.userId)))
        .returning()
      return mapEmployee(rows[0]!)
    },

    // Departments
    async listActiveDepartmentsByUser(userId) {
      const rows = await db
        .select()
        .from(schema.departments)
        .where(and(eq(schema.departments.userId, userId), isNull(schema.departments.deletedAt)))
        .orderBy(asc(schema.departments.createdAt))
      return rows.map(mapDepartment)
    },
    async findDepartmentById(id) {
      const rows = await db
        .select()
        .from(schema.departments)
        .where(eq(schema.departments.id, id))
        .limit(1)
      return rows[0] ? mapDepartment(rows[0]) : null
    },
    async insertDepartment(record) {
      const rows = await db
        .insert(schema.departments)
        .values({
          id: record.id,
          userId: record.userId,
          name: record.name,
          version: record.version,
          createdAt: new Date(record.createdAt),
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .returning()
      return mapDepartment(rows[0]!)
    },
    async updateDepartment(record) {
      const rows = await db
        .update(schema.departments)
        .set({
          name: record.name,
          version: record.version,
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .where(
          and(eq(schema.departments.id, record.id), eq(schema.departments.userId, record.userId)),
        )
        .returning()
      return mapDepartment(rows[0]!)
    },

    // Items
    async listActiveItemsByUser(userId) {
      const rows = await db
        .select()
        .from(schema.items)
        .where(and(eq(schema.items.userId, userId), isNull(schema.items.deletedAt)))
        .orderBy(asc(schema.items.createdAt))
      return rows.map(mapItem)
    },
    async findItemById(id) {
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, id)).limit(1)
      return rows[0] ? mapItem(rows[0]) : null
    },
    async findActiveItemByUserAndBarcode(userId, barcodeId) {
      const rows = await db
        .select()
        .from(schema.items)
        .where(
          and(
            eq(schema.items.userId, userId),
            eq(schema.items.barcodeId, barcodeId),
            isNull(schema.items.deletedAt),
          ),
        )
        .limit(1)
      return rows[0] ? mapItem(rows[0]) : null
    },
    async insertItem(record) {
      const rows = await db
        .insert(schema.items)
        .values({
          id: record.id,
          userId: record.userId,
          barcodeId: record.barcodeId,
          name: record.name,
          price: record.price,
          taxType: record.taxType,
          isTaxIncluded: record.isTaxIncluded,
          allowQuantityChange: record.allowQuantityChange,
          allowDiscount: record.allowDiscount,
          allowCashlessDiscount: record.allowCashlessDiscount,
          deptId: record.deptId,
          isConsignment: record.isConsignment ?? false,
          consignorId: record.consignorId ?? null,
          version: record.version,
          createdAt: new Date(record.createdAt),
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .returning()
      return mapItem(rows[0]!)
    },
    async updateItem(record) {
      const rows = await db
        .update(schema.items)
        .set({
          barcodeId: record.barcodeId,
          name: record.name,
          price: record.price,
          taxType: record.taxType,
          isTaxIncluded: record.isTaxIncluded,
          allowQuantityChange: record.allowQuantityChange,
          allowDiscount: record.allowDiscount,
          allowCashlessDiscount: record.allowCashlessDiscount,
          deptId: record.deptId,
          isConsignment: record.isConsignment ?? false,
          consignorId: record.consignorId ?? null,
          version: record.version,
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .where(and(eq(schema.items.id, record.id), eq(schema.items.userId, record.userId)))
        .returning()
      return mapItem(rows[0]!)
    },

    // PaymentGroups
    async listActivePaymentGroupsByUser(userId) {
      const rows = await db
        .select()
        .from(schema.paymentGroups)
        .where(and(eq(schema.paymentGroups.userId, userId), isNull(schema.paymentGroups.deletedAt)))
        .orderBy(asc(schema.paymentGroups.weight), asc(schema.paymentGroups.createdAt))
      return rows.map(mapPaymentGroup)
    },
    async findPaymentGroupById(id) {
      const rows = await db
        .select()
        .from(schema.paymentGroups)
        .where(eq(schema.paymentGroups.id, id))
        .limit(1)
      return rows[0] ? mapPaymentGroup(rows[0]) : null
    },
    async insertPaymentGroup(record) {
      const rows = await db
        .insert(schema.paymentGroups)
        .values({
          id: record.id,
          userId: record.userId,
          name: record.name,
          color: record.color,
          weight: record.weight ?? 100,
          isActive: record.isActive,
          allowCashlessDiscount: record.allowCashlessDiscount,
          iconImageKey: record.iconImageKey,
          iconImageSha256: record.iconImageSha256,
          version: record.version,
          createdAt: new Date(record.createdAt),
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .returning()
      return mapPaymentGroup(rows[0]!)
    },
    async updatePaymentGroup(record) {
      const rows = await db
        .update(schema.paymentGroups)
        .set({
          name: record.name,
          color: record.color,
          weight: record.weight ?? 100,
          isActive: record.isActive,
          allowCashlessDiscount: record.allowCashlessDiscount,
          iconImageKey: record.iconImageKey,
          iconImageSha256: record.iconImageSha256,
          version: record.version,
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .where(
          and(
            eq(schema.paymentGroups.id, record.id),
            eq(schema.paymentGroups.userId, record.userId),
          ),
        )
        .returning()
      return mapPaymentGroup(rows[0]!)
    },

    // PaymentMethods
    async listActivePaymentMethodsByUser(userId) {
      const rows = await db
        .select()
        .from(schema.paymentMethods)
        .where(
          and(eq(schema.paymentMethods.userId, userId), isNull(schema.paymentMethods.deletedAt)),
        )
        .orderBy(asc(schema.paymentMethods.weight), asc(schema.paymentMethods.createdAt))
      return rows.map(mapPaymentMethod)
    },
    async findPaymentMethodById(id) {
      const rows = await db
        .select()
        .from(schema.paymentMethods)
        .where(eq(schema.paymentMethods.id, id))
        .limit(1)
      return rows[0] ? mapPaymentMethod(rows[0]) : null
    },
    async insertPaymentMethod(record) {
      const rows = await db
        .insert(schema.paymentMethods)
        .values({
          id: record.id,
          userId: record.userId,
          groupId: record.groupId,
          name: record.name,
          methodType: record.methodType,
          linkType: record.linkType,
          canIssueInvoice: record.canIssueInvoice,
          canDelete: record.canDelete,
          canUseSelfRegister: record.canUseSelfRegister,
          minAmount: record.minAmount,
          weight: record.weight ?? 100,
          isActive: record.isActive,
          walletAddress: record.walletAddress,
          contractAddress: record.contractAddress,
          chainId: record.chainId,
          tokenDecimals: record.tokenDecimals,
          iconImageKey: record.iconImageKey,
          iconImageSha256: record.iconImageSha256,
          version: record.version,
          createdAt: new Date(record.createdAt),
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .returning()
      return mapPaymentMethod(rows[0]!)
    },
    async updatePaymentMethod(record) {
      const rows = await db
        .update(schema.paymentMethods)
        .set({
          groupId: record.groupId,
          name: record.name,
          methodType: record.methodType,
          linkType: record.linkType,
          canIssueInvoice: record.canIssueInvoice,
          canDelete: record.canDelete,
          canUseSelfRegister: record.canUseSelfRegister,
          minAmount: record.minAmount,
          weight: record.weight ?? 100,
          isActive: record.isActive,
          walletAddress: record.walletAddress,
          contractAddress: record.contractAddress,
          chainId: record.chainId,
          tokenDecimals: record.tokenDecimals,
          iconImageKey: record.iconImageKey,
          iconImageSha256: record.iconImageSha256,
          version: record.version,
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .where(
          and(
            eq(schema.paymentMethods.id, record.id),
            eq(schema.paymentMethods.userId, record.userId),
          ),
        )
        .returning()
      return mapPaymentMethod(rows[0]!)
    },
  }
}

export function createDrizzleStoreMasterRepository(): StoreMasterRepository {
  const db = getDb()
  return {
    async hasOwnedActiveStore(userId, storeId) {
      const rows = await db
        .select({ id: schema.stores.id })
        .from(schema.stores)
        .where(
          and(
            eq(schema.stores.id, storeId),
            eq(schema.stores.userId, userId),
            isNull(schema.stores.deletedAt),
          ),
        )
        .limit(1)
      return rows.length > 0
    },

    // MenuKeys
    async listActiveMenuKeysByStore(userId, storeId) {
      const rows = await db
        .select()
        .from(schema.menuKeys)
        .where(
          and(
            eq(schema.menuKeys.userId, userId),
            eq(schema.menuKeys.storeId, storeId),
            isNull(schema.menuKeys.deletedAt),
          ),
        )
        .orderBy(asc(schema.menuKeys.weight), asc(schema.menuKeys.createdAt))
      return rows.map(mapMenuKey)
    },
    async findMenuKeyById(id) {
      const rows = await db.select().from(schema.menuKeys).where(eq(schema.menuKeys.id, id)).limit(1)
      return rows[0] ? mapMenuKey(rows[0]) : null
    },
    async insertMenuKey(record) {
      const rows = await db
        .insert(schema.menuKeys)
        .values({
          id: record.id,
          userId: record.userId,
          storeId: record.storeId,
          status: record.status,
          weight: record.weight,
          menuName: record.menuName,
          menuColor: record.menuColor,
          version: record.version,
          createdAt: new Date(record.createdAt),
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .returning()
      return mapMenuKey(rows[0]!)
    },
    async updateMenuKey(record) {
      const rows = await db
        .update(schema.menuKeys)
        .set({
          status: record.status,
          weight: record.weight,
          menuName: record.menuName,
          menuColor: record.menuColor,
          version: record.version,
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .where(and(eq(schema.menuKeys.id, record.id), eq(schema.menuKeys.userId, record.userId)))
        .returning()
      return mapMenuKey(rows[0]!)
    },

    // MenuKeyItems
    async listActiveMenuKeyItemsByStore(userId, storeId) {
      const rows = await db
        .select()
        .from(schema.menuKeyItems)
        .where(
          and(
            eq(schema.menuKeyItems.userId, userId),
            eq(schema.menuKeyItems.storeId, storeId),
            isNull(schema.menuKeyItems.deletedAt),
          ),
        )
        .orderBy(asc(schema.menuKeyItems.weight), asc(schema.menuKeyItems.createdAt))
      return rows.map(mapMenuKeyItem)
    },
    async findMenuKeyItemById(id) {
      const rows = await db
        .select()
        .from(schema.menuKeyItems)
        .where(eq(schema.menuKeyItems.id, id))
        .limit(1)
      return rows[0] ? mapMenuKeyItem(rows[0]) : null
    },
    async insertMenuKeyItem(record) {
      const rows = await db
        .insert(schema.menuKeyItems)
        .values({
          id: record.id,
          userId: record.userId,
          storeId: record.storeId,
          menuId: record.menuId,
          itemId: record.itemId,
          status: record.status,
          weight: record.weight,
          keyName: record.keyName,
          keyColor: record.keyColor,
          version: record.version,
          createdAt: new Date(record.createdAt),
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .returning()
      return mapMenuKeyItem(rows[0]!)
    },
    async updateMenuKeyItem(record) {
      const rows = await db
        .update(schema.menuKeyItems)
        .set({
          itemId: record.itemId,
          status: record.status,
          weight: record.weight,
          keyName: record.keyName,
          keyColor: record.keyColor,
          version: record.version,
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        .where(
          and(eq(schema.menuKeyItems.id, record.id), eq(schema.menuKeyItems.userId, record.userId)),
        )
        .returning()
      return mapMenuKeyItem(rows[0]!)
    },

    // BundleDiscountRules
    async listActiveBundleRulesByStore(userId, storeId) {
      const rules = await db
        .select()
        .from(schema.bundleDiscountRules)
        .where(
          and(
            eq(schema.bundleDiscountRules.userId, userId),
            eq(schema.bundleDiscountRules.storeId, storeId),
            isNull(schema.bundleDiscountRules.deletedAt),
          ),
        )
        .orderBy(asc(schema.bundleDiscountRules.createdAt))
      if (rules.length === 0) return []
      const ruleIds = rules.map(r => r.id)
      const childRows = await db
        .select()
        .from(schema.bundleDiscountRuleItems)
        .where(inArray(schema.bundleDiscountRuleItems.ruleId, ruleIds))
      const byRule = new Map<string, BundleDiscountRuleItemRecord[]>()
      for (const c of childRows) {
        const list = byRule.get(c.ruleId) ?? []
        list.push({
          id: c.id,
          ruleId: c.ruleId,
          targetType: c.targetType as 'item' | 'dept',
          targetId: c.targetId,
          requiredQuantity: c.requiredQuantity,
        })
        byRule.set(c.ruleId, list)
      }
      return rules.map(r => ({
        id: r.id,
        userId: r.userId,
        storeId: r.storeId,
        name: r.name,
        discountAmount: r.discountAmount,
        isActive: r.isActive,
        items: byRule.get(r.id) ?? [],
        version: r.version,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: toIso(r.deletedAt),
      }))
    },
    async findBundleRuleById(id) {
      const rows = await db
        .select()
        .from(schema.bundleDiscountRules)
        .where(eq(schema.bundleDiscountRules.id, id))
        .limit(1)
      const r = rows[0]
      if (!r) return null
      const childRows = await db
        .select()
        .from(schema.bundleDiscountRuleItems)
        .where(eq(schema.bundleDiscountRuleItems.ruleId, r.id))
      return {
        id: r.id,
        userId: r.userId,
        storeId: r.storeId,
        name: r.name,
        discountAmount: r.discountAmount,
        isActive: r.isActive,
        items: childRows.map(c => ({
          id: c.id,
          ruleId: c.ruleId,
          targetType: c.targetType as 'item' | 'dept',
          targetId: c.targetId,
          requiredQuantity: c.requiredQuantity,
        })),
        version: r.version,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: toIso(r.deletedAt),
      }
    },
    async insertBundleRule(record) {
      await db.transaction(async (tx) => {
        await tx.insert(schema.bundleDiscountRules).values({
          id: record.id,
          userId: record.userId,
          storeId: record.storeId,
          name: record.name,
          discountAmount: record.discountAmount,
          isActive: record.isActive,
          version: record.version,
          createdAt: new Date(record.createdAt),
          updatedAt: new Date(record.updatedAt),
          deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
        })
        if (record.items.length > 0) {
          await tx.insert(schema.bundleDiscountRuleItems).values(
            record.items.map(i => ({
              id: i.id,
              ruleId: record.id,
              targetType: i.targetType,
              targetId: i.targetId,
              requiredQuantity: i.requiredQuantity,
            })),
          )
        }
      })
      return record
    },
    async updateBundleRule(record) {
      await db.transaction(async (tx) => {
        await tx
          .update(schema.bundleDiscountRules)
          .set({
            name: record.name,
            discountAmount: record.discountAmount,
            isActive: record.isActive,
            version: record.version,
            updatedAt: new Date(record.updatedAt),
            deletedAt: record.deletedAt ? new Date(record.deletedAt) : null,
          })
          .where(
            and(
              eq(schema.bundleDiscountRules.id, record.id),
              eq(schema.bundleDiscountRules.userId, record.userId),
            ),
          )
        await tx
          .delete(schema.bundleDiscountRuleItems)
          .where(eq(schema.bundleDiscountRuleItems.ruleId, record.id))
        if (record.items.length > 0) {
          await tx.insert(schema.bundleDiscountRuleItems).values(
            record.items.map(i => ({
              id: i.id,
              ruleId: record.id,
              targetType: i.targetType,
              targetId: i.targetId,
              requiredQuantity: i.requiredQuantity,
            })),
          )
        }
      })
      return record
    },

    // CashlessDiscountSetting
    async findCashlessSettingByStore(userId, storeId) {
      const rows = await db
        .select()
        .from(schema.cashlessDiscountSettings)
        .where(
          and(
            eq(schema.cashlessDiscountSettings.storeId, storeId),
            eq(schema.cashlessDiscountSettings.userId, userId),
          ),
        )
        .limit(1)
      const r = rows[0]
      if (!r) return null
      return {
        storeId: r.storeId,
        userId: r.userId,
        isEnabled: r.isEnabled,
        discountType: r.discountType as 'percent' | 'amount',
        discountValue: r.discountValue,
        version: r.version,
        updatedAt: r.updatedAt.toISOString(),
      }
    },
    async upsertCashlessSetting(record) {
      const now = new Date(record.updatedAt)
      await db
        .insert(schema.cashlessDiscountSettings)
        .values({
          storeId: record.storeId,
          userId: record.userId,
          isEnabled: record.isEnabled,
          discountType: record.discountType,
          discountValue: record.discountValue,
          version: record.version,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: schema.cashlessDiscountSettings.storeId,
          set: {
            isEnabled: record.isEnabled,
            discountType: record.discountType,
            discountValue: record.discountValue,
            version: record.version,
            updatedAt: now,
          },
          where: eq(schema.cashlessDiscountSettings.userId, record.userId),
        })
      return record
    },
  }
}
