import {
  bigint,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { passkey, session, user } from './auth-schema'

export * from './auth-schema'
export {
  user as users,
  session as sessions,
  account as accounts,
  verification as verifications,
  passkey as passkeys,
  oauthAccessToken as oauthAccessTokens,
} from './auth-schema'

// --- taruPOS Store Computer Domain Tables ---

export const passkeyMeta = pgTable(
  'passkey_meta',
  {
    passkeyId: text('passkey_id')
      .primaryKey()
      .references(() => passkey.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('admin'), // 'admin' | 'pos_terminal'
    label: text('label').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [index('passkey_meta_user_idx').on(table.userId)],
)

export const sessionPasskeyRoles = pgTable('session_passkey_roles', {
  sessionId: text('session_id')
    .primaryKey()
    .references(() => session.id, { onDelete: 'cascade' }),
  passkeyId: text('passkey_id').references(() => passkey.id, { onDelete: 'set null' }),
  role: text('role').notNull().default('pos_terminal'), // 'admin' | 'pos_terminal'
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const pendingRegistrations = pgTable('pending_registrations', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  circleName: text('circle_name').notNull(),
  email: text('email').notNull(),
  adminName: text('admin_name').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const stores = pgTable(
  'stores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    storeName: text('store_name').notNull(),
    description: text('description'),
    receiptImageKey: text('receipt_image_key'),
    receiptImageSha256: text('receipt_image_sha256'),
    website: text('website'),
    mailAddr: text('mail_addr'),
    headerMessage: text('header_message'),
    footerMessage: text('footer_message'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('stores_user_idx').on(table.userId)],
)

export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    eventName: text('event_name').notNull(),
    eventShopName: text('event_shop_name'),
    eventLocation: text('event_location'),
    eventDate: date('event_date'),
    status: text('status').notNull().default('scheduled'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [
    index('events_user_idx').on(table.userId),
    index('events_store_idx').on(table.storeId),
  ],
)

export const userRegisterCounters = pgTable('user_register_counters', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  lastRegisterNumber: integer('last_register_number').notNull().default(0),
})

export const posTerminals = pgTable(
  'pos_terminals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    deviceUid: uuid('device_uid').notNull(),
    registerId: integer('register_id').notNull(),
    terminalName: text('terminal_name'),
    currentStoreId: uuid('current_store_id').references(() => stores.id, { onDelete: 'set null' }),
    currentEventId: uuid('current_event_id').references(() => events.id, { onDelete: 'set null' }),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [
    uniqueIndex('pos_terminals_user_device_uidx').on(table.userId, table.deviceUid),
    uniqueIndex('pos_terminals_user_register_id_uidx').on(table.userId, table.registerId),
  ],
)

// --- Master Integration Tables (MASTER_DATA_COMMON_SPECIFICATION.md) ---

// A. アカウント単位マスタ (userId スコープ)

export const employees = pgTable(
  'employees',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    userRole: text('user_role').notNull().default('staff'), // 'admin' | 'staff' | 'selfCheckout'
    manualId: text('manual_id').notNull().default(''),
    barcodeId: text('barcode_id').notNull().default(''),
    passcodeHash: text('passcode_hash').notNull().default(''),
    status: text('status').notNull().default('active'), // 'active' | 'inactive'
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('employees_user_idx').on(table.userId)],
)

export const departments = pgTable(
  'departments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('departments_user_idx').on(table.userId)],
)

export const items = pgTable(
  'items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    barcodeId: text('barcode_id'),
    name: text('name').notNull(),
    price: integer('price').notNull().default(0),
    taxType: text('tax_type'),
    isTaxIncluded: boolean('is_tax_included').notNull().default(false),
    allowQuantityChange: boolean('allow_quantity_change').notNull().default(true),
    allowDiscount: boolean('allow_discount').notNull().default(true),
    allowCashlessDiscount: boolean('allow_cashless_discount').notNull().default(true),
    deptId: uuid('dept_id').references(() => departments.id, { onDelete: 'set null' }),
    isConsignment: boolean('is_consignment').notNull().default(false),
    consignorId: uuid('consignor_id'),
    digitalDlEnabled: boolean('digital_dl_enabled').notNull().default(false),
    digitalDlSeq: integer('digital_dl_seq'),
    digitalDlPdfKey: text('digital_dl_pdf_key'),
    digitalDlPdfFilename: text('digital_dl_pdf_filename'),
    digitalDlPdfSize: bigint('digital_dl_pdf_size', { mode: 'number' }),
    digitalDlPdfSha256: text('digital_dl_pdf_sha256'),
    digitalDlR2Key: text('digital_dl_r2_key'),
    digitalDlR2SyncedSha256: text('digital_dl_r2_synced_sha256'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [
    index('items_user_idx').on(table.userId),
    index('items_user_barcode_idx').on(table.userId, table.barcodeId),
  ],
)

export const paymentGroups = pgTable(
  'payment_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: bigint('color', { mode: 'number' }).notNull().default(0),
    weight: integer('weight').notNull().default(100),
    isActive: boolean('is_active').notNull().default(true),
    allowCashlessDiscount: boolean('allow_cashless_discount').notNull().default(true),
    iconImageKey: text('icon_image_key'),
    iconImageSha256: text('icon_image_sha256'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('payment_groups_user_idx').on(table.userId)],
)

export const paymentMethods = pgTable(
  'payment_methods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    groupId: uuid('group_id')
      .notNull()
      .references(() => paymentGroups.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    methodType: text('method_type').notNull(),
    linkType: text('link_type').notNull(),
    canIssueInvoice: boolean('can_issue_invoice').notNull().default(true),
    canDelete: boolean('can_delete').notNull().default(true),
    canUseSelfRegister: boolean('can_use_self_register').notNull().default(true),
    minAmount: integer('min_amount').notNull().default(0),
    weight: integer('weight').notNull().default(100),
    isActive: boolean('is_active').notNull().default(true),
    walletAddress: text('wallet_address'),
    contractAddress: text('contract_address'),
    chainId: bigint('chain_id', { mode: 'number' }),
    tokenDecimals: integer('token_decimals'),
    iconImageKey: text('icon_image_key'),
    iconImageSha256: text('icon_image_sha256'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [
    index('payment_methods_user_idx').on(table.userId),
    index('payment_methods_group_idx').on(table.groupId),
  ],
)

// B. サークル単位マスタ (userId + storeId スコープ)

export const menuKeys = pgTable(
  'menu_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('active'),
    weight: integer('weight').notNull().default(100),
    menuName: text('menu_name').notNull(),
    menuColor: bigint('menu_color', { mode: 'number' }).notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('menu_keys_user_store_idx').on(table.userId, table.storeId)],
)

export const menuKeyItems = pgTable(
  'menu_key_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    menuId: uuid('menu_id')
      .notNull()
      .references(() => menuKeys.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('active'),
    weight: integer('weight').notNull().default(100),
    keyName: text('key_name').notNull(),
    keyColor: bigint('key_color', { mode: 'number' }).notNull().default(0),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [
    index('menu_key_items_menu_idx').on(table.menuId),
    index('menu_key_items_user_store_idx').on(table.userId, table.storeId),
  ],
)

export const bundleDiscountRules = pgTable(
  'bundle_discount_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    discountAmount: integer('discount_amount').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('bundle_discount_rules_user_store_idx').on(table.userId, table.storeId)],
)

export const bundleDiscountRuleItems = pgTable(
  'bundle_discount_rule_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => bundleDiscountRules.id, { onDelete: 'cascade' }),
    targetType: text('target_type').notNull(), // 'item' | 'dept'
    targetId: uuid('target_id').notNull(),
    requiredQuantity: integer('required_quantity').notNull().default(1),
  },
  table => [index('bundle_discount_rule_items_rule_idx').on(table.ruleId)],
)

export const cashlessDiscountSettings = pgTable('cashless_discount_settings', {
  storeId: uuid('store_id')
    .primaryKey()
    .references(() => stores.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  isEnabled: boolean('is_enabled').notNull().default(false),
  discountType: text('discount_type').notNull().default('percent'), // 'percent' | 'amount'
  discountValue: integer('discount_value').notNull().default(0),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

// C. 取引・売上データ (POS → ストコン 冪等 Upsert 同期)

export const transactions = pgTable(
  'transactions',
  {
    transactionId: uuid('transaction_id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    status: text('status').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }),
    registerId: text('register_id').notNull(),
    employeeId: text('employee_id').notNull(),
    eventId: text('event_id'),
    totalAmount: integer('total_amount').notNull(),
    subtotalAmount: integer('subtotal_amount').notNull(),
    taxAmount: integer('tax_amount').notNull(),
    taxInfo: text('tax_info').notNull().default('[]'),
    additionalInfo: text('additional_info'),
    syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    index('transactions_user_store_created_idx').on(table.userId, table.storeId, table.createdAt),
    index('transactions_user_store_event_idx').on(table.userId, table.storeId, table.eventId),
  ],
)

export const transactionItems = pgTable(
  'transaction_items',
  {
    id: uuid('id').primaryKey(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.transactionId, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    barcodeId: text('barcode_id'),
    name: text('name').notNull(),
    price: integer('price').notNull(),
    quantity: integer('quantity').notNull(),
    taxRate: doublePrecision('tax_rate').notNull().default(0),
    taxName: text('tax_name'),
    taxSymbol: text('tax_symbol'),
    isTaxIncluded: boolean('is_tax_included').notNull().default(false),
    discountType: text('discount_type'),
    discountAmount: doublePrecision('discount_amount'),
    itemTotalPrice: integer('item_total_price').notNull(),
    dept: text('dept'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  table => [index('transaction_items_tx_idx').on(table.transactionId)],
)

export const transactionPayments = pgTable(
  'transaction_payments',
  {
    id: uuid('id').primaryKey(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.transactionId, { onDelete: 'cascade' }),
    originalPaymentId: text('original_payment_id'),
    paymentMethodId: text('payment_method_id'),
    name: text('name').notNull(),
    methodType: text('method_type').notNull(),
    linkType: text('link_type').notNull(),
    amount: integer('amount').notNull(),
    paymentType: text('payment_type').notNull(),
    status: text('status').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    additionalInfo: text('additional_info'),
  },
  table => [index('transaction_payments_tx_idx').on(table.transactionId)],
)

export const transactionDiscounts = pgTable(
  'transaction_discounts',
  {
    id: uuid('id').primaryKey(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.transactionId, { onDelete: 'cascade' }),
    discountType: text('discount_type').notNull(),
    name: text('name').notNull(),
    amount: integer('amount').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  table => [index('transaction_discounts_tx_idx').on(table.transactionId)],
)

// D. 税率マスタ ＆ 共通運用設定 (アカウント共通: userId スコープ)

export const taxRates = pgTable(
  'tax_rates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    taxRate: doublePrecision('tax_rate').notNull().default(0),
    symbol: text('symbol').notNull().default('非'),
    isDefault: boolean('is_default').notNull().default(false),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('tax_rates_user_idx').on(table.userId)],
)

export const commonSettings = pgTable('common_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  autoLogoutValue: text('auto_logout_value').notNull().default('0'),
  selfCheckoutUnlockPattern: text('self_checkout_unlock_pattern').notNull().default('LRL'),
  discordWebhookStaffCall: text('discord_webhook_staff_call'),
  discordWebhookError: text('discord_webhook_error'),
  discordWebhookTransaction: text('discord_webhook_transaction'),
  discordWebhookInspection: text('discord_webhook_inspection'),
  discordWebhookOther: text('discord_webhook_other'),
  discordNotifyReceiptDsl: boolean('discord_notify_receipt_dsl').notNull().default(false),
  paymentServerEndpoint: text('payment_server_endpoint'),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const customerDisplaySettings = pgTable('customer_display_settings', {
  storeId: uuid('store_id')
    .primaryKey()
    .references(() => stores.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  slideshowIntervalSeconds: integer('slideshow_interval_seconds').notNull().default(8),
  slideshowMuted: boolean('slideshow_muted').notNull().default(true),
  completionAutoReturnSeconds: integer('completion_auto_return_seconds').notNull().default(0),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const customerDisplayMedia = pgTable(
  'customer_display_media',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    category: text('category').notNull(), // 'media' | 'acceptance'
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    extension: text('extension').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    storageKey: text('storage_key').notNull(),
    sha256: text('sha256').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [index('customer_display_media_store_cat_idx').on(table.storeId, table.category, table.sortOrder)],
)

// =========================================================================
// 在庫管理（棚卸資産・拠点別・委託品・POS外売上）＆ 経費管理（アカウント共通）
// =========================================================================

export const consignors = pgTable(
  'consignors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    circleName: text('circle_name').notNull(),
    representativeName: text('representative_name'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('consignors_user_idx').on(table.userId)],
)

export const inventoryLocations = pgTable(
  'inventory_locations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    partnerName: text('partner_name').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('inventory_locations_user_idx').on(table.userId)],
)

export const inventoryPurchases = pgTable(
  'inventory_purchases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'restrict' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => inventoryLocations.id, { onDelete: 'restrict' }),
    purchaseDate: text('purchase_date').notNull(),
    supplierName: text('supplier_name').notNull(),
    quantity: integer('quantity').notNull(),
    totalCost: integer('total_cost').notNull(),
    memo: text('memo'),
    invoiceFileKey: text('invoice_file_key'),
    invoiceFileName: text('invoice_file_name'),
    invoiceMimeType: text('invoice_mime_type'),
    invoiceSha256: text('invoice_sha256'),
    receiptFileKey: text('receipt_file_key'),
    receiptFileName: text('receipt_file_name'),
    receiptMimeType: text('receipt_mime_type'),
    receiptSha256: text('receipt_sha256'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [
    index('inventory_purchases_user_idx').on(table.userId),
    index('inventory_purchases_item_idx').on(table.itemId),
  ],
)

export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'restrict' }),
    movementType: text('movement_type').notNull(), // 'shipment' | 'return_in' | 'disposal' | 'sample'
    fromLocationId: uuid('from_location_id').references(() => inventoryLocations.id, { onDelete: 'restrict' }),
    toLocationId: uuid('to_location_id').references(() => inventoryLocations.id, { onDelete: 'restrict' }),
    movementDate: text('movement_date').notNull(),
    quantity: integer('quantity').notNull(),
    memo: text('memo'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [
    index('inventory_movements_user_idx').on(table.userId),
    index('inventory_movements_item_idx').on(table.itemId),
  ],
)

export const externalSales = pgTable(
  'external_sales',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => inventoryLocations.id, { onDelete: 'restrict' }),
    saleDate: text('sale_date').notNull(),
    channel: text('channel').notNull(),
    totalAmount: integer('total_amount').notNull(),
    memo: text('memo'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('external_sales_user_idx').on(table.userId)],
)

export const externalSaleItems = pgTable(
  'external_sale_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    externalSaleId: uuid('external_sale_id')
      .notNull()
      .references(() => externalSales.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
  },
  table => [index('external_sale_items_sale_idx').on(table.externalSaleId)],
)

export const expenseCategories = pgTable(
  'expense_categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    isPreset: boolean('is_preset').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(100),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('expense_categories_user_idx').on(table.userId)],
)

export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => expenseCategories.id, { onDelete: 'restrict' }),
    paymentDate: text('payment_date').notNull(),
    payee: text('payee').notNull(),
    amount: integer('amount').notNull(),
    purpose: text('purpose').notNull(),
    excludedAmount: integer('excluded_amount').notNull().default(0),
    excludedReason: text('excluded_reason'),
    allocationRatio: integer('allocation_ratio'),
    allocationReason: text('allocation_reason'),
    deductibleAmount: integer('deductible_amount').notNull(),
    invoiceFileKey: text('invoice_file_key'),
    invoiceFileName: text('invoice_file_name'),
    invoiceMimeType: text('invoice_mime_type'),
    invoiceSha256: text('invoice_sha256'),
    receiptFileKey: text('receipt_file_key'),
    receiptFileName: text('receipt_file_name'),
    receiptMimeType: text('receipt_mime_type'),
    receiptSha256: text('receipt_sha256'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [
    index('expenses_user_idx').on(table.userId),
    index('expenses_category_idx').on(table.categoryId),
  ],
)

export const paymentKeyVaults = pgTable('payment_key_vaults', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  credentialId: text('credential_id').notNull(),
  prfSalt: text('prf_salt').notNull(),
  iv: text('iv').notNull(),
  ciphertext: text('ciphertext').notNull(),
  hasStripeApiKey: boolean('has_stripe_api_key').notNull().default(false),
  hasEtherscanApiKey: boolean('has_etherscan_api_key').notNull().default(false),
  hasDlSigningKey: boolean('has_dl_signing_key').notNull().default(false),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const digitalDlCounters = pgTable('digital_dl_counters', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  lastItemSeq: integer('last_item_seq').notNull().default(0),
  lastKeySeq: integer('last_key_seq').notNull().default(0),
})

export const digitalDlSigningKeys = pgTable(
  'digital_dl_signing_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    keySeq: integer('key_seq').notNull(),
    publicKey: text('public_key').notNull(),
    label: text('label').notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'revoked'
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  table => [
    uniqueIndex('digital_dl_signing_keys_user_seq_uidx').on(table.userId, table.keySeq),
    index('digital_dl_signing_keys_user_idx').on(table.userId),
  ],
)

export const digitalDlSettings = pgTable('digital_dl_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  dlSiteUrl: text('dl_site_url').notNull().default(''),
  expireDays: integer('expire_days').notNull().default(365),
  maxDownloads: integer('max_downloads').notNull().default(5),
  activeKeySeq: integer('active_key_seq'),
  workerSyncUrl: text('worker_sync_url').notNull().default(''),
  workerSyncSecret: text('worker_sync_secret').notNull().default(''),
  r2Endpoint: text('r2_endpoint').notNull().default(''),
  r2Bucket: text('r2_bucket').notNull().default(''),
  r2AccessKeyId: text('r2_access_key_id').notNull().default(''),
  r2SecretAccessKey: text('r2_secret_access_key').notNull().default(''),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const reservations = pgTable(
  'reservations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    storeId: uuid('store_id')
      .notNull()
      .references(() => stores.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    reservationCode: text('reservation_code').notNull().unique(),
    pickupCode: text('pickup_code').notNull().unique(),
    customerName: text('customer_name').notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'fulfilled'
    fulfilledAt: timestamp('fulfilled_at', { withTimezone: true }),
    fulfilledTransactionId: text('fulfilled_transaction_id'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  table => [index('reservations_user_store_event_idx').on(table.userId, table.storeId, table.eventId)],
)

export const reservationItems = pgTable(
  'reservation_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => reservations.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  table => [
    index('reservation_items_res_idx').on(table.reservationId),
    uniqueIndex('reservation_items_res_item_uidx').on(table.reservationId, table.itemId),
  ],
)
