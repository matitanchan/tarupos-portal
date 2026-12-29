import type {
  BundleDiscountRule,
  BundleDiscountRuleItem,
  CashlessDiscountSetting,
  Circle,
  Dept,
  EventItem,
  MenuKey,
  MenuKeyItem,
  PaymentGroup,
  PaymentMethod,
  PosCommonSettings,
  PosEmployee,
  PosTerminalProfile,
  Product,
  TaxRate,
} from '~/types/portal'

export interface PosSyncPayloadInput {
  storeId: string
  stores: Circle[]
  events: EventItem[]
  items: Product[]
  depts: Dept[]
  taxRates: TaxRate[]
  menuKeys: MenuKey[]
  menuKeyItems: MenuKeyItem[]
  paymentGroups: PaymentGroup[]
  paymentMethods: PaymentMethod[]
  cashlessDiscountSetting: CashlessDiscountSetting
  bundleDiscountRules: BundleDiscountRule[]
  bundleDiscountRuleItems: BundleDiscountRuleItem[]
  employees: PosEmployee[]
  commonSettings: PosCommonSettings
  terminalProfiles: PosTerminalProfile[]
}

export function buildPosSyncPayload(input: PosSyncPayloadInput) {
  return {
    schemaVersion: 9,
    generatedAt: new Date().toISOString(),
    scope: {
      storeId: input.storeId,
    },
    masters: {
      storeInfo: input.stores,
      events: input.events,
      items: input.items,
      dept: input.depts,
      tax: input.taxRates,
      menuKeys: input.menuKeys,
      menuKeyItems: input.menuKeyItems,
      paymentGroups: input.paymentGroups,
      paymentMethods: input.paymentMethods,
      cashlessDiscountSettings: input.cashlessDiscountSetting,
      bundleDiscountRules: input.bundleDiscountRules,
      bundleDiscountRuleItems: input.bundleDiscountRuleItems,
      employees: input.employees,
    },
    settings: {
      common: input.commonSettings,
      terminalProfiles: input.terminalProfiles,
    },
  }
}
