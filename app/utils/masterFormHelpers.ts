export const DEFAULT_TAX_FREE_ID = '00000000-0000-4000-8000-000000000000'
export const DEFAULT_CASH_PAYMENT_GROUP_ID = '00000000-0000-4000-8000-000000000010'
export const PAYMENT_ICON_MAX_BYTES = 10 * 1024 * 1024 // 10MB
export const ALLOWED_PAYMENT_ICON_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const

export function validatePaymentIconFile(file: { type: string; size: number }): string | null {
  if (!ALLOWED_PAYMENT_ICON_MIMES.includes(file.type as (typeof ALLOWED_PAYMENT_ICON_MIMES)[number])) {
    return 'PNG / JPEG / WebP 形式の画像を選択してください。'
  }
  if (file.size <= 0) {
    return '空の画像ファイルはアップロードできません。'
  }
  if (file.size > PAYMENT_ICON_MAX_BYTES) {
    return '画像サイズは 10MB 以下にしてください。'
  }
  return null
}

export interface SelectOption<T extends string = string> {
  value: T
  label: string
}

export const EMPLOYEE_ROLE_OPTIONS: ReadonlyArray<SelectOption<'admin' | 'settlement' | 'user'>> = [
  { value: 'admin', label: '管理者' },
  { value: 'settlement', label: '精算' },
  { value: 'user', label: 'ユーザー' },
]

export function getEmployeeRoleLabel(role: string): string {
  switch (role) {
    case 'admin':
      return '管理者'
    case 'settlement':
      return '精算'
    case 'user':
      return 'ユーザー'
    case 'staff':
      return 'スタッフ'
    default:
      return role
  }
}

export const PAYMENT_METHOD_TYPE_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: 'cash', label: '現金' },
  { value: 'gift', label: '商品券' },
  { value: 'credit', label: 'クレジットカード' },
  { value: 'emoney', label: '電子マネー' },
  { value: 'code', label: 'コード決済' },
  { value: 'stablecoin', label: 'ステーブルコイン' },
  { value: 'other', label: 'その他' },
]

export const PAYMENT_LINK_TYPE_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: 'none', label: '非連動' },
  { value: 'cashChanger', label: '自動釣銭機' },
  { value: 'stripeCredit', label: 'Stripe クレジット' },
  { value: 'squareCredit', label: 'Square クレジット' },
  { value: 'squareTransitEMoney', label: 'Square 交通系IC' },
  { value: 'squareiD', label: 'Square iD' },
  { value: 'squareQUICPay', label: 'Square QUICPay' },
  { value: 'squareCode', label: 'Square コード決済' },
  { value: 'storesCredit', label: 'STORES クレジット' },
  { value: 'storesTransitEmoney', label: 'STORES 交通系IC' },
  { value: 'storesiD', label: 'STORES iD' },
  { value: 'storesQUICPay', label: 'STORES QUICPay' },
  { value: 'storesCode', label: 'STORES コード決済' },
  { value: 'etherscanPolling', label: 'Etherscan 自動確認' },
  { value: 'etherscanManual', label: 'Etherscan 手動確認' },
]

export function getPaymentMethodTypeLabel(methodType: string): string {
  return PAYMENT_METHOD_TYPE_OPTIONS.find(o => o.value === methodType)?.label ?? methodType
}

export function getPaymentLinkTypeLabel(linkType: string): string {
  return PAYMENT_LINK_TYPE_OPTIONS.find(o => o.value === linkType)?.label ?? linkType
}

export const SELF_CHECKOUT_EMPLOYEE_ID = 'selfCheckout'

export function resolveTransactionEmployeeName(
  employeeId: string,
  employees: ReadonlyArray<{ id: string; name: string }>,
): string {
  if (employeeId === SELF_CHECKOUT_EMPLOYEE_ID) return 'セルフレジ'
  return employees.find(e => e.id === employeeId)?.name ?? '不明'
}

/**
 * taruPOS (employee_add_menu.dart) と同一形式のバーコード ID を生成する。
 * 各ブロック 1000〜9999 の 4 桁数字 × 3 ブロック (XXXX-XXXX-XXXX)。
 */
export function generateBarcodeId(): string {
  const part = () => String(Math.floor(1000 + Math.random() * 9000))
  return `${part()}-${part()}-${part()}`
}
