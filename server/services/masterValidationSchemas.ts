import { z } from 'zod'
import { uuidSchema } from './validationSchemas'

const CONTROL_CHARS_REGEX = /[\x00-\x1f\x7f]/
const PASSCODE_5_DIGITS_REGEX = /^\d{5}$/
const MANUAL_ID_REGEX = /^[A-Za-z0-9_-]{1,32}$/
const BARCODE_ID_REGEX = /^[A-Za-z0-9._-]{1,64}$/
const EVM_ADDRESS_REGEX = /^0x[0-9a-fA-F]{40}$/

const argbColorSchema = z.number().int().min(0).max(0xffffffff)

function singleLineText(minLen: number, maxLen: number, requiredMessage?: string) {
  return z
    .string()
    .trim()
    .min(minLen, requiredMessage)
    .max(maxLen, `${maxLen} 文字以内で入力してください。`)
    .refine(v => !CONTROL_CHARS_REGEX.test(v), {
      message: '制御文字（改行・タブ等）は使用できません。',
    })
}

const optionalSingleLineText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `${maxLen} 文字以内で入力してください。`)
    .refine(v => !CONTROL_CHARS_REGEX.test(v), {
      message: '制御文字（改行・タブ等）は使用できません。',
    })

const optionalEvmAddressSchema = z
  .union([
    z.literal(''),
    z
      .string()
      .trim()
      .regex(EVM_ADDRESS_REGEX, '0x で始まる 40 桁の 16 進アドレス形式で入力してください。'),
  ])
  .nullable()
  .optional()
  .transform(v => (v === '' ? null : v))

export const employeeRoleSchema = z.enum(['admin', 'settlement', 'user', 'staff'])
export const activeStatusSchema = z.enum(['active', 'inactive'])

export const PAYMENT_METHOD_TYPES = [
  'cash',
  'gift',
  'credit',
  'emoney',
  'code',
  'stablecoin',
  'other',
] as const

export const PAYMENT_LINK_TYPES = [
  'none',
  'cashChanger',
  'stripeCredit',
  'squareCredit',
  'squareTransitEMoney',
  'squareiD',
  'squareQUICPay',
  'squareCode',
  'storesCredit',
  'storesTransitEmoney',
  'storesiD',
  'storesQUICPay',
  'storesCode',
  'etherscanPolling',
  'etherscanManual',
] as const

export const paymentMethodTypeSchema = z.enum(PAYMENT_METHOD_TYPES)
export const paymentLinkTypeSchema = z.enum(PAYMENT_LINK_TYPES)

export const employeeCreateSchema = z.object({
  name: singleLineText(1, 100, '従業員名を入力してください。'),
  userRole: employeeRoleSchema,
  manualId: z
    .string()
    .trim()
    .regex(MANUAL_ID_REGEX, '手入力用 ID は半角英数字・ハイフン・アンダースコア（1〜32文字）で入力してください。'),
  barcodeId: z
    .string()
    .trim()
    .regex(
      BARCODE_ID_REGEX,
      'バーコード ID は半角英数字・記号（._-）（1〜64文字）で入力してください。',
    ),
  passcode: z
    .string()
    .regex(PASSCODE_5_DIGITS_REGEX, 'パスコードは半角数字5桁で入力してください。'),
  status: activeStatusSchema.optional(),
})

export const employeeUpdateSchema = z.object({
  name: singleLineText(1, 100, '従業員名を入力してください。').optional(),
  userRole: employeeRoleSchema.optional(),
  manualId: z
    .string()
    .trim()
    .regex(MANUAL_ID_REGEX, '手入力用 ID は半角英数字・ハイフン・アンダースコア（1〜32文字）で入力してください。')
    .optional(),
  barcodeId: z
    .union([
      z.literal(''),
      z
        .string()
        .trim()
        .regex(
          BARCODE_ID_REGEX,
          'バーコード ID は半角英数字・記号（._-）（1〜64文字）で入力してください。',
        ),
    ])
    .optional(),
  passcode: z
    .union([
      z.literal(''),
      z.string().regex(PASSCODE_5_DIGITS_REGEX, 'パスコードは半角数字5桁で入力してください。'),
    ])
    .optional(),
  status: activeStatusSchema.optional(),
})

export const departmentCreateSchema = z.object({
  name: singleLineText(1, 100, '部門名を入力してください。'),
})

export const departmentUpdateSchema = z.object({
  name: singleLineText(1, 100, '部門名を入力してください。'),
})

export const itemCreateSchema = z.object({
  name: singleLineText(1, 100, '商品名を入力してください。'),
  barcodeId: z
    .union([
      z.literal(''),
      z
        .string()
        .trim()
        .regex(
          BARCODE_ID_REGEX,
          'バーコード ID は半角英数字・記号（._-）（1〜64文字）で入力してください。',
        ),
    ])
    .nullable()
    .optional()
    .transform(v => (v === '' ? null : v)),
  price: z.number().int().min(0, '単価は 0 以上で入力してください。').max(10_000_000),
  taxType: optionalSingleLineText(100).nullable().optional(),
  isTaxIncluded: z.boolean().optional(),
  allowQuantityChange: z.boolean().optional(),
  allowDiscount: z.boolean().optional(),
  allowCashlessDiscount: z.boolean().optional(),
  deptId: uuidSchema.nullable().optional(),
  isConsignment: z.boolean().optional(),
  consignorId: uuidSchema.nullable().optional(),
})

export const itemUpdateSchema = z.object({
  name: singleLineText(1, 100, '商品名を入力してください。').optional(),
  barcodeId: z
    .union([
      z.literal(''),
      z
        .string()
        .trim()
        .regex(
          BARCODE_ID_REGEX,
          'バーコード ID は半角英数字・記号（._-）（1〜64文字）で入力してください。',
        ),
    ])
    .nullable()
    .optional()
    .transform(v => (v === '' ? null : v)),
  price: z.number().int().min(0).max(10_000_000).optional(),
  taxType: optionalSingleLineText(100).nullable().optional(),
  isTaxIncluded: z.boolean().optional(),
  allowQuantityChange: z.boolean().optional(),
  allowDiscount: z.boolean().optional(),
  allowCashlessDiscount: z.boolean().optional(),
  deptId: uuidSchema.nullable().optional(),
  isConsignment: z.boolean().optional(),
  consignorId: uuidSchema.nullable().optional(),
})

export const paymentGroupCreateSchema = z.object({
  name: singleLineText(1, 100, '決済グループ名を入力してください。'),
  color: argbColorSchema,
  weight: z.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().optional(),
  allowCashlessDiscount: z.boolean().optional(),
})

export const paymentGroupUpdateSchema = paymentGroupCreateSchema.partial()

export const paymentGroupsReorderSchema = z.object({
  orderedIds: z.array(uuidSchema).min(1).max(50),
})

export const paymentMethodsReorderSchema = z.object({
  groupId: uuidSchema,
  orderedIds: z.array(uuidSchema).min(1).max(200),
})

const paymentMethodBaseSchema = z.object({
  groupId: uuidSchema,
  name: singleLineText(1, 100, '決済方法名を入力してください。'),
  methodType: paymentMethodTypeSchema,
  linkType: paymentLinkTypeSchema,
  canIssueInvoice: z.boolean().optional(),
  canDelete: z.boolean().optional(),
  canUseSelfRegister: z.boolean().optional(),
  minAmount: z.number().int().min(0).max(10_000_000).optional(),
  weight: z.number().int().min(0).max(9999).optional(),
  isActive: z.boolean().optional(),
  walletAddress: optionalEvmAddressSchema,
  contractAddress: optionalEvmAddressSchema,
  chainId: z.number().int().min(1).nullable().optional(),
  tokenDecimals: z.number().int().min(0).max(36).nullable().optional(),
})

export const paymentMethodCreateSchema = paymentMethodBaseSchema.superRefine((data, ctx) => {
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

export const paymentMethodUpdateSchema = paymentMethodBaseSchema.partial().superRefine((data, ctx) => {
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
})

export const menuKeyCreateSchema = z.object({
  menuName: singleLineText(1, 100, 'メニュータブ名を入力してください。'),
  menuColor: argbColorSchema,
  weight: z.number().int().min(0).max(9999).optional(),
  status: activeStatusSchema.optional(),
})

export const menuKeyUpdateSchema = menuKeyCreateSchema.partial()

export const menuKeyItemCreateSchema = z.object({
  itemId: uuidSchema,
  keyName: singleLineText(1, 100, 'キー表示名を入力してください。'),
  keyColor: argbColorSchema,
  weight: z.number().int().min(0).max(9999).optional(),
  status: activeStatusSchema.optional(),
})

export const menuKeyItemUpdateSchema = menuKeyItemCreateSchema.partial()

export const bundleDiscountItemInputSchema = z.object({
  targetType: z.enum(['item', 'dept']),
  targetId: uuidSchema,
  requiredQuantity: z.number().int().min(1).max(999).default(1),
})

export const bundleDiscountCreateSchema = z.object({
  name: singleLineText(1, 100, '割引ルール名を入力してください。'),
  discountAmount: z.number().int().min(1, '値引額は 1 円以上で入力してください。').max(10_000_000),
  isActive: z.boolean().optional(),
  items: z
    .array(bundleDiscountItemInputSchema)
    .min(1, '構成条件を 1 件以上指定してください。')
    .max(20, '構成条件は最大 20 件までです。'),
})

export const bundleDiscountUpdateSchema = bundleDiscountCreateSchema.partial()

export const cashlessDiscountPutSchema = z
  .object({
    isEnabled: z.boolean(),
    discountType: z.enum(['percent', 'amount']),
    discountValue: z.number().int().min(0).max(10_000_000),
  })
  .refine(
    data => (data.discountType === 'percent' ? data.discountValue <= 100 : true),
    { message: '割引率（percent）は 0〜100 の範囲で指定してください。', path: ['discountValue'] },
  )

export const taxRateCreateSchema = z.object({
  name: singleLineText(1, 100, '税率名を入力してください。'),
  taxRate: z.number().min(0, '税率は 0 以上で入力してください。').max(100, '税率は 100 以下で入力してください。'),
  symbol: singleLineText(1, 4, '記号は 1 文字で入力してください。')
    .refine(v => Array.from(v).length === 1, '記号は 1 文字で入力してください。')
    .default('非'),
  isDefault: z.boolean().optional().default(false),
})

export const taxRateUpdateSchema = taxRateCreateSchema.partial()

const DISCORD_WEBHOOK_URL_REGEX =
  /^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/

const optionalDiscordWebhookUrlSchema = z
  .union([
    z.literal(''),
    z
      .string()
      .trim()
      .max(512)
      .regex(
        DISCORD_WEBHOOK_URL_REGEX,
        'Discord Webhook URL は https://discord.com/api/webhooks/... の形式で入力してください。',
      ),
  ])
  .nullable()
  .optional()
  .transform(v => (v === '' || v === undefined ? null : v))

const SELF_CHECKOUT_PATTERN_REGEX = /^[LR]{1,20}$/

export const commonSettingsPutSchema = z.object({
  autoLogoutValue: z
    .string()
    .trim()
    .regex(/^\d{1,6}$/, '自動ログアウト時間は 0 以上の整数（秒）で入力してください。')
    .default('0'),
  selfCheckoutUnlockPattern: z
    .union([
      z.literal(''),
      z
        .string()
        .trim()
        .regex(
          SELF_CHECKOUT_PATTERN_REGEX,
          'セルフレジ解除パターンは L（左）と R（右）のみで 1〜20 文字で指定してください。',
        ),
    ])
    .nullable()
    .optional()
    .transform(v => (!v || v.trim() === '' ? 'LRL' : v.trim())),
  discordWebhookStaffCall: optionalDiscordWebhookUrlSchema,
  discordWebhookError: optionalDiscordWebhookUrlSchema,
  discordWebhookTransaction: optionalDiscordWebhookUrlSchema,
  discordWebhookInspection: optionalDiscordWebhookUrlSchema,
  discordWebhookOther: optionalDiscordWebhookUrlSchema,
  discordNotifyReceiptDsl: z.boolean().default(false),
})

export const customerDisplaySettingsPutSchema = z.object({
  slideshowIntervalSeconds: z
    .number()
    .int()
    .min(2, 'スライド切替間隔は 2〜120 秒の範囲で入力してください。')
    .max(120, 'スライド切替間隔は 2〜120 秒の範囲で入力してください。')
    .default(8),
  slideshowMuted: z.boolean().default(true),
  completionAutoReturnSeconds: z
    .number()
    .int()
    .min(0, '自動復帰秒数は 0〜120 秒の範囲で入力してください。')
    .max(120, '自動復帰秒数は 0〜120 秒の範囲で入力してください。')
    .default(0),
  mediaOrder: z.array(uuidSchema).max(20).optional(),
  acceptanceOrder: z.array(uuidSchema).max(10).optional(),
})
