import { z } from 'zod'
import { uuidSchema } from './validationSchemas'

const CONTROL_CHARS_REGEX = /[\x00-\x1f\x7f]/

const safeSingleLine = (minLen: number, maxLen: number) =>
  z
    .string()
    .trim()
    .min(minLen)
    .max(maxLen)
    .refine(v => !CONTROL_CHARS_REGEX.test(v), '制御文字は使用できません。')

const optionalSafeSingleLine = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .refine(v => !CONTROL_CHARS_REGEX.test(v), '制御文字は使用できません。')
    .nullable()
    .optional()
    .transform(v => (v === '' ? null : (v ?? null)))

const isoTimestampSchema = z
  .string()
  .min(10)
  .max(64)
  .refine(v => !Number.isNaN(Date.parse(v)), 'ISO 8601 形式の日時を指定してください。')

export const TRANSACTION_TYPES = [
  'sales',
  'deposit',
  'withdrawal',
  'check',
  'settlement',
  'open',
  'inspection',
  'return',
  'other',
] as const

export const TRANSACTION_STATUSES = [
  'completed',
  'cancelled',
  'pending',
  'failed',
] as const

export const MAX_TRANSACTION_ITEMS = 999
export const MAX_TRANSACTION_TOTAL_QUANTITY = 999

const pushTransactionItemSchema = z.object({
  id: uuidSchema,
  itemId: safeSingleLine(1, 100),
  barcodeId: optionalSafeSingleLine(100),
  name: safeSingleLine(1, 200),
  price: z.number().int().min(-100_000_000).max(100_000_000),
  quantity: z.number().int().min(-MAX_TRANSACTION_TOTAL_QUANTITY).max(MAX_TRANSACTION_TOTAL_QUANTITY),
  taxRate: z.number().min(0).max(100),
  taxName: optionalSafeSingleLine(100),
  taxSymbol: optionalSafeSingleLine(20),
  isTaxIncluded: z.boolean().default(false),
  discountType: optionalSafeSingleLine(64),
  discountAmount: z.number().min(-100_000_000).max(100_000_000).nullable().optional(),
  itemTotalPrice: z.number().int().min(-100_000_000).max(100_000_000),
  dept: optionalSafeSingleLine(100),
  createdAt: isoTimestampSchema,
})

const pushTransactionPaymentSchema = z.object({
  id: uuidSchema,
  originalPaymentId: optionalSafeSingleLine(100),
  paymentMethodId: optionalSafeSingleLine(100),
  name: safeSingleLine(1, 200),
  methodType: safeSingleLine(1, 64),
  linkType: safeSingleLine(1, 64),
  amount: z.number().int().min(-100_000_000).max(100_000_000),
  paymentType: safeSingleLine(1, 64),
  status: safeSingleLine(1, 64),
  createdAt: isoTimestampSchema,
  additionalInfo: z.string().max(16_384).nullable().optional(),
})

const pushTransactionDiscountSchema = z.object({
  id: uuidSchema,
  discountType: safeSingleLine(1, 64),
  name: safeSingleLine(1, 200),
  amount: z.number().int().min(-100_000_000).max(100_000_000),
  createdAt: isoTimestampSchema,
})

export const pushTransactionSchema = z.object({
  transactionId: uuidSchema,
  type: z.enum(TRANSACTION_TYPES),
  status: z.enum(TRANSACTION_STATUSES),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema.nullable().optional(),
  registerId: safeSingleLine(1, 64),
  employeeId: safeSingleLine(1, 100),
  eventId: optionalSafeSingleLine(100),
  totalAmount: z.number().int().min(-100_000_000).max(100_000_000),
  subtotalAmount: z.number().int().min(-100_000_000).max(100_000_000),
  taxAmount: z.number().int().min(-100_000_000).max(100_000_000),
  taxInfo: z.string().max(16_384).default('[]'),
  additionalInfo: z.string().max(16_384).nullable().optional(),
  items: z.array(pushTransactionItemSchema).max(MAX_TRANSACTION_ITEMS).default([]),
  payments: z.array(pushTransactionPaymentSchema).max(50).default([]),
  discounts: z.array(pushTransactionDiscountSchema).max(100).default([]),
}).refine(
  tx => tx.items.reduce((sum, i) => sum + Math.abs(i.quantity), 0) <= MAX_TRANSACTION_TOTAL_QUANTITY,
  {
    message: `1取引あたりの合計点数上限（${MAX_TRANSACTION_TOTAL_QUANTITY}点）を超えています。`,
    path: ['items'],
  },
)

export const posTransactionSyncSchema = z.object({
  storeId: uuidSchema,
  transactions: z.array(pushTransactionSchema).max(100),
})

export type PosTransactionSyncInput = z.infer<typeof posTransactionSyncSchema>
export type PushTransactionInput = z.infer<typeof pushTransactionSchema>
