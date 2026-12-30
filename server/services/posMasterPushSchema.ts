import { z } from 'zod'
import {
  activeStatusSchema,
  commonSettingsPutSchema,
  employeeRoleSchema,
  paymentLinkTypeSchema,
  paymentMethodTypeSchema,
} from './masterValidationSchemas'
import { isForbiddenItemBarcodeId } from './reservationCode'
import { uuidSchema } from './validationSchemas'

const CONTROL_CHARS_REGEX = /[\x00-\x1f\x7f]/
const PBKDF2_HASH_REGEX = /^pbkdf2_sha256\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/
const BARCODE_ID_REGEX = /^[A-Za-z0-9._-]{1,64}$/
const MANUAL_ID_REGEX = /^[A-Za-z0-9_-]{1,32}$/
const EVM_ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/
const argbColorSchema = z.number().int().min(0).max(0xffffffff)

const safeText = (minLen: number, maxLen: number) =>
  z
    .string()
    .trim()
    .min(minLen)
    .max(maxLen)
    .refine(v => !CONTROL_CHARS_REGEX.test(v), '制御文字は使用できません。')

const optionalEvmAddress = z
  .union([z.literal(''), z.string().trim().regex(EVM_ADDRESS_REGEX)])
  .nullable()
  .optional()
  .transform(v => (v === '' ? null : v))

const pushEmployeeSchema = z.object({
  id: uuidSchema,
  name: safeText(1, 100),
  userRole: employeeRoleSchema, // 'admin' | 'staff' のみ（selfCheckout 拒否）
  manualId: z.union([z.literal(''), z.string().trim().regex(MANUAL_ID_REGEX)]).default(''),
  barcodeId: z.union([z.literal(''), z.string().trim().regex(BARCODE_ID_REGEX)]).default(''),
  passcodeHash: z
    .union([z.literal(''), z.string().regex(PBKDF2_HASH_REGEX, 'PBKDF2 ハッシュ形式のみ許可されます。')])
    .default(''),
  status: activeStatusSchema.default('active'),
})

const pushDepartmentSchema = z.object({
  id: uuidSchema,
  name: safeText(1, 100),
})

const pushItemSchema = z.object({
  id: uuidSchema,
  barcodeId: z
    .union([
      z.literal(''),
      z
        .string()
        .trim()
        .regex(BARCODE_ID_REGEX)
        .refine(
          v => !isForbiddenItemBarcodeId(v),
          '17 文字のバーコード ID は特殊用途専用のため登録できません。',
        ),
    ])
    .nullable()
    .optional()
    .transform(v => (v === '' ? null : v)),
  name: safeText(1, 100),
  price: z.number().int().min(0).max(10_000_000),
  taxType: safeText(0, 100).nullable().optional(),
  isTaxIncluded: z.boolean().default(false),
  allowQuantityChange: z.boolean().default(true),
  allowDiscount: z.boolean().default(true),
  allowCashlessDiscount: z.boolean().default(true),
  deptId: uuidSchema.nullable().optional(),
})

const pushPaymentGroupSchema = z.object({
  id: uuidSchema,
  name: safeText(1, 100),
  color: argbColorSchema,
  weight: z.number().int().min(0).max(9999).default(100),
  isActive: z.boolean().default(true),
  allowCashlessDiscount: z.boolean().default(true),
})

const pushPaymentMethodSchema = z
  .object({
    id: uuidSchema,
    groupId: uuidSchema,
    name: safeText(1, 100),
    methodType: paymentMethodTypeSchema,
    linkType: paymentLinkTypeSchema,
    canIssueInvoice: z.boolean().default(true),
    canDelete: z.boolean().default(true),
    canUseSelfRegister: z.boolean().default(true),
    minAmount: z.number().int().min(0).max(10_000_000).default(0),
    weight: z.number().int().min(0).max(9999).default(100),
    isActive: z.boolean().default(true),
    walletAddress: optionalEvmAddress,
    contractAddress: optionalEvmAddress,
    chainId: z.number().int().min(1).nullable().optional(),
    tokenDecimals: z.number().int().min(0).max(36).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.methodType !== 'stablecoin') return
    if (!data.walletAddress) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['walletAddress'],
        message: 'ステーブルコイン決済には受け取りウォレットアドレスが必要です。',
      })
    }
    if (!data.contractAddress) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['contractAddress'],
        message: 'ステーブルコイン決済にはコントラクトアドレスが必要です。',
      })
    }
    if (
      data.walletAddress &&
      data.contractAddress &&
      data.walletAddress.toLowerCase() === data.contractAddress.toLowerCase()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['contractAddress'],
        message: '受け取りウォレットアドレスとコントラクトアドレスに同じアドレスは指定できません。',
      })
    }
    if (data.chainId == null || data.chainId < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['chainId'],
        message: 'ステーブルコイン決済には Chain ID（1以上の整数）が必要です。',
      })
    }
    if (data.tokenDecimals == null || data.tokenDecimals < 0 || data.tokenDecimals > 36) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['tokenDecimals'],
        message: 'ステーブルコイン決済には小数桁数（0〜36の整数）が必要です。',
      })
    }
  })

const pushMenuKeySchema = z.object({
  id: uuidSchema,
  status: activeStatusSchema.default('active'),
  weight: z.number().int().min(0).max(9999).default(100),
  menuName: safeText(1, 100),
  menuColor: argbColorSchema,
})

const pushMenuKeyItemSchema = z.object({
  id: uuidSchema,
  menuId: uuidSchema,
  itemId: uuidSchema,
  status: activeStatusSchema.default('active'),
  weight: z.number().int().min(0).max(9999).default(100),
  keyName: safeText(1, 100),
  keyColor: argbColorSchema,
})

const pushBundleRuleItemSchema = z.object({
  id: uuidSchema,
  targetType: z.enum(['item', 'dept']),
  targetId: uuidSchema,
  requiredQuantity: z.number().int().min(1).max(999).default(1),
})

const pushBundleRuleSchema = z.object({
  id: uuidSchema,
  name: safeText(1, 100),
  discountAmount: z.number().int().min(1).max(10_000_000),
  isActive: z.boolean().default(true),
  items: z.array(pushBundleRuleItemSchema).max(20).default([]),
})

const pushCashlessSettingSchema = z
  .object({
    isEnabled: z.boolean(),
    discountType: z.enum(['percent', 'amount']),
    discountValue: z.number().int().min(0).max(10_000_000),
  })
  .refine(
    data => (data.discountType === 'percent' ? data.discountValue <= 100 : true),
    { message: '割引率（percent）は 0〜100 の範囲で指定してください。', path: ['discountValue'] },
  )

const pushTaxRateSchema = z.object({
  id: uuidSchema,
  name: safeText(1, 100),
  taxRate: z.number().min(0).max(100),
  symbol: safeText(1, 4)
    .refine(v => Array.from(v).length === 1, '記号は 1 文字で入力してください。')
    .default('非'),
  isDefault: z.boolean().default(false),
})

const pushCustomerDisplaySettingsSchema = z.object({
  slideshowIntervalSeconds: z.number().int().min(2).max(120).default(8),
  slideshowMuted: z.boolean().default(true),
  completionAutoReturnSeconds: z.number().int().min(0).max(120).default(0),
})

export const posMasterPushSchema = z.object({
  storeId: uuidSchema,
  accountMasters: z.object({
    employees: z.array(pushEmployeeSchema).max(100),
    departments: z.array(pushDepartmentSchema).max(100),
    items: z.array(pushItemSchema).max(2000),
    paymentGroups: z.array(pushPaymentGroupSchema).max(50),
    paymentMethods: z.array(pushPaymentMethodSchema).max(200),
    taxRates: z.array(pushTaxRateSchema).max(50).optional().default([]),
    commonSettings: commonSettingsPutSchema.nullable().optional(),
  }),
  storeMasters: z.object({
    menuKeys: z.array(pushMenuKeySchema).max(50),
    menuKeyItems: z.array(pushMenuKeyItemSchema).max(500),
    bundleDiscountRules: z.array(pushBundleRuleSchema).max(100),
    cashlessDiscountSetting: pushCashlessSettingSchema,
    customerDisplay: pushCustomerDisplaySettingsSchema.nullable().optional(),
  }),
})

export type PosMasterPushInput = z.infer<typeof posMasterPushSchema>
