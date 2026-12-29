import { randomUUID } from 'node:crypto'
import { hashEmployeePasscode } from '../utils/passcodeHash'
import { ServiceError } from './errors'

export const MAX_EMPLOYEES_PER_USER = 100
export const MAX_DEPARTMENTS_PER_USER = 100
export const MAX_ITEMS_PER_USER = 2000
export const MAX_PAYMENT_GROUPS_PER_USER = 50
export const MAX_PAYMENT_METHODS_PER_USER = 200

export type EmployeeRole = 'admin' | 'settlement' | 'user' | 'staff' | 'selfCheckout'
export type ActiveStatus = 'active' | 'inactive'

export interface EmployeeRecord {
  id: string
  userId: string
  name: string
  userRole: EmployeeRole
  manualId: string
  barcodeId: string
  passcodeHash: string
  status: ActiveStatus
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface AdminEmployeeDto {
  id: string
  userId: string
  name: string
  userRole: EmployeeRole
  manualId: string
  barcodeId: string
  hasPasscode: boolean
  status: ActiveStatus
  version: number
  createdAt: string
  updatedAt: string
}

export interface DepartmentRecord {
  id: string
  userId: string
  name: string
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface ItemRecord {
  id: string
  userId: string
  barcodeId: string | null
  name: string
  price: number
  taxType: string | null
  isTaxIncluded: boolean
  allowQuantityChange: boolean
  allowDiscount: boolean
  allowCashlessDiscount: boolean
  deptId: string | null
  isConsignment?: boolean
  consignorId?: string | null
  digitalDlEnabled?: boolean
  digitalDlSeq?: number | null
  digitalDlPdfFilename?: string | null
  digitalDlPdfSize?: number | null
  digitalDlR2Synced?: boolean
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface PaymentGroupRecord {
  id: string
  userId: string
  name: string
  color: number
  weight?: number
  isActive: boolean
  allowCashlessDiscount: boolean
  iconImageKey: string | null
  iconImageSha256: string | null
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface PaymentMethodRecord {
  id: string
  userId: string
  groupId: string
  name: string
  methodType: string
  linkType: string
  canIssueInvoice: boolean
  canDelete: boolean
  canUseSelfRegister: boolean
  minAmount: number
  weight?: number
  isActive: boolean
  walletAddress: string | null
  contractAddress: string | null
  chainId: number | null
  tokenDecimals: number | null
  iconImageKey: string | null
  iconImageSha256: string | null
  version: number
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface AccountMasterRepository {
  // Employees
  listActiveEmployeesByUser(userId: string): Promise<EmployeeRecord[]>
  findEmployeeById(id: string): Promise<EmployeeRecord | null>
  insertEmployee(record: EmployeeRecord): Promise<EmployeeRecord>
  updateEmployee(record: EmployeeRecord): Promise<EmployeeRecord>

  // Departments
  listActiveDepartmentsByUser(userId: string): Promise<DepartmentRecord[]>
  findDepartmentById(id: string): Promise<DepartmentRecord | null>
  insertDepartment(record: DepartmentRecord): Promise<DepartmentRecord>
  updateDepartment(record: DepartmentRecord): Promise<DepartmentRecord>

  // Items
  listActiveItemsByUser(userId: string): Promise<ItemRecord[]>
  findItemById(id: string): Promise<ItemRecord | null>
  findActiveItemByUserAndBarcode(userId: string, barcodeId: string): Promise<ItemRecord | null>
  insertItem(record: ItemRecord): Promise<ItemRecord>
  updateItem(record: ItemRecord): Promise<ItemRecord>

  // PaymentGroups
  listActivePaymentGroupsByUser(userId: string): Promise<PaymentGroupRecord[]>
  findPaymentGroupById(id: string): Promise<PaymentGroupRecord | null>
  insertPaymentGroup(record: PaymentGroupRecord): Promise<PaymentGroupRecord>
  updatePaymentGroup(record: PaymentGroupRecord): Promise<PaymentGroupRecord>

  // PaymentMethods
  listActivePaymentMethodsByUser(userId: string): Promise<PaymentMethodRecord[]>
  findPaymentMethodById(id: string): Promise<PaymentMethodRecord | null>
  insertPaymentMethod(record: PaymentMethodRecord): Promise<PaymentMethodRecord>
  updatePaymentMethod(record: PaymentMethodRecord): Promise<PaymentMethodRecord>
}

export function toAdminEmployeeDto(record: EmployeeRecord): AdminEmployeeDto {
  return {
    id: record.id,
    userId: record.userId,
    name: record.name,
    userRole: record.userRole,
    manualId: record.manualId,
    barcodeId: record.barcodeId,
    hasPasscode: record.passcodeHash.length > 0,
    status: record.status,
    version: record.version,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

export function createInMemoryAccountMasterRepository(): AccountMasterRepository {
  const employees = new Map<string, EmployeeRecord>()
  const departments = new Map<string, DepartmentRecord>()
  const items = new Map<string, ItemRecord>()
  const paymentGroups = new Map<string, PaymentGroupRecord>()
  const paymentMethods = new Map<string, PaymentMethodRecord>()

  return {
    async listActiveEmployeesByUser(userId) {
      return [...employees.values()]
        .filter(r => r.userId === userId && r.deletedAt === null)
        .map(r => ({ ...r }))
    },
    async findEmployeeById(id) {
      const r = employees.get(id)
      return r ? { ...r } : null
    },
    async insertEmployee(record) {
      employees.set(record.id, { ...record })
      return { ...record }
    },
    async updateEmployee(record) {
      employees.set(record.id, { ...record })
      return { ...record }
    },

    async listActiveDepartmentsByUser(userId) {
      return [...departments.values()]
        .filter(r => r.userId === userId && r.deletedAt === null)
        .map(r => ({ ...r }))
    },
    async findDepartmentById(id) {
      const r = departments.get(id)
      return r ? { ...r } : null
    },
    async insertDepartment(record) {
      departments.set(record.id, { ...record })
      return { ...record }
    },
    async updateDepartment(record) {
      departments.set(record.id, { ...record })
      return { ...record }
    },

    async listActiveItemsByUser(userId) {
      return [...items.values()]
        .filter(r => r.userId === userId && r.deletedAt === null)
        .map(r => ({ ...r }))
    },
    async findItemById(id) {
      const r = items.get(id)
      return r ? { ...r } : null
    },
    async findActiveItemByUserAndBarcode(userId, barcodeId) {
      for (const r of items.values()) {
        if (r.userId === userId && r.deletedAt === null && r.barcodeId === barcodeId) {
          return { ...r }
        }
      }
      return null
    },
    async insertItem(record) {
      items.set(record.id, { ...record })
      return { ...record }
    },
    async updateItem(record) {
      items.set(record.id, { ...record })
      return { ...record }
    },

    async listActivePaymentGroupsByUser(userId) {
      return [...paymentGroups.values()]
        .filter(r => r.userId === userId && r.deletedAt === null)
        .map(r => ({ ...r }))
    },
    async findPaymentGroupById(id) {
      const r = paymentGroups.get(id)
      return r ? { ...r } : null
    },
    async insertPaymentGroup(record) {
      paymentGroups.set(record.id, { ...record })
      return { ...record }
    },
    async updatePaymentGroup(record) {
      paymentGroups.set(record.id, { ...record })
      return { ...record }
    },

    async listActivePaymentMethodsByUser(userId) {
      return [...paymentMethods.values()]
        .filter(r => r.userId === userId && r.deletedAt === null)
        .map(r => ({ ...r }))
    },
    async findPaymentMethodById(id) {
      const r = paymentMethods.get(id)
      return r ? { ...r } : null
    },
    async insertPaymentMethod(record) {
      paymentMethods.set(record.id, { ...record })
      return { ...record }
    },
    async updatePaymentMethod(record) {
      paymentMethods.set(record.id, { ...record })
      return { ...record }
    },
  }
}

// --- Employees ---

export async function listAdminEmployeesForUser(
  repo: AccountMasterRepository,
  userId: string,
): Promise<AdminEmployeeDto[]> {
  const rows = await repo.listActiveEmployeesByUser(userId)
  // 内部用ロール selfCheckout は管理画面・管理 API から完全に非表示とする
  return rows.filter(r => r.userRole !== 'selfCheckout').map(toAdminEmployeeDto)
}

export async function createEmployeeForUser(
  repo: AccountMasterRepository,
  userId: string,
  input: {
    name: string
    userRole: EmployeeRole
    manualId?: string
    barcodeId?: string
    passcode?: string
    status?: ActiveStatus
  },
): Promise<EmployeeRecord> {
  const existing = await repo.listActiveEmployeesByUser(userId)
  if (existing.length >= MAX_EMPLOYEES_PER_USER) {
    throw new ServiceError('VALIDATION_ERROR', `従業員の上限（${MAX_EMPLOYEES_PER_USER} 件）に達しています。`)
  }
  const manualId = input.manualId?.trim() ?? ''
  const barcodeId = input.barcodeId?.trim() ?? ''
  if (manualId && existing.some(e => e.manualId === manualId)) {
    throw new ServiceError('CONFLICT', '同じ手入力用 ID の従業員がすでに登録されています。')
  }
  if (barcodeId && existing.some(e => e.barcodeId === barcodeId)) {
    throw new ServiceError('CONFLICT', '同じバーコード ID の従業員がすでに登録されています。')
  }
  const now = new Date().toISOString()
  const passcodeHash = input.passcode ? hashEmployeePasscode(input.passcode) : ''
  return repo.insertEmployee({
    id: randomUUID(),
    userId,
    name: input.name.trim(),
    userRole: input.userRole,
    manualId,
    barcodeId,
    passcodeHash,
    status: input.status ?? 'active',
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  })
}

export async function updateEmployeeForUser(
  repo: AccountMasterRepository,
  userId: string,
  employeeId: string,
  input: {
    name?: string
    userRole?: EmployeeRole
    manualId?: string
    barcodeId?: string
    passcode?: string
    status?: ActiveStatus
  },
): Promise<EmployeeRecord> {
  const target = await repo.findEmployeeById(employeeId)
  if (!target || target.deletedAt !== null || target.userId !== userId || target.userRole === 'selfCheckout') {
    throw new ServiceError('NOT_FOUND', '対象の従業員が見つかりません。')
  }
  const nextManualId = input.manualId !== undefined ? input.manualId.trim() : target.manualId
  const nextBarcodeId = input.barcodeId !== undefined ? input.barcodeId.trim() : target.barcodeId
  const allEmployees = await repo.listActiveEmployeesByUser(userId)
  if (nextManualId && allEmployees.some(e => e.id !== target.id && e.manualId === nextManualId)) {
    throw new ServiceError('CONFLICT', '同じ手入力用 ID の従業員がすでに登録されています。')
  }
  if (nextBarcodeId && allEmployees.some(e => e.id !== target.id && e.barcodeId === nextBarcodeId)) {
    throw new ServiceError('CONFLICT', '同じバーコード ID の従業員がすでに登録されています。')
  }
  const nextPasscodeHash =
    input.passcode !== undefined && input.passcode !== ''
      ? hashEmployeePasscode(input.passcode)
      : target.passcodeHash

  return repo.updateEmployee({
    ...target,
    name: input.name !== undefined ? input.name.trim() : target.name,
    userRole: input.userRole ?? target.userRole,
    manualId: nextManualId,
    barcodeId: nextBarcodeId,
    passcodeHash: nextPasscodeHash,
    status: input.status ?? target.status,
    version: target.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function softDeleteEmployeeForUser(
  repo: AccountMasterRepository,
  userId: string,
  employeeId: string,
): Promise<void> {
  const target = await repo.findEmployeeById(employeeId)
  if (!target || target.deletedAt !== null || target.userId !== userId || target.userRole === 'selfCheckout') {
    throw new ServiceError('NOT_FOUND', '対象の従業員が見つかりません。')
  }
  const now = new Date().toISOString()
  await repo.updateEmployee({ ...target, version: target.version + 1, updatedAt: now, deletedAt: now })
}

// --- Departments ---

export async function createDepartmentForUser(
  repo: AccountMasterRepository,
  userId: string,
  input: { name: string },
): Promise<DepartmentRecord> {
  const existing = await repo.listActiveDepartmentsByUser(userId)
  if (existing.length >= MAX_DEPARTMENTS_PER_USER) {
    throw new ServiceError('VALIDATION_ERROR', `部門の上限（${MAX_DEPARTMENTS_PER_USER} 件）に達しています。`)
  }
  const now = new Date().toISOString()
  return repo.insertDepartment({
    id: randomUUID(),
    userId,
    name: input.name.trim(),
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  })
}

export async function updateDepartmentForUser(
  repo: AccountMasterRepository,
  userId: string,
  deptId: string,
  input: { name: string },
): Promise<DepartmentRecord> {
  const target = await repo.findDepartmentById(deptId)
  if (!target || target.deletedAt !== null || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象の部門が見つかりません。')
  }
  return repo.updateDepartment({
    ...target,
    name: input.name.trim(),
    version: target.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function softDeleteDepartmentForUser(
  repo: AccountMasterRepository,
  userId: string,
  deptId: string,
): Promise<void> {
  const target = await repo.findDepartmentById(deptId)
  if (!target || target.deletedAt !== null || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象の部門が見つかりません。')
  }
  const now = new Date().toISOString()
  await repo.updateDepartment({ ...target, version: target.version + 1, updatedAt: now, deletedAt: now })
}

// --- Items ---

export async function createItemForUser(
  repo: AccountMasterRepository,
  userId: string,
  input: {
    name: string
    barcodeId?: string | null
    price: number
    taxType?: string | null
    isTaxIncluded?: boolean
    allowQuantityChange?: boolean
    allowDiscount?: boolean
    allowCashlessDiscount?: boolean
    deptId?: string | null
    isConsignment?: boolean
    consignorId?: string | null
  },
): Promise<ItemRecord> {
  const existing = await repo.listActiveItemsByUser(userId)
  if (existing.length >= MAX_ITEMS_PER_USER) {
    throw new ServiceError('VALIDATION_ERROR', `商品の上限（${MAX_ITEMS_PER_USER} 件）に達しています。`)
  }

  const barcodeId = input.barcodeId?.trim() || null
  if (barcodeId) {
    const dup = await repo.findActiveItemByUserAndBarcode(userId, barcodeId)
    if (dup) {
      throw new ServiceError('CONFLICT', '同じバーコードの商品がすでに登録されています。')
    }
  }

  const deptId = input.deptId ?? null
  if (deptId) {
    const dept = await repo.findDepartmentById(deptId)
    if (!dept || dept.deletedAt !== null || dept.userId !== userId) {
      throw new ServiceError('NOT_FOUND', '指定された部門が見つかりません。')
    }
  }

  const now = new Date().toISOString()
  return repo.insertItem({
    id: randomUUID(),
    userId,
    barcodeId,
    name: input.name.trim(),
    price: input.price,
    taxType: input.taxType?.trim() || null,
    isTaxIncluded: input.isTaxIncluded ?? false,
    allowQuantityChange: input.allowQuantityChange ?? true,
    allowDiscount: input.allowDiscount ?? true,
    allowCashlessDiscount: input.allowCashlessDiscount ?? true,
    deptId,
    isConsignment: input.isConsignment ?? false,
    consignorId: input.isConsignment ? (input.consignorId ?? null) : null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  })
}

export async function updateItemForUser(
  repo: AccountMasterRepository,
  userId: string,
  itemId: string,
  input: {
    name?: string
    barcodeId?: string | null
    price?: number
    taxType?: string | null
    isTaxIncluded?: boolean
    allowQuantityChange?: boolean
    allowDiscount?: boolean
    allowCashlessDiscount?: boolean
    deptId?: string | null
    isConsignment?: boolean
    consignorId?: string | null
  },
): Promise<ItemRecord> {
  const target = await repo.findItemById(itemId)
  if (!target || target.deletedAt !== null || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象の商品が見つかりません。')
  }

  const nextBarcodeId =
    input.barcodeId !== undefined ? (input.barcodeId?.trim() || null) : target.barcodeId
  if (nextBarcodeId && nextBarcodeId !== target.barcodeId) {
    const dup = await repo.findActiveItemByUserAndBarcode(userId, nextBarcodeId)
    if (dup && dup.id !== target.id) {
      throw new ServiceError('CONFLICT', '同じバーコードの商品がすでに登録されています。')
    }
  }

  const nextDeptId = input.deptId !== undefined ? input.deptId : target.deptId
  if (nextDeptId) {
    const dept = await repo.findDepartmentById(nextDeptId)
    if (!dept || dept.deletedAt !== null || dept.userId !== userId) {
      throw new ServiceError('NOT_FOUND', '指定された部門が見つかりません。')
    }
  }

  return repo.updateItem({
    ...target,
    name: input.name !== undefined ? input.name.trim() : target.name,
    barcodeId: nextBarcodeId,
    price: input.price ?? target.price,
    taxType: input.taxType !== undefined ? (input.taxType?.trim() || null) : target.taxType,
    isTaxIncluded: input.isTaxIncluded ?? target.isTaxIncluded,
    allowQuantityChange: input.allowQuantityChange ?? target.allowQuantityChange,
    allowDiscount: input.allowDiscount ?? target.allowDiscount,
    allowCashlessDiscount: input.allowCashlessDiscount ?? target.allowCashlessDiscount,
    deptId: nextDeptId,
    isConsignment: input.isConsignment ?? target.isConsignment ?? false,
    consignorId:
      (input.isConsignment ?? target.isConsignment ?? false)
        ? (input.consignorId !== undefined ? input.consignorId : (target.consignorId ?? null))
        : null,
    version: target.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function softDeleteItemForUser(
  repo: AccountMasterRepository,
  userId: string,
  itemId: string,
): Promise<void> {
  const target = await repo.findItemById(itemId)
  if (!target || target.deletedAt !== null || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象の商品が見つかりません。')
  }
  const now = new Date().toISOString()
  await repo.updateItem({ ...target, version: target.version + 1, updatedAt: now, deletedAt: now })
}

// --- PaymentGroups ---

function isCashGroupName(name: string): boolean {
  const normalized = name.trim().toLowerCase()
  return normalized === '現金' || normalized === 'cash'
}

export async function createPaymentGroupForUser(
  repo: AccountMasterRepository,
  userId: string,
  input: {
    name: string
    color: number
    weight?: number
    isActive?: boolean
    allowCashlessDiscount?: boolean
  },
): Promise<PaymentGroupRecord> {
  const existing = await repo.listActivePaymentGroupsByUser(userId)
  if (existing.length >= MAX_PAYMENT_GROUPS_PER_USER) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      `決済グループの上限（${MAX_PAYMENT_GROUPS_PER_USER} 件）に達しています。`,
    )
  }
  const name = input.name.trim()
  // 現金グループは常にキャッシュレス割引対象外を強制
  const allowCashlessDiscount = isCashGroupName(name)
    ? false
    : (input.allowCashlessDiscount ?? true)
  const now = new Date().toISOString()
  const maxWeight = existing.reduce((acc, g) => Math.max(acc, g.weight ?? 100), -10)
  return repo.insertPaymentGroup({
    id: randomUUID(),
    userId,
    name,
    color: input.color,
    weight: input.weight ?? Math.min(9999, Math.max(0, maxWeight + 10)),
    isActive: input.isActive ?? true,
    allowCashlessDiscount,
    iconImageKey: null,
    iconImageSha256: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  })
}

export async function updatePaymentGroupForUser(
  repo: AccountMasterRepository,
  userId: string,
  groupId: string,
  input: {
    name?: string
    color?: number
    weight?: number
    isActive?: boolean
    allowCashlessDiscount?: boolean
  },
): Promise<PaymentGroupRecord> {
  const target = await repo.findPaymentGroupById(groupId)
  if (!target || target.deletedAt !== null || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象の決済グループが見つかりません。')
  }
  const nextName = input.name !== undefined ? input.name.trim() : target.name
  const nextAllowCashless = isCashGroupName(nextName)
    ? false
    : (input.allowCashlessDiscount ?? target.allowCashlessDiscount)

  return repo.updatePaymentGroup({
    ...target,
    name: nextName,
    color: input.color ?? target.color,
    weight: input.weight ?? target.weight ?? 100,
    isActive: input.isActive ?? target.isActive,
    allowCashlessDiscount: nextAllowCashless,
    version: target.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function reorderPaymentGroupsForUser(
  repo: AccountMasterRepository,
  userId: string,
  orderedIds: string[],
): Promise<PaymentGroupRecord[]> {
  const existing = await repo.listActivePaymentGroupsByUser(userId)
  const byId = new Map(existing.map(g => [g.id, g]))
  for (const id of orderedIds) {
    if (!byId.has(id)) {
      throw new ServiceError('VALIDATION_ERROR', '並び替え対象に不正な決済グループ ID が含まれています。')
    }
  }
  const now = new Date().toISOString()
  for (let i = 0; i < orderedIds.length; i++) {
    const target = byId.get(orderedIds[i]!)!
    await repo.updatePaymentGroup({
      ...target,
      weight: i * 10,
      version: target.version + 1,
      updatedAt: now,
    })
  }
  return repo.listActivePaymentGroupsByUser(userId)
}

export async function updatePaymentGroupIconForUser(
  repo: AccountMasterRepository,
  userId: string,
  groupId: string,
  icon: { iconImageKey: string | null; iconImageSha256: string | null },
): Promise<PaymentGroupRecord> {
  const target = await repo.findPaymentGroupById(groupId)
  if (!target || target.deletedAt !== null || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象の決済グループが見つかりません。')
  }
  return repo.updatePaymentGroup({
    ...target,
    iconImageKey: icon.iconImageKey,
    iconImageSha256: icon.iconImageSha256,
    version: target.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function softDeletePaymentGroupForUser(
  repo: AccountMasterRepository,
  userId: string,
  groupId: string,
): Promise<void> {
  const target = await repo.findPaymentGroupById(groupId)
  if (!target || target.deletedAt !== null || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象の決済グループが見つかりません。')
  }
  const now = new Date().toISOString()
  await repo.updatePaymentGroup({
    ...target,
    version: target.version + 1,
    updatedAt: now,
    deletedAt: now,
  })
}

// --- PaymentMethods ---

export async function createPaymentMethodForUser(
  repo: AccountMasterRepository,
  userId: string,
  input: {
    groupId: string
    name: string
    methodType: string
    linkType: string
    canIssueInvoice?: boolean
    canDelete?: boolean
    canUseSelfRegister?: boolean
    minAmount?: number
    weight?: number
    isActive?: boolean
    walletAddress?: string | null
    contractAddress?: string | null
    chainId?: number | null
    tokenDecimals?: number | null
  },
): Promise<PaymentMethodRecord> {
  const existing = await repo.listActivePaymentMethodsByUser(userId)
  if (existing.length >= MAX_PAYMENT_METHODS_PER_USER) {
    throw new ServiceError(
      'VALIDATION_ERROR',
      `決済方法の上限（${MAX_PAYMENT_METHODS_PER_USER} 件）に達しています。`,
    )
  }
  const group = await repo.findPaymentGroupById(input.groupId)
  if (!group || group.deletedAt !== null || group.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '指定された決済グループが見つかりません。')
  }

  const now = new Date().toISOString()
  const sameGroupMethods = existing.filter(m => m.groupId === input.groupId)
  const maxWeight = sameGroupMethods.reduce((acc, m) => Math.max(acc, m.weight ?? 100), -10)
  return repo.insertPaymentMethod({
    id: randomUUID(),
    userId,
    groupId: input.groupId,
    name: input.name.trim(),
    methodType: input.methodType.trim(),
    linkType: input.linkType.trim(),
    canIssueInvoice: input.canIssueInvoice ?? true,
    canDelete: input.canDelete ?? true,
    canUseSelfRegister: input.canUseSelfRegister ?? true,
    minAmount: input.minAmount ?? 0,
    weight: input.weight ?? Math.min(9999, Math.max(0, maxWeight + 10)),
    isActive: input.isActive ?? true,
    walletAddress: input.walletAddress?.trim() || null,
    contractAddress: input.contractAddress?.trim() || null,
    chainId: input.chainId ?? null,
    tokenDecimals: input.tokenDecimals ?? null,
    iconImageKey: null,
    iconImageSha256: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  })
}

export async function updatePaymentMethodForUser(
  repo: AccountMasterRepository,
  userId: string,
  methodId: string,
  input: {
    groupId?: string
    name?: string
    methodType?: string
    linkType?: string
    canIssueInvoice?: boolean
    canDelete?: boolean
    canUseSelfRegister?: boolean
    minAmount?: number
    weight?: number
    isActive?: boolean
    walletAddress?: string | null
    contractAddress?: string | null
    chainId?: number | null
    tokenDecimals?: number | null
  },
): Promise<PaymentMethodRecord> {
  const target = await repo.findPaymentMethodById(methodId)
  if (!target || target.deletedAt !== null || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象の決済方法が見つかりません。')
  }
  const nextGroupId = input.groupId ?? target.groupId
  if (nextGroupId !== target.groupId) {
    const group = await repo.findPaymentGroupById(nextGroupId)
    if (!group || group.deletedAt !== null || group.userId !== userId) {
      throw new ServiceError('NOT_FOUND', '指定された決済グループが見つかりません。')
    }
  }
  return repo.updatePaymentMethod({
    ...target,
    groupId: nextGroupId,
    name: input.name !== undefined ? input.name.trim() : target.name,
    methodType: input.methodType !== undefined ? input.methodType.trim() : target.methodType,
    linkType: input.linkType !== undefined ? input.linkType.trim() : target.linkType,
    canIssueInvoice: input.canIssueInvoice ?? target.canIssueInvoice,
    canDelete: input.canDelete ?? target.canDelete,
    canUseSelfRegister: input.canUseSelfRegister ?? target.canUseSelfRegister,
    minAmount: input.minAmount ?? target.minAmount,
    weight: input.weight ?? target.weight ?? 100,
    isActive: input.isActive ?? target.isActive,
    walletAddress:
      input.walletAddress !== undefined ? (input.walletAddress?.trim() || null) : target.walletAddress,
    contractAddress:
      input.contractAddress !== undefined
        ? (input.contractAddress?.trim() || null)
        : target.contractAddress,
    chainId: input.chainId !== undefined ? input.chainId : target.chainId,
    tokenDecimals: input.tokenDecimals !== undefined ? input.tokenDecimals : target.tokenDecimals,
    version: target.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function updatePaymentMethodIconForUser(
  repo: AccountMasterRepository,
  userId: string,
  methodId: string,
  icon: { iconImageKey: string | null; iconImageSha256: string | null },
): Promise<PaymentMethodRecord> {
  const target = await repo.findPaymentMethodById(methodId)
  if (!target || target.deletedAt !== null || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象の決済方法が見つかりません。')
  }
  return repo.updatePaymentMethod({
    ...target,
    iconImageKey: icon.iconImageKey,
    iconImageSha256: icon.iconImageSha256,
    version: target.version + 1,
    updatedAt: new Date().toISOString(),
  })
}

export async function softDeletePaymentMethodForUser(
  repo: AccountMasterRepository,
  userId: string,
  methodId: string,
): Promise<void> {
  const target = await repo.findPaymentMethodById(methodId)
  if (!target || target.deletedAt !== null || target.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '対象の決済方法が見つかりません。')
  }
  const now = new Date().toISOString()
  await repo.updatePaymentMethod({
    ...target,
    version: target.version + 1,
    updatedAt: now,
    deletedAt: now,
  })
}

export async function reorderPaymentMethodsForUser(
  repo: AccountMasterRepository,
  userId: string,
  groupId: string,
  orderedIds: string[],
): Promise<PaymentMethodRecord[]> {
  const group = await repo.findPaymentGroupById(groupId)
  if (!group || group.deletedAt !== null || group.userId !== userId) {
    throw new ServiceError('NOT_FOUND', '指定された決済グループが見つかりません。')
  }
  const existing = (await repo.listActivePaymentMethodsByUser(userId)).filter(
    m => m.groupId === groupId,
  )
  const byId = new Map(existing.map(m => [m.id, m]))
  for (const id of orderedIds) {
    if (!byId.has(id)) {
      throw new ServiceError('VALIDATION_ERROR', '並び替え対象に不正な決済方法 ID が含まれています。')
    }
  }
  const now = new Date().toISOString()
  for (let i = 0; i < orderedIds.length; i++) {
    const target = byId.get(orderedIds[i]!)!
    await repo.updatePaymentMethod({
      ...target,
      weight: i * 10,
      version: target.version + 1,
      updatedAt: now,
    })
  }
  return repo.listActivePaymentMethodsByUser(userId)
}
