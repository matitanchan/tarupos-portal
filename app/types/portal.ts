export type CircleContextId = 'all' | string

export type ProductType = '本' | 'グッズ' | 'DL'

export type SalesChannel = 'イベント会場' | '通販' | '委託販売'

export type SyncDeviceStatus = 'オンライン' | 'オフライン' | '競合あり'

export type PosTransactionType = 'sales' | 'deposit' | 'withdrawal' | 'open' | 'check' | 'settlement'
export type PosTransactionStatus = 'completed' | 'cancelled'
export type PosPaymentMethodType = 'cash' | 'gift' | 'credit' | 'emoney' | 'code' | 'other'
export type PosPaymentType = 'payment' | 'deposit' | 'withdrawal' | 'refund'
export type PosItemDiscountType = 'subtract' | 'percent'
export type PosTransactionDiscountType = 'bundle' | 'cashless'

export interface Circle {
  id: string
  name: string
  description: string
  registerId: string
  receiptImage?: string
  website?: string
  mailAddr?: string
  headerMessage?: string
  footerMessage?: string
  version?: number
  updatedAt?: string
}

export interface RegisteredPosTerminal {
  id: string
  deviceUid: string
  registerId: number
  terminalName: string
  currentStoreId: string | null
  currentEventId: string | null
  lastSyncedAt: string
}

export interface EventItem {
  id: string
  circleId: string
  name: string
  shopName?: string
  location?: string
  date: string
  channel: SalesChannel
  status: '開催予定' | '開催中' | '終了'
}

export interface Dept {
  id: string
  name: string
}

export interface TaxRate {
  id: string
  name: string
  taxRate: number
  symbol: string
  isDefault: boolean
}

export interface MenuKey {
  id: string
  status: 'active' | 'inactive'
  weight: number
  menuName: string
  menuColor: number
}

export interface MenuKeyItem {
  id: string
  weight: number
  menuId: string
  itemId: string
  status: 'active' | 'inactive'
  keyName: string
  keyColor: number
}

export interface PaymentGroup {
  id: string
  name: string
  color: number
  isActive: boolean
  allowCashlessDiscount: boolean
}

export interface PaymentMethod {
  id: string
  groupId: string
  name: string
  methodType: PosPaymentMethodType
  linkType: string
  canIssueInvoice: boolean
  canDelete: boolean
  canUseSelfRegister: boolean
  minAmount: number
  isActive: boolean
}

export interface CashlessDiscountSetting {
  id: string
  isEnabled: boolean
  discountType: 'percent' | 'amount'
  discountValue: number
}

export interface BundleDiscountRule {
  id: string
  name: string
  discountAmount: number
  isActive: boolean
}

export interface BundleDiscountRuleItem {
  id: string
  ruleId: string
  targetType: 'item' | 'dept'
  targetId: string
  requiredQuantity: number
}

export interface PosEmployee {
  id: string
  name: string
  userRole: 'admin' | 'user' | 'selfCheckout'
  manualId: string
  barcodeId: string
  passcodeHash: string
  status: 'active' | 'inactive'
}

export interface Product {
  id: string
  circleId: string
  title: string
  type: ProductType
  price: number
  cost: number
  printRun: number
  code: string
  barcodeId?: string
  deptId?: string
  taxTypeId?: string
  isTaxIncluded: boolean
  allowQuantityChange: boolean
  allowDiscount: boolean
  allowCashlessDiscount: boolean
  updatedAt: string
  version: number
}

export interface Sale {
  id: string
  circleId: string
  eventId: string
  productId: string
  channel: SalesChannel
  quantity: number
  unitPrice: number
  unitCost: number
  soldAt: string
}

export interface PosTaxBreakdown {
  taxRate: number
  taxName: string
  symbol: string
  targetAmount: number
  taxAmount: number
}

export interface PosTransactionItem {
  id: string
  itemId: string
  barcodeId?: string
  name: string
  price: number
  quantity: number
  taxRate: number
  taxName: string
  taxSymbol: string
  isTaxIncluded: boolean
  discountType?: PosItemDiscountType
  discountAmount?: number
  itemTotalPrice: number
  deptId?: string
}

export interface PosTransactionPayment {
  id: string
  paymentMethodId: string
  name: string
  methodType: PosPaymentMethodType
  linkType: string
  amount: number
  paymentType: PosPaymentType
  status: PosTransactionStatus
  receivedAmount?: number
  changeAmount?: number
}

export interface PosTransactionDiscount {
  id: string
  discountType: PosTransactionDiscountType
  name: string
  amount: number
}

export interface PosTransaction {
  transactionId: string
  type: PosTransactionType
  status: PosTransactionStatus
  createdAt: string
  storeId: string
  registerId: string
  employeeId: string
  eventId: string | null
  totalAmount: number
  subtotalAmount: number
  taxAmount: number
  taxInfo: PosTaxBreakdown[]
  items: PosTransactionItem[]
  payments: PosTransactionPayment[]
  discounts: PosTransactionDiscount[]
  reason?: string
  note?: string
  changeAmount?: number
}

export interface PendingStripeTransaction {
  id: string
  paymentIntentId: string
  readerId: string
  amount: number
  paymentMethodName: string
  createdAt: string
}

export interface InspectionPaymentSnapshot {
  methodName: string
  amount: number
  count: number
}

export interface InspectionSettlementRecord {
  id: string
  type: 'open' | 'check' | 'settlement'
  storeId: string
  registerId: string
  eventId: string | null
  employeeId: string
  recordedAt: string
  expectedCash: number
  actualCash: number
  totalSales: number
  paymentBreakdown: InspectionPaymentSnapshot[]
  note?: string
}

export interface PosTerminalProfile {
  id: string
  storeId: string
  registerId: string
  name: string
  cashChanger: {
    enabled: boolean
    endpoint: string
  }
  stripeCredit: {
    enabled: boolean
    endpoint: string
    readerId: string
    apiKey: string
  }
  receiptPrinter: {
    enabled: boolean
    baseUrl: string
    endpoint80mm: string
    endpoint58mm: string
    paperSize: '80mm' | '58mm'
  }
  barcodeScanner: {
    enabled: boolean
    port: string
    options: string
  }
}

export interface PosCommonSettings {
  autoLogoutMinutes: number
  selfCheckoutPattern: string
  soundEnabled: boolean
  discordWebhooks: {
    sales: string
    refund: string
    error: string
    staffCall: string
    inspection: string
  }
}

export interface SyncDevice {
  id: string
  name: string
  circleName: string
  status: SyncDeviceStatus
  lastSyncedAt: string
  pendingCount: number
  appVersion: string
}

export interface SyncConflict {
  id: string
  entity: string
  targetName: string
  field: string
  serverValue: string
  localValue: string
  detectedAt: string
  resolved: boolean
  resolution?: 'server' | 'local'
}
