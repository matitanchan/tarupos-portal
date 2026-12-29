import { randomUUID } from 'node:crypto'
import type {
  AccountMasterRepository,
  ActiveStatus,
  DepartmentRecord,
  EmployeeRecord,
  ItemRecord,
  PaymentGroupRecord,
  PaymentMethodRecord,
} from './accountMasterService'
import { ServiceError } from './errors'

export const MAX_MENU_KEYS_PER_STORE = 50
export const MAX_MENU_KEY_ITEMS_PER_STORE = 500
export const MAX_BUNDLE_RULES_PER_STORE = 100

export interface MenuKeyRecord {
  id: string
  userId: string
  storeId: string
  status: ActiveStatus
  weight: number
  menuName: string
  menuColor: number
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface MenuKeyItemRecord {
  id: string
  userId: string
  storeId: string
  menuId: string
  itemId: string
  status: ActiveStatus
  weight: number
  keyName: string
  keyColor: number
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface BundleDiscountRuleItemRecord {
  id: string
  ruleId: string
  targetType: 'item' | 'dept'
  targetId: string
  requiredQuantity: number
}

export interface BundleDiscountRuleRecord {
  id: string
  userId: string
  storeId: string
  name: string
  discountAmount: number
  isActive: boolean
  items: BundleDiscountRuleItemRecord[]
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface CashlessDiscountSettingRecord {
  storeId: string
  userId: string
  isEnabled: boolean
  discountType: 'percent' | 'amount'
  discountValue: number
  version: number
  updatedAt: string
}

export interface StoreMasterRepository {
  hasOwnedActiveStore(userId: string, storeId: string): Promise<boolean>

  // MenuKeys
  listActiveMenuKeysByStore(userId: string, storeId: string): Promise<MenuKeyRecord[]>
  findMenuKeyById(id: string): Promise<MenuKeyRecord | null>
  insertMenuKey(record: MenuKeyRecord): Promise<MenuKeyRecord>
  updateMenuKey(record: MenuKeyRecord): Promise<MenuKeyRecord>

  // MenuKeyItems
  listActiveMenuKeyItemsByStore(userId: string, storeId: string): Promise<MenuKeyItemRecord[]>
  findMenuKeyItemById(id: string): Promise<MenuKeyItemRecord | null>
  insertMenuKeyItem(record: MenuKeyItemRecord): Promise<MenuKeyItemRecord>
  updateMenuKeyItem(record: MenuKeyItemRecord): Promise<MenuKeyItemRecord>

  // BundleDiscountRules
  listActiveBundleRulesByStore(userId: string, storeId: string): Promise<BundleDiscountRuleRecord[]>
  findBundleRuleById(id: string): Promise<BundleDiscountRuleRecord | null>
  insertBundleRule(record: BundleDiscountRuleRecord): Promise<BundleDiscountRuleRecord>
  updateBundleRule(record: BundleDiscountRuleRecord): Promise<BundleDiscountRuleRecord>

  // CashlessDiscountSetting
  findCashlessSettingByStore(userId: string, storeId: string): Promise<CashlessDiscountSettingRecord | null>
  upsertCashlessSetting(record: CashlessDiscountSettingRecord): Promise<CashlessDiscountSettingRecord>
}

export function createInMemoryStoreMasterRepository(seed: {
  ownedStores?: Array<{ id: string; userId: string }>
} = {}): StoreMasterRepository {
  const ownedStores = new Set((seed.ownedStores ?? []).map(s => `${s.userId}:${s.id}`))
  const menuKeys = new Map<string, MenuKeyRecord>()
  const menuKeyItems = new Map<string, MenuKeyItemRecord>()
  const bundleRules = new Map<string, BundleDiscountRuleRecord>()
  const cashlessSettings = new Map<string, CashlessDiscountSettingRecord>()

  return {
    async hasOwnedActiveStore(userId, storeId) {
      return ownedStores.has(`${userId}:${storeId}`)
    },

    async listActiveMenuKeysByStore(userId, storeId) {
      return [...menuKeys.values()]
        .filter(r => r.userId === userId && r.storeId === storeId && r.deletedAt === null)
        .sort((a, b) => a.weight - b.weight)
        .map(r => ({ ...r }))
    },
    async findMenuKeyById(id) {
      const r = menuKeys.get(id)
      return r ? { ...r } : null
    },
    async insertMenuKey(record) {
      menuKeys.set(record.id, { ...record })
      return { ...record }
    },
    async updateMenuKey(record) {
      menuKeys.set(record.id, { ...record })
      return { ...record }
    },

    async listActiveMenuKeyItemsByStore(userId, storeId) {
      return [...menuKeyItems.values()]
        .filter(r => r.userId === userId && r.storeId === storeId && r.deletedAt === null)
        .sort((a, b) => a.weight - b.weight)
        .map(r => ({ ...r }))
    },
    async findMenuKeyItemById(id) {
      const r = menuKeyItems.get(id)
      return r ? { ...r } : null
    },
    async insertMenuKeyItem(record) {
      menuKeyItems.set(record.id, { ...record })
      return { ...record }
    },
    async updateMenuKeyItem(record) {
      menuKeyItems.set(record.id, { ...record })
      return { ...record }
    },

    async listActiveBundleRulesByStore(userId, storeId) {
      return [...bundleRules.values()]
        .filter(r => r.userId === userId && r.storeId === storeId && r.deletedAt === null)
        .map(r => ({ ...r, items: r.items.map(i => ({ ...i })) }))
    },
    async findBundleRuleById(id) {
      const r = bundleRules.get(id)
      return r ? { ...r, items: r.items.map(i => ({ ...i })) } : null
    },
    async insertBundleRule(record) {
      bundleRules.set(record.id, { ...record, items: record.items.map(i => ({ ...i })) })
      return { ...record, items: record.items.map(i => ({ ...i })) }
    },
    async updateBundleRule(record) {
      bundleRules.set(record.id, { ...record, items: record.items.map(i => ({ ...i })) })
      return { ...record, items: record.items.map(i => ({ ...i })) }
    },

    async findCashlessSettingByStore(userId, storeId) {
      const r = cashlessSettings.get(storeId)
      if (!r || r.userId !== userId) return null
      return { ...r }
    },
    async upsertCashlessSetting(record) {
      cashlessSettings.set(record.storeId, { ...record })
      return { ...record }
    },
  }
}

async function assertOwnedStore(repo: StoreMasterRepository, userId: string, storeId: string) {
  const ok = await repo.hasOwnedActiveStore(userId, storeId)
  if (!ok) {
    throw new ServiceError('NOT_FOUND', '対象のサークルが見つかりません。')
  }
}

// --- MenuKeys ---

export async function createMenuKeyForStore(
  repo: StoreMasterRepository,
  userId: string,
  storeId: string,
  input: { menuName: string; menuColor: number; weight?: number; status?: ActiveStatus },
): Promise<MenuKeyRecord> {
  await assertOwnedStore(repo, userId, storeId)
  const existing = await repo.listActiveMenuKeysByStore(userId, storeId)
  if (existing.length >= MAX_MENU_KEYS_PER_STORE) {
    throw new ServiceError('VALIDATION_ERROR', `メニューキーの上限（${MAX_MENU_KEYS_PER_STORE} 件）に達しています。`)
  }
  const now = new Date().toISOString()
  return repo.insertMenuKey({
    id: randomUUID(),
    userId,
    storeId,
    status: input.status ?? 'active',
    weight: input.weight ?? 100,
    menuName: input.menuName.trim(),
    menuColor: input.menuColor,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  })
}

export async function updateMenuKeyForStore(
  repo: StoreMasterRepository,
  userId: string,
  storeId: string,
  menuKeyId: string,
  input: { menuName?: string; menuColor?: number; weight?: number; status?: ActiveStatus },
): Promise<MenuKeyRecord> {
  await assertOwnedStore(repo, userId, storeId)
  const target = await repo.findMenuKeyById(menuKeyId)
  if (!target || target.deletedAt !== null || target.userId !== userId || target.storeId !== storeId) {
    throw new ServiceError('NOT_FOUND', '対象のメニューキーが見つかりません。')
  }
  return repo.updateMenuKey({
    ...target,
    menuName: input.menuName !== undefined ? input.menuName.trim() : target.menuName,
    menuColor: input.menuColor ?? target.menuColor,
    weight: input.weight ?? target.weight,
    status: input.status ?? target.status,
    version: target.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function softDeleteMenuKeyForStore(
  repo: StoreMasterRepository,
  userId: string,
  storeId: string,
  menuKeyId: string,
): Promise<void> {
  await assertOwnedStore(repo, userId, storeId)
  const target = await repo.findMenuKeyById(menuKeyId)
  if (!target || target.deletedAt !== null || target.userId !== userId || target.storeId !== storeId) {
    throw new ServiceError('NOT_FOUND', '対象のメニューキーが見つかりません。')
  }
  const now = new Date().toISOString()
  await repo.updateMenuKey({ ...target, version: target.version + 1, updatedAt: now, deletedAt: now })
}

// --- MenuKeyItems ---

export async function createMenuKeyItemForStore(
  storeRepo: StoreMasterRepository,
  accountRepo: AccountMasterRepository,
  userId: string,
  storeId: string,
  menuId: string,
  input: { itemId: string; keyName: string; keyColor: number; weight?: number; status?: ActiveStatus },
): Promise<MenuKeyItemRecord> {
  await assertOwnedStore(storeRepo, userId, storeId)
  const parentMenu = await storeRepo.findMenuKeyById(menuId)
  if (
    !parentMenu ||
    parentMenu.deletedAt !== null ||
    parentMenu.userId !== userId ||
    parentMenu.storeId !== storeId
  ) {
    throw new ServiceError('NOT_FOUND', '指定されたメニューキーが見つかりません。')
  }

  const ownedItem = await accountRepo.findItemById(input.itemId)
  if (!ownedItem || ownedItem.deletedAt !== null || ownedItem.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '指定された商品が見つかりません。')
  }

  const existing = await storeRepo.listActiveMenuKeyItemsByStore(userId, storeId)
  if (existing.length >= MAX_MENU_KEY_ITEMS_PER_STORE) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      `メニューキー項目の上限（${MAX_MENU_KEY_ITEMS_PER_STORE} 件）に達しています。`,
    )
  }

  const now = new Date().toISOString()
  return storeRepo.insertMenuKeyItem({
    id: randomUUID(),
    userId,
    storeId,
    menuId,
    itemId: input.itemId,
    status: input.status ?? 'active',
    weight: input.weight ?? 100,
    keyName: input.keyName.trim(),
    keyColor: input.keyColor,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  })
}

export async function updateMenuKeyItemForStore(
  storeRepo: StoreMasterRepository,
  accountRepo: AccountMasterRepository,
  userId: string,
  storeId: string,
  menuId: string,
  menuKeyItemId: string,
  input: { itemId?: string; keyName?: string; keyColor?: number; weight?: number; status?: ActiveStatus },
): Promise<MenuKeyItemRecord> {
  await assertOwnedStore(storeRepo, userId, storeId)
  const target = await storeRepo.findMenuKeyItemById(menuKeyItemId)
  if (
    !target ||
    target.deletedAt !== null ||
    target.userId !== userId ||
    target.storeId !== storeId ||
    target.menuId !== menuId
  ) {
    throw new ServiceError('NOT_FOUND', '対象のメニューキー項目が見つかりません。')
  }

  const nextItemId = input.itemId ?? target.itemId
  if (nextItemId !== target.itemId) {
    const ownedItem = await accountRepo.findItemById(nextItemId)
    if (!ownedItem || ownedItem.deletedAt !== null || ownedItem.userId !== userId) {
      throw new ServiceError('NOT_FOUND', '指定された商品が見つかりません。')
    }
  }

  return storeRepo.updateMenuKeyItem({
    ...target,
    itemId: nextItemId,
    keyName: input.keyName !== undefined ? input.keyName.trim() : target.keyName,
    keyColor: input.keyColor ?? target.keyColor,
    weight: input.weight ?? target.weight,
    status: input.status ?? target.status,
    version: target.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function softDeleteMenuKeyItemForStore(
  storeRepo: StoreMasterRepository,
  userId: string,
  storeId: string,
  menuId: string,
  menuKeyItemId: string,
): Promise<void> {
  await assertOwnedStore(storeRepo, userId, storeId)
  const target = await storeRepo.findMenuKeyItemById(menuKeyItemId)
  if (
    !target ||
    target.deletedAt !== null ||
    target.userId !== userId ||
    target.storeId !== storeId ||
    target.menuId !== menuId
  ) {
    throw new ServiceError('NOT_FOUND', '対象のメニューキー項目が見つかりません。')
  }
  const now = new Date().toISOString()
  await storeRepo.updateMenuKeyItem({
    ...target,
    version: target.version + 1,
    updatedAt: now,
    deletedAt: now,
  })
}

// --- BundleDiscounts ---

async function assertBundleTargetsOwned(
  accountRepo: AccountMasterRepository,
  userId: string,
  items: Array<{ targetType: 'item' | 'dept'; targetId: string; requiredQuantity: number }>,
) {
  for (const cond of items) {
    if (cond.targetType === 'item') {
      const found = await accountRepo.findItemById(cond.targetId)
      if (!found || found.deletedAt !== null || found.userId !== userId) {
        throw new ServiceError('NOT_FOUND', '指定された対象商品が見つかりません。')
      }
    } else {
      const found = await accountRepo.findDepartmentById(cond.targetId)
      if (!found || found.deletedAt !== null || found.userId !== userId) {
        throw new ServiceError('NOT_FOUND', '指定された対象部門が見つかりません。')
      }
    }
  }
}

export async function createBundleDiscountForStore(
  storeRepo: StoreMasterRepository,
  accountRepo: AccountMasterRepository,
  userId: string,
  storeId: string,
  input: {
    name: string
    discountAmount: number
    isActive?: boolean
    items: Array<{ targetType: 'item' | 'dept'; targetId: string; requiredQuantity: number }>
  },
): Promise<BundleDiscountRuleRecord> {
  await assertOwnedStore(storeRepo, userId, storeId)
  if (input.items.length === 0) {
    throw new ServiceError('VALIDATION_ERROR', '構成条件を 1 件以上指定してください。')
  }
  const existing = await storeRepo.listActiveBundleRulesByStore(userId, storeId)
  if (existing.length >= MAX_BUNDLE_RULES_PER_STORE) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      `バンドル割引ルールの上限（${MAX_BUNDLE_RULES_PER_STORE} 件）に達しています。`,
    )
  }

  await assertBundleTargetsOwned(accountRepo, userId, input.items)

  const ruleId = randomUUID()
  const now = new Date().toISOString()
  return storeRepo.insertBundleRule({
    id: ruleId,
    userId,
    storeId,
    name: input.name.trim(),
    discountAmount: input.discountAmount,
    isActive: input.isActive ?? true,
    items: input.items.map(i => ({
      id: randomUUID(),
      ruleId,
      targetType: i.targetType,
      targetId: i.targetId,
      requiredQuantity: i.requiredQuantity,
    })),
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  })
}

export async function updateBundleDiscountForStore(
  storeRepo: StoreMasterRepository,
  accountRepo: AccountMasterRepository,
  userId: string,
  storeId: string,
  ruleId: string,
  input: {
    name?: string
    discountAmount?: number
    isActive?: boolean
    items?: Array<{ targetType: 'item' | 'dept'; targetId: string; requiredQuantity: number }>
  },
): Promise<BundleDiscountRuleRecord> {
  await assertOwnedStore(storeRepo, userId, storeId)
  const target = await storeRepo.findBundleRuleById(ruleId)
  if (!target || target.deletedAt !== null || target.userId !== userId || target.storeId !== storeId) {
    throw new ServiceError('NOT_FOUND', '対象のバンドル割引ルールが見つかりません。')
  }

  let nextItems = target.items
  if (input.items !== undefined) {
    if (input.items.length === 0) {
      throw new ServiceError('VALIDATION_ERROR', '構成条件を 1 件以上指定してください。')
    }
    await assertBundleTargetsOwned(accountRepo, userId, input.items)
    nextItems = input.items.map(i => ({
      id: randomUUID(),
      ruleId: target.id,
      targetType: i.targetType,
      targetId: i.targetId,
      requiredQuantity: i.requiredQuantity,
    }))
  }

  return storeRepo.updateBundleRule({
    ...target,
    name: input.name !== undefined ? input.name.trim() : target.name,
    discountAmount: input.discountAmount ?? target.discountAmount,
    isActive: input.isActive ?? target.isActive,
    items: nextItems,
    version: target.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function softDeleteBundleDiscountForStore(
  storeRepo: StoreMasterRepository,
  userId: string,
  storeId: string,
  ruleId: string,
): Promise<void> {
  await assertOwnedStore(storeRepo, userId, storeId)
  const target = await storeRepo.findBundleRuleById(ruleId)
  if (!target || target.deletedAt !== null || target.userId !== userId || target.storeId !== storeId) {
    throw new ServiceError('NOT_FOUND', '対象のバンドル割引ルールが見つかりません。')
  }
  const now = new Date().toISOString()
  await storeRepo.updateBundleRule({
    ...target,
    version: target.version + 1,
    updatedAt: now,
    deletedAt: now,
  })
}

// --- CashlessDiscountSetting ---

export async function getCashlessDiscountForStore(
  storeRepo: StoreMasterRepository,
  userId: string,
  storeId: string,
): Promise<CashlessDiscountSettingRecord> {
  await assertOwnedStore(storeRepo, userId, storeId)
  const existing = await storeRepo.findCashlessSettingByStore(userId, storeId)
  if (existing) return existing
  return {
    storeId,
    userId,
    isEnabled: false,
    discountType: 'percent',
    discountValue: 0,
    version: 1,
    updatedAt: new Date().toISOString(),
  }
}

export async function upsertCashlessDiscountForStore(
  storeRepo: StoreMasterRepository,
  userId: string,
  storeId: string,
  input: {
    isEnabled: boolean
    discountType: 'percent' | 'amount'
    discountValue: number
  },
): Promise<CashlessDiscountSettingRecord> {
  await assertOwnedStore(storeRepo, userId, storeId)
  if (input.discountValue < 0) {
    throw new ServiceError('VALIDATION_ERROR', '値引値は 0 以上で指定してください。')
  }
  if (input.discountType === 'percent' && input.discountValue > 100) {
    throw new ServiceError('VALIDATION_ERROR', '割引率（percent）は 0〜100 の範囲で指定してください。')
  }

  const existing = await storeRepo.findCashlessSettingByStore(userId, storeId)
  const nextVersion = existing ? existing.version + 1 : 1
  return storeRepo.upsertCashlessSetting({
    storeId,
    userId,
    isEnabled: input.isEnabled,
    discountType: input.discountType,
    discountValue: input.discountValue,
    version: nextVersion,
    updatedAt: new Date().toISOString(),
  })
}

// --- POS 一括同期ペイロード ---

export interface PosMastersPayload {
  storeId: string
  syncedAt: string
  accountMasters: {
    employees: EmployeeRecord[]
    departments: DepartmentRecord[]
    items: ItemRecord[]
    paymentGroups: PaymentGroupRecord[]
    paymentMethods: PaymentMethodRecord[]
  }
  storeMasters: {
    menuKeys: MenuKeyRecord[]
    menuKeyItems: MenuKeyItemRecord[]
    bundleDiscountRules: BundleDiscountRuleRecord[]
    cashlessDiscountSetting: CashlessDiscountSettingRecord
  }
}

export async function buildPosMastersPayload(
  accountRepo: AccountMasterRepository,
  storeRepo: StoreMasterRepository,
  userId: string,
  storeId: string,
): Promise<PosMastersPayload> {
  await assertOwnedStore(storeRepo, userId, storeId)

  const [
    employees,
    departments,
    items,
    paymentGroups,
    paymentMethods,
    menuKeys,
    menuKeyItems,
    bundleDiscountRules,
    cashlessDiscountSetting,
  ] = await Promise.all([
    accountRepo.listActiveEmployeesByUser(userId),
    accountRepo.listActiveDepartmentsByUser(userId),
    accountRepo.listActiveItemsByUser(userId),
    accountRepo.listActivePaymentGroupsByUser(userId),
    accountRepo.listActivePaymentMethodsByUser(userId),
    storeRepo.listActiveMenuKeysByStore(userId, storeId),
    storeRepo.listActiveMenuKeyItemsByStore(userId, storeId),
    storeRepo.listActiveBundleRulesByStore(userId, storeId),
    getCashlessDiscountForStore(storeRepo, userId, storeId),
  ])

  return {
    storeId,
    syncedAt: new Date().toISOString(),
    accountMasters: {
      employees,
      departments,
      items,
      paymentGroups,
      paymentMethods,
    },
    storeMasters: {
      menuKeys,
      menuKeyItems,
      bundleDiscountRules,
      cashlessDiscountSetting,
    },
  }
}
