import { createHash } from 'node:crypto'
import type { AccountMasterRepository } from './accountMasterService'
import { ServiceError } from './errors'
import type { PosMasterPushInput } from './posMasterPushSchema'
import {
  buildPosMastersPayload,
  type PosMastersPayload,
  type StoreMasterRepository,
} from './storeMasterService'

function isCashGroupName(name: string): boolean {
  const n = name.trim().toLowerCase()
  return n === '現金' || n === 'cash'
}

/**
 * PosMastersPayload の決定的な内容ハッシュ（ETag）を算出する。
 * `syncedAt` を除外し、実データに変化がない場合は同一 ETag を返す。
 */
export function computePosMastersEtag(payload: PosMastersPayload): string {
  const canonical = JSON.stringify({
    storeId: payload.storeId,
    accountMasters: payload.accountMasters,
    storeMasters: payload.storeMasters,
  })
  return createHash('sha256').update(canonical).digest('hex')
}

/**
 * POS 端末からの一括 Push（後勝ち）をストコンへ反映し、最新スナップショット＋ETag を返す。
 * - storeId の所有者検証（IDOR 防止）
 * - 内部ロール selfCheckout は保護（消去・上書きしない）
 * - 現金グループは allowCashlessDiscount=false を強制
 */
export async function applyPosMasterPush(
  accountRepo: AccountMasterRepository,
  storeRepo: StoreMasterRepository,
  userId: string,
  input: PosMasterPushInput,
): Promise<{ payload: PosMastersPayload; etag: string }> {
  const ownsStore = await storeRepo.hasOwnedActiveStore(userId, input.storeId)
  if (!ownsStore) {
    throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
  }

  const now = new Date().toISOString()

  // 1. Employees (selfCheckout を除く)
  const existingEmps = await accountRepo.listActiveEmployeesByUser(userId)
  const incomingEmpIds = new Set(input.accountMasters.employees.map(e => e.id))
  for (const old of existingEmps) {
    if (old.userRole === 'selfCheckout') continue
    if (!incomingEmpIds.has(old.id)) {
      await accountRepo.updateEmployee({
        ...old,
        version: old.version + 1,
        updatedAt: now,
        deletedAt: now,
      })
    }
  }
  for (const emp of input.accountMasters.employees) {
    const existing = await accountRepo.findEmployeeById(emp.id)
    if (existing && existing.userId !== userId) {
      throw new ServiceError('FORBIDDEN', '他アカウントの従業員 ID は指定できません。')
    }
    if (existing && existing.userRole === 'selfCheckout') continue
    if (existing) {
      await accountRepo.updateEmployee({
        ...existing,
        name: emp.name,
        userRole: emp.userRole,
        manualId: emp.manualId,
        barcodeId: emp.barcodeId,
        passcodeHash: emp.passcodeHash || existing.passcodeHash,
        status: emp.status,
        version: existing.version + 1,
        updatedAt: now,
        deletedAt: null,
      })
    } else {
      await accountRepo.insertEmployee({
        id: emp.id,
        userId,
        name: emp.name,
        userRole: emp.userRole,
        manualId: emp.manualId,
        barcodeId: emp.barcodeId,
        passcodeHash: emp.passcodeHash,
        status: emp.status,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
    }
  }

  // 2. Departments
  const existingDepts = await accountRepo.listActiveDepartmentsByUser(userId)
  const incomingDeptIds = new Set(input.accountMasters.departments.map(d => d.id))
  for (const old of existingDepts) {
    if (!incomingDeptIds.has(old.id)) {
      await accountRepo.updateDepartment({
        ...old,
        version: old.version + 1,
        updatedAt: now,
        deletedAt: now,
      })
    }
  }
  for (const d of input.accountMasters.departments) {
    const existing = await accountRepo.findDepartmentById(d.id)
    if (existing && existing.userId !== userId) {
      throw new ServiceError('FORBIDDEN', '他アカウントの部門 ID は指定できません。')
    }
    if (existing) {
      await accountRepo.updateDepartment({
        ...existing,
        name: d.name,
        version: existing.version + 1,
        updatedAt: now,
        deletedAt: null,
      })
    } else {
      await accountRepo.insertDepartment({
        id: d.id,
        userId,
        name: d.name,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
    }
  }

  // 3. Items
  const existingItems = await accountRepo.listActiveItemsByUser(userId)
  const incomingItemIds = new Set(input.accountMasters.items.map(i => i.id))
  for (const old of existingItems) {
    if (!incomingItemIds.has(old.id)) {
      await accountRepo.updateItem({
        ...old,
        version: old.version + 1,
        updatedAt: now,
        deletedAt: now,
      })
    }
  }
  for (const it of input.accountMasters.items) {
    const safeDeptId = it.deptId && incomingDeptIds.has(it.deptId) ? it.deptId : null
    const existing = await accountRepo.findItemById(it.id)
    if (existing && existing.userId !== userId) {
      throw new ServiceError('FORBIDDEN', '他アカウントの商品 ID は指定できません。')
    }
    if (existing) {
      await accountRepo.updateItem({
        ...existing,
        barcodeId: it.barcodeId ?? null,
        name: it.name,
        price: it.price,
        taxType: it.taxType ?? null,
        isTaxIncluded: it.isTaxIncluded,
        allowQuantityChange: it.allowQuantityChange,
        allowDiscount: it.allowDiscount,
        allowCashlessDiscount: it.allowCashlessDiscount,
        deptId: safeDeptId,
        version: existing.version + 1,
        updatedAt: now,
        deletedAt: null,
      })
    } else {
      await accountRepo.insertItem({
        id: it.id,
        userId,
        barcodeId: it.barcodeId ?? null,
        name: it.name,
        price: it.price,
        taxType: it.taxType ?? null,
        isTaxIncluded: it.isTaxIncluded,
        allowQuantityChange: it.allowQuantityChange,
        allowDiscount: it.allowDiscount,
        allowCashlessDiscount: it.allowCashlessDiscount,
        deptId: safeDeptId,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
    }
  }

  // 4. PaymentGroups
  const existingGroups = await accountRepo.listActivePaymentGroupsByUser(userId)
  const incomingGroupIds = new Set(input.accountMasters.paymentGroups.map(g => g.id))
  for (const old of existingGroups) {
    if (!incomingGroupIds.has(old.id)) {
      await accountRepo.updatePaymentGroup({
        ...old,
        version: old.version + 1,
        updatedAt: now,
        deletedAt: now,
      })
    }
  }
  for (const g of input.accountMasters.paymentGroups) {
    const existing = await accountRepo.findPaymentGroupById(g.id)
    if (existing && existing.userId !== userId) {
      throw new ServiceError('FORBIDDEN', '他アカウントの決済グループ ID は指定できません。')
    }
    const allowCashless = isCashGroupName(g.name) ? false : g.allowCashlessDiscount
    if (existing) {
      await accountRepo.updatePaymentGroup({
        ...existing,
        name: g.name,
        color: g.color,
        weight: g.weight,
        isActive: g.isActive,
        allowCashlessDiscount: allowCashless,
        version: existing.version + 1,
        updatedAt: now,
        deletedAt: null,
      })
    } else {
      await accountRepo.insertPaymentGroup({
        id: g.id,
        userId,
        name: g.name,
        color: g.color,
        weight: g.weight,
        isActive: g.isActive,
        allowCashlessDiscount: allowCashless,
        iconImageKey: null,
        iconImageSha256: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
    }
  }

  // 5. PaymentMethods
  const existingMethods = await accountRepo.listActivePaymentMethodsByUser(userId)
  const incomingMethodIds = new Set(input.accountMasters.paymentMethods.map(m => m.id))
  for (const old of existingMethods) {
    if (!incomingMethodIds.has(old.id)) {
      await accountRepo.updatePaymentMethod({
        ...old,
        version: old.version + 1,
        updatedAt: now,
        deletedAt: now,
      })
    }
  }
  for (const m of input.accountMasters.paymentMethods) {
    if (!incomingGroupIds.has(m.groupId)) continue
    const existing = await accountRepo.findPaymentMethodById(m.id)
    if (existing && existing.userId !== userId) {
      throw new ServiceError('FORBIDDEN', '他アカウントの決済方法 ID は指定できません。')
    }
    if (existing) {
      await accountRepo.updatePaymentMethod({
        ...existing,
        groupId: m.groupId,
        name: m.name,
        methodType: m.methodType,
        linkType: m.linkType,
        canIssueInvoice: m.canIssueInvoice,
        canDelete: m.canDelete,
        canUseSelfRegister: m.canUseSelfRegister,
        minAmount: m.minAmount,
        weight: m.weight,
        isActive: m.isActive,
        walletAddress: m.walletAddress ?? null,
        contractAddress: m.contractAddress ?? null,
        chainId: m.chainId ?? null,
        tokenDecimals: m.tokenDecimals ?? null,
        version: existing.version + 1,
        updatedAt: now,
        deletedAt: null,
      })
    } else {
      await accountRepo.insertPaymentMethod({
        id: m.id,
        userId,
        groupId: m.groupId,
        name: m.name,
        methodType: m.methodType,
        linkType: m.linkType,
        canIssueInvoice: m.canIssueInvoice,
        canDelete: m.canDelete,
        canUseSelfRegister: m.canUseSelfRegister,
        minAmount: m.minAmount,
        weight: m.weight,
        isActive: m.isActive,
        walletAddress: m.walletAddress ?? null,
        contractAddress: m.contractAddress ?? null,
        chainId: m.chainId ?? null,
        tokenDecimals: m.tokenDecimals ?? null,
        iconImageKey: null,
        iconImageSha256: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
    }
  }

  // 6. Store-scoped: MenuKeys
  const existingMenuKeys = await storeRepo.listActiveMenuKeysByStore(userId, input.storeId)
  const incomingMenuKeyIds = new Set(input.storeMasters.menuKeys.map(m => m.id))
  for (const old of existingMenuKeys) {
    if (!incomingMenuKeyIds.has(old.id)) {
      await storeRepo.updateMenuKey({
        ...old,
        version: old.version + 1,
        updatedAt: now,
        deletedAt: now,
      })
    }
  }
  for (const mk of input.storeMasters.menuKeys) {
    const existing = await storeRepo.findMenuKeyById(mk.id)
    if (existing && (existing.userId !== userId || existing.storeId !== input.storeId)) {
      throw new ServiceError('FORBIDDEN', '他サークルのメニューキー ID は指定できません。')
    }
    if (existing) {
      await storeRepo.updateMenuKey({
        ...existing,
        status: mk.status,
        weight: mk.weight,
        menuName: mk.menuName,
        menuColor: mk.menuColor,
        version: existing.version + 1,
        updatedAt: now,
        deletedAt: null,
      })
    } else {
      await storeRepo.insertMenuKey({
        id: mk.id,
        userId,
        storeId: input.storeId,
        status: mk.status,
        weight: mk.weight,
        menuName: mk.menuName,
        menuColor: mk.menuColor,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
    }
  }

  // 7. Store-scoped: MenuKeyItems
  const existingKeyItems = await storeRepo.listActiveMenuKeyItemsByStore(userId, input.storeId)
  const incomingKeyItemIds = new Set(input.storeMasters.menuKeyItems.map(m => m.id))
  for (const old of existingKeyItems) {
    if (!incomingKeyItemIds.has(old.id)) {
      await storeRepo.updateMenuKeyItem({
        ...old,
        version: old.version + 1,
        updatedAt: now,
        deletedAt: now,
      })
    }
  }
  for (const mki of input.storeMasters.menuKeyItems) {
    if (!incomingMenuKeyIds.has(mki.menuId) || !incomingItemIds.has(mki.itemId)) continue
    const existing = await storeRepo.findMenuKeyItemById(mki.id)
    if (existing && (existing.userId !== userId || existing.storeId !== input.storeId)) {
      throw new ServiceError('FORBIDDEN', '他サークルのメニューキー項目 ID は指定できません。')
    }
    if (existing) {
      await storeRepo.updateMenuKeyItem({
        ...existing,
        itemId: mki.itemId,
        status: mki.status,
        weight: mki.weight,
        keyName: mki.keyName,
        keyColor: mki.keyColor,
        version: existing.version + 1,
        updatedAt: now,
        deletedAt: null,
      })
    } else {
      await storeRepo.insertMenuKeyItem({
        id: mki.id,
        userId,
        storeId: input.storeId,
        menuId: mki.menuId,
        itemId: mki.itemId,
        status: mki.status,
        weight: mki.weight,
        keyName: mki.keyName,
        keyColor: mki.keyColor,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
    }
  }

  // 8. Store-scoped: BundleDiscountRules
  const existingRules = await storeRepo.listActiveBundleRulesByStore(userId, input.storeId)
  const incomingRuleIds = new Set(input.storeMasters.bundleDiscountRules.map(r => r.id))
  for (const old of existingRules) {
    if (!incomingRuleIds.has(old.id)) {
      await storeRepo.updateBundleRule({
        ...old,
        version: old.version + 1,
        updatedAt: now,
        deletedAt: now,
      })
    }
  }
  for (const rule of input.storeMasters.bundleDiscountRules) {
    const existing = await storeRepo.findBundleRuleById(rule.id)
    if (existing && (existing.userId !== userId || existing.storeId !== input.storeId)) {
      throw new ServiceError('FORBIDDEN', '他サークルの割引ルール ID は指定できません。')
    }
    const validChildren = rule.items
      .filter(c =>
        c.targetType === 'item'
          ? incomingItemIds.has(c.targetId)
          : incomingDeptIds.has(c.targetId),
      )
      .map(c => ({
        id: c.id,
        ruleId: rule.id,
        targetType: c.targetType,
        targetId: c.targetId,
        requiredQuantity: c.requiredQuantity,
      }))
    if (existing) {
      await storeRepo.updateBundleRule({
        ...existing,
        name: rule.name,
        discountAmount: rule.discountAmount,
        isActive: rule.isActive,
        items: validChildren,
        version: existing.version + 1,
        updatedAt: now,
        deletedAt: null,
      })
    } else {
      await storeRepo.insertBundleRule({
        id: rule.id,
        userId,
        storeId: input.storeId,
        name: rule.name,
        discountAmount: rule.discountAmount,
        isActive: rule.isActive,
        items: validChildren,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
    }
  }

  // 9. Store-scoped: CashlessDiscountSetting
  const existingCashless = await storeRepo.findCashlessSettingByStore(userId, input.storeId)
  await storeRepo.upsertCashlessSetting({
    storeId: input.storeId,
    userId,
    isEnabled: input.storeMasters.cashlessDiscountSetting.isEnabled,
    discountType: input.storeMasters.cashlessDiscountSetting.discountType,
    discountValue: input.storeMasters.cashlessDiscountSetting.discountValue,
    version: existingCashless ? existingCashless.version + 1 : 1,
    updatedAt: now,
  })

  const payload = await buildPosMastersPayload(accountRepo, storeRepo, userId, input.storeId)
  const etag = computePosMastersEtag(payload)
  return { payload, etag }
}
