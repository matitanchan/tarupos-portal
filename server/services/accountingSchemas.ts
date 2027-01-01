import { z } from 'zod'
import { uuidSchema } from './validationSchemas'

const CONTROL_CHAR_REGEX = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/
const SINGLE_LINE_CONTROL_REGEX = /[\x00-\x1f\x7f]/
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

const safeSingleLine = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label}を入力してください。`)
    .max(max, `${label}は ${max} 文字以内で入力してください。`)
    .refine(v => !SINGLE_LINE_CONTROL_REGEX.test(v), `${label}に制御文字は使用できません。`)

const optionalSafeMultiLine = (max: number, label: string) =>
  z
    .union([
      z.literal(''),
      z
        .string()
        .trim()
        .max(max, `${label}は ${max} 文字以内で入力してください。`)
        .refine(v => !CONTROL_CHAR_REGEX.test(v), `${label}に不正な制御文字は使用できません。`),
    ])
    .nullable()
    .optional()
    .transform(v => (!v || v.trim() === '' ? null : v.trim()))

const dateStringSchema = z
  .string()
  .trim()
  .regex(DATE_REGEX, '日付は YYYY-MM-DD 形式で入力してください。')

export const PRESET_EXPENSE_CATEGORY_NAMES: readonly string[] = [
  '租税公課',
  '荷造運賃',
  '水道光熱費',
  '旅費交通費',
  '通信費',
  '広告宣伝費',
  '接待交際費',
  '修繕費',
  '消耗品費',
  '減価償却費',
  '福利厚生費',
  '給料賃金',
  '外注工賃',
  '利子割引料',
  '地代家賃',
  '立退料',
  '税理士等の報酬',
  '雑費',
]

export const ACCOUNTING_DOC_MAX_BYTES = 10 * 1024 * 1024 // 10MB

export function calculateDeductibleAmount(
  amount: number,
  excludedAmount: number,
  allocationRatio: number | null,
): number {
  const afterExclusion = Math.max(0, amount - excludedAmount)
  if (allocationRatio === null || allocationRatio === undefined) {
    return afterExclusion
  }
  return Math.floor((afterExclusion * allocationRatio) / 100)
}

// --- Consignors (委託元) ---

export const consignorCreateSchema = z.object({
  circleName: safeSingleLine(1, 100, 'サークル名'),
  representativeName: optionalSafeMultiLine(100, '代表者氏名'),
})

export const consignorUpdateSchema = consignorCreateSchema.partial()

// --- Inventory Locations (拠点) ---

export const inventoryLocationCreateSchema = z.object({
  name: safeSingleLine(1, 100, '拠点名'),
  partnerName: safeSingleLine(1, 100, '取引先名'),
})

export const inventoryLocationUpdateSchema = inventoryLocationCreateSchema.partial()

// --- Inventory Purchases (入荷登録 = 棚卸資産) ---

export const inventoryPurchaseCreateSchema = z.object({
  itemId: uuidSchema,
  locationId: uuidSchema,
  purchaseDate: dateStringSchema,
  supplierName: safeSingleLine(1, 200, '仕入先'),
  quantity: z.number().int().min(1, '個数は 1 以上で入力してください。').max(1_000_000),
  totalCost: z.number().int().min(0, '購入代金は 0 以上で入力してください。').max(100_000_000),
  memo: optionalSafeMultiLine(500, 'メモ'),
})

export const inventoryPurchaseUpdateSchema = inventoryPurchaseCreateSchema.partial()

// --- Inventory Movements (出荷 / 返本 / 廃棄 / 見本誌) ---

export const inventoryMovementTypeSchema = z.enum([
  'shipment',
  'return_in',
  'disposal',
  'sample',
  'self_consumption',
])

const inventoryMovementBaseSchema = z.object({
  itemId: uuidSchema,
  movementType: inventoryMovementTypeSchema,
  fromLocationId: uuidSchema.nullable().optional(),
  toLocationId: uuidSchema.nullable().optional(),
  movementDate: dateStringSchema,
  quantity: z.number().int().min(1, '数量は 1 以上で入力してください。').max(1_000_000),
  memo: optionalSafeMultiLine(500, 'メモ'),
})

export const inventoryMovementCreateSchema = inventoryMovementBaseSchema.superRefine((data, ctx) => {
  if (data.movementType === 'shipment' || data.movementType === 'return_in') {
    if (!data.fromLocationId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fromLocationId'],
        message: '移動元拠点を指定してください。',
      })
    }
    if (!data.toLocationId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toLocationId'],
        message: '移動先拠点を指定してください。',
      })
    }
    if (data.fromLocationId && data.toLocationId && data.fromLocationId === data.toLocationId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toLocationId'],
        message: '移動元と移動先に同じ拠点は指定できません。',
      })
    }
  } else {
    // disposal / sample
    if (!data.fromLocationId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fromLocationId'],
        message: '対象拠点を指定してください。',
      })
    }
  }
})

// --- External Sales (POS外売上) ---

const externalSaleItemInputSchema = z.object({
  itemId: uuidSchema,
  quantity: z.number().int().min(1, '数量は 1 以上で入力してください。').max(1_000_000),
})

export const externalSaleCreateSchema = z.object({
  saleDate: dateStringSchema,
  channel: safeSingleLine(1, 100, '販売チャネル'),
  locationId: uuidSchema,
  totalAmount: z.number().int().min(0, '合計販売金額は 0 以上で入力してください。').max(100_000_000),
  memo: optionalSafeMultiLine(500, 'メモ'),
  items: z
    .array(externalSaleItemInputSchema)
    .min(1, '商品を 1 件以上指定してください。')
    .max(100),
})

export const externalSaleUpdateSchema = externalSaleCreateSchema.partial()

// --- Expense Categories (経費区分) ---

export const expenseCategoryCreateSchema = z.object({
  name: safeSingleLine(1, 60, '経費区分名'),
})

export const expenseCategoryUpdateSchema = expenseCategoryCreateSchema

// --- Expenses (その他経費) ---

const expenseBaseSchema = z.object({
  categoryId: uuidSchema,
  paymentDate: dateStringSchema,
  payee: safeSingleLine(1, 200, '支払先'),
  amount: z.number().int().min(1, '金額は 1 円以上で入力してください。').max(100_000_000),
  purpose: safeSingleLine(1, 500, '用途'),
  excludedAmount: z.number().int().min(0, '除外金額は 0 円以上で入力してください。').max(100_000_000).optional().default(0),
  excludedReason: optionalSafeMultiLine(500, '除外の理由'),
  allocationRatio: z
    .number()
    .int('按分割合は整数で入力してください。')
    .min(1, '按分割合は 1〜99% の範囲で入力してください。')
    .max(99, '按分割合は 1〜99% の範囲で入力してください。')
    .nullable()
    .optional()
    .transform(v => (v === undefined ? null : v)),
  allocationReason: optionalSafeMultiLine(500, '按分の理由'),
})

function refineExpenseRules(
  data: {
    amount: number
    excludedAmount: number
    excludedReason: string | null
    allocationRatio: number | null
    allocationReason: string | null
  },
  ctx: z.RefinementCtx,
) {
  if (data.excludedAmount >= data.amount) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['excludedAmount'],
      message: '除外金額は支払金額未満で入力してください。',
    })
  }
  if (data.excludedAmount > 0 && !data.excludedReason) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['excludedReason'],
      message: '一部除外を行う場合は除外の理由を入力してください。',
    })
  }
  if (data.allocationRatio !== null && !data.allocationReason) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['allocationReason'],
      message: '按分を行う場合は按分の理由を入力してください。',
    })
  }
}

export const expenseCreateSchema = expenseBaseSchema.superRefine(refineExpenseRules)
export const expenseUpdateSchema = expenseBaseSchema.superRefine(refineExpenseRules)

// --- Inventory Summary Calculation (Pure Function) ---

export interface InventorySummaryItemInput {
  id: string
  name: string
  price?: number
  isConsignment: boolean
  consignorId: string | null
  consignorName: string | null
}

export interface InventorySummaryLocationInput {
  id: string
  name: string
  partnerName: string
  isDefault: boolean
}

export interface InventorySummaryPurchaseInput {
  itemId: string
  locationId: string
  quantity: number
  totalCost: number
}

export interface InventorySummaryMovementInput {
  itemId: string
  movementType: 'shipment' | 'return_in' | 'disposal' | 'sample' | 'self_consumption'
  fromLocationId: string | null
  toLocationId: string | null
  quantity: number
}

export interface InventorySummaryExternalSaleItemInput {
  locationId: string
  itemId: string
  quantity: number
}

export interface InventorySummaryRow {
  itemId: string
  itemName: string
  unitPrice: number
  isConsignment: boolean
  consignorId: string | null
  consignorName: string | null
  totalPurchasedQuantity: number
  totalPurchaseCost: number
  posSoldQuantity: number
  externalSoldQuantity: number
  disposedQuantity: number
  sampledQuantity: number
  selfConsumedQuantity: number
  byLocation: Record<string, number>
  totalStock: number
}

export function computeInventorySummary(params: {
  items: InventorySummaryItemInput[]
  locations: InventorySummaryLocationInput[]
  purchases: InventorySummaryPurchaseInput[]
  movements: InventorySummaryMovementInput[]
  posSoldByItemId: Map<string, number>
  externalSales: InventorySummaryExternalSaleItemInput[]
}): InventorySummaryRow[] {
  const defaultLoc = params.locations.find(l => l.isDefault) ?? params.locations[0]
  const defaultLocId = defaultLoc?.id ?? null

  return params.items.map((item) => {
    const byLocation: Record<string, number> = {}
    for (const loc of params.locations) {
      byLocation[loc.id] = 0
    }

    let totalPurchasedQuantity = 0
    let totalPurchaseCost = 0
    for (const p of params.purchases) {
      if (p.itemId !== item.id) continue
      totalPurchasedQuantity += p.quantity
      totalPurchaseCost += p.totalCost
      byLocation[p.locationId] = (byLocation[p.locationId] ?? 0) + p.quantity
    }

    let disposedQuantity = 0
    let sampledQuantity = 0
    let selfConsumedQuantity = 0
    for (const mv of params.movements) {
      if (mv.itemId !== item.id) continue
      if (mv.movementType === 'shipment' || mv.movementType === 'return_in') {
        if (mv.fromLocationId) {
          byLocation[mv.fromLocationId] = (byLocation[mv.fromLocationId] ?? 0) - mv.quantity
        }
        if (mv.toLocationId) {
          byLocation[mv.toLocationId] = (byLocation[mv.toLocationId] ?? 0) + mv.quantity
        }
      } else if (mv.movementType === 'disposal') {
        disposedQuantity += mv.quantity
        if (mv.fromLocationId) {
          byLocation[mv.fromLocationId] = (byLocation[mv.fromLocationId] ?? 0) - mv.quantity
        }
      } else if (mv.movementType === 'sample') {
        sampledQuantity += mv.quantity
        if (mv.fromLocationId) {
          byLocation[mv.fromLocationId] = (byLocation[mv.fromLocationId] ?? 0) - mv.quantity
        }
      } else if (mv.movementType === 'self_consumption') {
        selfConsumedQuantity += mv.quantity
        if (mv.fromLocationId) {
          byLocation[mv.fromLocationId] = (byLocation[mv.fromLocationId] ?? 0) - mv.quantity
        }
      }
    }

    const posSoldQuantity = params.posSoldByItemId.get(item.id) ?? 0
    if (defaultLocId && posSoldQuantity !== 0) {
      byLocation[defaultLocId] = (byLocation[defaultLocId] ?? 0) - posSoldQuantity
    }

    let externalSoldQuantity = 0
    for (const es of params.externalSales) {
      if (es.itemId !== item.id) continue
      externalSoldQuantity += es.quantity
      byLocation[es.locationId] = (byLocation[es.locationId] ?? 0) - es.quantity
    }

    const totalStock = Object.values(byLocation).reduce((a, b) => a + b, 0)

    return {
      itemId: item.id,
      itemName: item.name,
      unitPrice: item.price ?? 0,
      isConsignment: item.isConsignment,
      consignorId: item.consignorId,
      consignorName: item.consignorName,
      totalPurchasedQuantity,
      totalPurchaseCost,
      posSoldQuantity,
      externalSoldQuantity,
      disposedQuantity,
      sampledQuantity,
      selfConsumedQuantity,
      byLocation,
      totalStock,
    }
  })
}

export interface InventoryTaxItemRow {
  itemId: string
  itemName: string
  isConsignment: boolean
  unitPrice: number
  avgPurchaseUnitCost: number
  soldAndSelfConsumedQuantity: number
  cogsAmount: number
  sampledQuantity: number
  sampleCostAmount: number
  disposedQuantity: number
  disposalCostAmount: number
  selfConsumedQuantity: number
  selfConsumptionUnitPrice: number
  selfConsumptionIncome: number
}

export interface InventoryTaxSummary {
  items: InventoryTaxItemRow[]
  totalCogs: number
  totalSampleCost: number
  totalDisposalCost: number
  totalInventoryExpenses: number
  totalSelfConsumptionIncome: number
}

/**
 * 所得税法第39条・所得税基本通達 39-1 / 39-2 準拠の在庫由来経費＆家事消費（事業主貸）算出。
 * - 家事消費単価 = max(仕入平均単価(切上), ceil(通常販売価額 * 0.7))
 * - 売上原価 = floor((POS販売 + POS外売上 + 自己消費) * 累計仕入額 / 累計入荷数)
 * - 見本誌原価 / 廃棄損 = それぞれ floor(数量 * 累計仕入額 / 累計入荷数)
 * - 委託品(isConsignment = true)は自社棚卸資産ではないためすべて 0 円
 */
export function computeInventoryTaxSummary(rows: InventorySummaryRow[]): InventoryTaxSummary {
  let totalCogs = 0
  let totalSampleCost = 0
  let totalDisposalCost = 0
  let totalSelfConsumptionIncome = 0

  const items: InventoryTaxItemRow[] = rows.map((row) => {
    if (row.isConsignment || row.totalPurchasedQuantity <= 0) {
      return {
        itemId: row.itemId,
        itemName: row.itemName,
        isConsignment: row.isConsignment,
        unitPrice: row.unitPrice,
        avgPurchaseUnitCost: 0,
        soldAndSelfConsumedQuantity: 0,
        cogsAmount: 0,
        sampledQuantity: row.sampledQuantity,
        sampleCostAmount: 0,
        disposedQuantity: row.disposedQuantity,
        disposalCostAmount: 0,
        selfConsumedQuantity: row.selfConsumedQuantity,
        selfConsumptionUnitPrice: 0,
        selfConsumptionIncome: 0,
      }
    }

    const avgPurchaseUnitCost = Math.ceil(row.totalPurchaseCost / row.totalPurchasedQuantity)
    const calcCost = (qty: number) =>
      qty > 0 ? Math.floor((qty * row.totalPurchaseCost) / row.totalPurchasedQuantity) : 0

    const soldAndSelfConsumedQuantity =
      row.posSoldQuantity + row.externalSoldQuantity + row.selfConsumedQuantity
    const cogsAmount = calcCost(soldAndSelfConsumedQuantity)
    const sampleCostAmount = calcCost(row.sampledQuantity)
    const disposalCostAmount = calcCost(row.disposedQuantity)

    // 通達 39-2 特例: max(取得価額, 通常販売価額の 70%)
    const seventyPercentPrice = Math.ceil(row.unitPrice * 0.7)
    const selfConsumptionUnitPrice = Math.max(avgPurchaseUnitCost, seventyPercentPrice)
    const selfConsumptionIncome =
      row.selfConsumedQuantity > 0 ? selfConsumptionUnitPrice * row.selfConsumedQuantity : 0

    totalCogs += cogsAmount
    totalSampleCost += sampleCostAmount
    totalDisposalCost += disposalCostAmount
    totalSelfConsumptionIncome += selfConsumptionIncome

    return {
      itemId: row.itemId,
      itemName: row.itemName,
      isConsignment: false,
      unitPrice: row.unitPrice,
      avgPurchaseUnitCost,
      soldAndSelfConsumedQuantity,
      cogsAmount,
      sampledQuantity: row.sampledQuantity,
      sampleCostAmount,
      disposedQuantity: row.disposedQuantity,
      disposalCostAmount,
      selfConsumedQuantity: row.selfConsumedQuantity,
      selfConsumptionUnitPrice,
      selfConsumptionIncome,
    }
  })

  return {
    items,
    totalCogs,
    totalSampleCost,
    totalDisposalCost,
    totalInventoryExpenses: totalCogs + totalSampleCost + totalDisposalCost,
    totalSelfConsumptionIncome,
  }
}

export interface PurchaseLot {
  purchaseDate?: string
  createdAt?: string
  quantity: number
  totalCost: number
}

export interface PeriodInventoryTaxInput {
  itemId: string
  itemName: string
  unitPrice: number
  isConsignment: boolean
  lots: PurchaseLot[]
  priorOutQuantity: number
  periodSoldAndSelfConsumedQuantity: number
  periodSampledQuantity: number
  periodDisposedQuantity: number
  periodSelfConsumedQuantity: number
}

/**
 * 先入先出法（FIFO）により、priorSkipped 個スキップした位置から count 個分の原価合計（整数円・切捨）を算出する。
 * 入荷総数を超えた超過分は 0 円扱いとする。
 */
export function calculateFifoCostSlice(
  lots: PurchaseLot[],
  priorSkipped: number,
  count: number,
): number {
  if (lots.length === 0 || count <= 0) return 0

  let skip = Math.max(0, Math.floor(priorSkipped))
  let remaining = Math.floor(count)
  let totalCostExact = 0

  for (const lot of lots) {
    if (remaining <= 0) break
    if (lot.quantity <= 0) continue

    if (skip >= lot.quantity) {
      skip -= lot.quantity
      continue
    }

    const available = lot.quantity - skip
    skip = 0
    const take = Math.min(available, remaining)
    totalCostExact += (take * Math.max(0, lot.totalCost)) / lot.quantity
    remaining -= take
  }

  return Math.floor(totalCostExact)
}

/**
 * 期間指定対応・FIFO（先入先出法）準拠の在庫由来経費＆家事消費（事業主貸）算出。
 */
export function computePeriodInventoryTaxSummary(
  inputs: PeriodInventoryTaxInput[],
): InventoryTaxSummary {
  let totalCogs = 0
  let totalSampleCost = 0
  let totalDisposalCost = 0
  let totalSelfConsumptionIncome = 0

  const items: InventoryTaxItemRow[] = inputs.map((input) => {
    const sortedLots = [...input.lots].sort((a, b) => {
      const dateCmp = (a.purchaseDate ?? '').localeCompare(b.purchaseDate ?? '')
      if (dateCmp !== 0) return dateCmp
      return (a.createdAt ?? '').localeCompare(b.createdAt ?? '')
    })
    const totalPurchasedQuantity = sortedLots.reduce((s, l) => s + Math.max(0, l.quantity), 0)
    const totalPurchaseCost = sortedLots.reduce((s, l) => s + Math.max(0, l.totalCost), 0)

    if (input.isConsignment || totalPurchasedQuantity <= 0) {
      return {
        itemId: input.itemId,
        itemName: input.itemName,
        isConsignment: input.isConsignment,
        unitPrice: input.unitPrice,
        avgPurchaseUnitCost: 0,
        soldAndSelfConsumedQuantity: 0,
        cogsAmount: 0,
        sampledQuantity: input.periodSampledQuantity,
        sampleCostAmount: 0,
        disposedQuantity: input.periodDisposedQuantity,
        disposalCostAmount: 0,
        selfConsumedQuantity: input.periodSelfConsumedQuantity,
        selfConsumptionUnitPrice: 0,
        selfConsumptionIncome: 0,
      }
    }

    let cursor = Math.max(0, input.priorOutQuantity)
    const soldQty = Math.max(0, input.periodSoldAndSelfConsumedQuantity)
    const sampleQty = Math.max(0, input.periodSampledQuantity)
    const disposalQty = Math.max(0, input.periodDisposedQuantity)
    const selfConsumedQty = Math.max(0, input.periodSelfConsumedQuantity)

    const cogsAmount = calculateFifoCostSlice(sortedLots, cursor, soldQty)
    cursor += soldQty
    const sampleCostAmount = calculateFifoCostSlice(sortedLots, cursor, sampleQty)
    cursor += sampleQty
    const disposalCostAmount = calculateFifoCostSlice(sortedLots, cursor, disposalQty)

    const avgPurchaseUnitCost = Math.ceil(totalPurchaseCost / totalPurchasedQuantity)
    const seventyPercentPrice = Math.ceil(input.unitPrice * 0.7)
    const selfConsumptionUnitPrice = Math.max(avgPurchaseUnitCost, seventyPercentPrice)
    const selfConsumptionIncome =
      selfConsumedQty > 0 ? selfConsumptionUnitPrice * selfConsumedQty : 0

    totalCogs += cogsAmount
    totalSampleCost += sampleCostAmount
    totalDisposalCost += disposalCostAmount
    totalSelfConsumptionIncome += selfConsumptionIncome

    return {
      itemId: input.itemId,
      itemName: input.itemName,
      isConsignment: false,
      unitPrice: input.unitPrice,
      avgPurchaseUnitCost,
      soldAndSelfConsumedQuantity: soldQty,
      cogsAmount,
      sampledQuantity: sampleQty,
      sampleCostAmount,
      disposedQuantity: disposalQty,
      disposalCostAmount,
      selfConsumedQuantity: selfConsumedQty,
      selfConsumptionUnitPrice,
      selfConsumptionIncome,
    }
  })

  return {
    items,
    totalCogs,
    totalSampleCost,
    totalDisposalCost,
    totalInventoryExpenses: totalCogs + totalSampleCost + totalDisposalCost,
    totalSelfConsumptionIncome,
  }
}
