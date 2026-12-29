import { computed, ref, watch } from 'vue'
import {
  mockBundleDiscountRuleItems,
  mockBundleDiscountRules,
  mockCashlessDiscountSetting,
  mockCircles,
  mockCommonSettings,
  mockDepts,
  mockEmployees,
  mockEvents,
  mockInspectionRecords,
  mockMenuKeyItems,
  mockMenuKeys,
  mockPaymentGroups,
  mockPaymentMethods,
  mockPendingStripeTransactions,
  mockPosTransactions,
  mockProducts,
  mockSales,
  mockSyncConflicts,
  mockSyncDevices,
  mockTaxRates,
  mockTerminalProfiles,
} from '~/data/mockData'
import {
  calculateSummaryFromFiltered,
  filterByCircle,
  filterByDateRange,
  filterByEvent,
} from '~/utils/analytics'
import { calculatePosTransactionTotals } from '~/utils/pos'
import { recalculateWeights, reorderByIndex } from '~/utils/menuKeys'
import type {
  BundleDiscountRule,
  BundleDiscountRuleItem,
  CashlessDiscountSetting,
  Circle,
  CircleContextId,
  Dept,
  EventItem,
  InspectionSettlementRecord,
  MenuKey,
  MenuKeyItem,
  PaymentGroup,
  PaymentMethod,
  PosCommonSettings,
  PosEmployee,
  PosTerminalProfile,
  PosTransaction,
  Product,
  RegisteredPosTerminal,
  Sale,
  SyncConflict,
  TaxRate,
} from '~/types/portal'

export type NewSaleInput = Omit<Sale, 'id'>

export function useCircleContext() {
  const selectedCircleId = useState<CircleContextId>('selected-circle-id', () => 'all')
  const selectedEventId = useState<string>('selected-event-id', () => 'all')
  const dateFrom = useState<string>('filter-date-from', () => '')
  const dateTo = useState<string>('filter-date-to', () => '')

  const circlesState = useState<Circle[]>('pos-stores', () => mockCircles.map(c => ({ ...c })))
  const eventsState = useState<EventItem[]>('pos-events', () => mockEvents.map(e => ({ ...e })))
  const productsState = useState<Product[]>('pos-items', () => mockProducts.map(p => ({ ...p })))
  const deptsState = useState<Dept[]>('pos-depts', () => mockDepts.map(d => ({ ...d })))
  const taxRatesState = useState<TaxRate[]>('pos-taxes', () => mockTaxRates.map(t => ({ ...t })))
  const menuKeysState = useState<MenuKey[]>('pos-menu-keys', () => mockMenuKeys.map(m => ({ ...m })))
  const menuKeyItemsState = useState<MenuKeyItem[]>('pos-menu-key-items', () => mockMenuKeyItems.map(m => ({ ...m })))
  const paymentGroupsState = useState<PaymentGroup[]>('pos-payment-groups', () => mockPaymentGroups.map(g => ({ ...g })))
  const paymentMethodsState = useState<PaymentMethod[]>('pos-payment-methods', () => mockPaymentMethods.map(m => ({ ...m })))
  const cashlessDiscountState = useState<CashlessDiscountSetting>('pos-cashless-discount', () => ({ ...mockCashlessDiscountSetting }))
  const bundleRulesState = useState<BundleDiscountRule[]>('pos-bundle-rules', () => mockBundleDiscountRules.map(r => ({ ...r })))
  const bundleRuleItemsState = useState<BundleDiscountRuleItem[]>('pos-bundle-rule-items', () => mockBundleDiscountRuleItems.map(i => ({ ...i })))
  const employeesState = useState<PosEmployee[]>('pos-employees', () => mockEmployees.map(e => ({ ...e })))
  const terminalProfilesState = useState<PosTerminalProfile[]>('pos-terminal-profiles', () =>
    mockTerminalProfiles.map(t => ({
      ...t,
      cashChanger: { ...t.cashChanger },
      stripeCredit: { ...t.stripeCredit },
      receiptPrinter: { ...t.receiptPrinter },
      barcodeScanner: { ...t.barcodeScanner },
    })),
  )
  const commonSettingsState = useState<PosCommonSettings>('pos-common-settings', () => ({
    ...mockCommonSettings,
    discordWebhooks: { ...mockCommonSettings.discordWebhooks },
  }))

  const salesState = useState<Sale[]>('mock-sales', () => mockSales.map(s => ({ ...s })))
  const transactionsState = useState<PosTransaction[]>('mock-pos-transactions', () =>
    mockPosTransactions.map(t => ({
      ...t,
      items: t.items.map(i => ({ ...i })),
      payments: t.payments.map(p => ({ ...p })),
      discounts: t.discounts.map(d => ({ ...d })),
      taxInfo: t.taxInfo.map(ti => ({ ...ti })),
    })),
  )
  const inspectionRecordsState = useState<InspectionSettlementRecord[]>('mock-inspections', () =>
    mockInspectionRecords.map(r => ({
      ...r,
      paymentBreakdown: r.paymentBreakdown.map(p => ({ ...p })),
    })),
  )
  const conflicts = useState<SyncConflict[]>('mock-sync-conflicts', () =>
    mockSyncConflicts.map(c => ({ ...c })),
  )
  const mobileMenuOpen = useState<boolean>('mobile-menu-open', () => false)
  const saleModalOpen = useState<boolean>('sale-modal-open', () => false)
  const toastMessage = ref<string | null>(null)

  const registeredTerminalsState = useState<RegisteredPosTerminal[]>('mock-registered-terminals', () => [
    {
      id: 'reg-term-1',
      deviceUid: '550e8400-e29b-41d4-a716-446655440001',
      registerId: 1,
      terminalName: 'レジ1 (Windows タブレット)',
      currentStoreId: mockCircles[0]?.id ?? null,
      currentEventId: mockEvents[0]?.id ?? null,
      lastSyncedAt: '2026-12-27T11:30:00Z',
    },
    {
      id: 'reg-term-2',
      deviceUid: '550e8400-e29b-41d4-a716-446655440002',
      registerId: 2,
      terminalName: 'レジ2 (予備機)',
      currentStoreId: mockCircles[0]?.id ?? null,
      currentEventId: null,
      lastSyncedAt: '2026-12-27T10:15:00Z',
    },
  ])

  const upsertCircle = (input: Omit<Circle, 'id' | 'registerId'> & { id?: string; registerId?: string }) => {
    const now = new Date().toISOString()
    if (input.id) {
      circlesState.value = circlesState.value.map(c =>
        c.id === input.id
          ? {
              ...c,
              ...input,
              id: c.id,
              registerId: input.registerId ?? c.registerId,
              version: (c.version ?? 1) + 1,
              updatedAt: now,
            }
          : c,
      )
      return circlesState.value.find(c => c.id === input.id)!
    }
    const created: Circle = {
      ...input,
      id: `store-${Date.now()}`,
      registerId: input.registerId ?? 'auto',
      version: 1,
      updatedAt: now,
    }
    circlesState.value = [...circlesState.value, created]
    return created
  }

  const deleteCircle = (id: string) => {
    circlesState.value = circlesState.value.filter(c => c.id !== id)
    if (selectedCircleId.value === id) {
      selectedCircleId.value = 'all'
    }
  }

  const registerMockTerminal = (terminalName: string) => {
    const maxReg = registeredTerminalsState.value.reduce((acc, t) => Math.max(acc, t.registerId), 0)
    const nextRegisterId = maxReg + 1
    const created: RegisteredPosTerminal = {
      id: `reg-term-${Date.now()}`,
      deviceUid: `550e8400-e29b-41d4-a716-${String(Date.now()).slice(-12)}`,
      registerId: nextRegisterId,
      terminalName: terminalName.trim() || `レジ${nextRegisterId}`,
      currentStoreId: selectedCircleId.value !== 'all' ? selectedCircleId.value : (circlesState.value[0]?.id ?? null),
      currentEventId: null,
      lastSyncedAt: new Date().toISOString(),
    }
    registeredTerminalsState.value = [...registeredTerminalsState.value, created]
    return created
  }

  const circles = computed(() => circlesState.value)
  const selectedCircle = computed(
    () => circlesState.value.find(c => c.id === selectedCircleId.value) ?? null,
  )

  const scopedEvents = computed(() => filterByCircle(eventsState.value, selectedCircleId.value))
  const scopedProducts = computed(() => filterByCircle(productsState.value, selectedCircleId.value))

  watch(selectedCircleId, () => {
    if (
      selectedEventId.value !== 'all' &&
      !scopedEvents.value.some(event => event.id === selectedEventId.value)
    ) {
      selectedEventId.value = 'all'
    }
  })

  const scopedSales = computed(() => {
    const byCircle = filterByCircle(salesState.value, selectedCircleId.value)
    const byEvent = filterByEvent(byCircle, selectedEventId.value)
    return filterByDateRange(byEvent, s => s.soldAt, dateFrom.value, dateTo.value)
  })

  const summary = computed(() => calculateSummaryFromFiltered(scopedSales.value))

  const scopedTransactions = computed(() => {
    return transactionsState.value.filter((tx) => {
      if (selectedCircleId.value !== 'all' && tx.storeId !== selectedCircleId.value) return false
      if (selectedEventId.value !== 'all' && tx.eventId !== selectedEventId.value) return false
      const datePart = tx.createdAt.slice(0, 10)
      if (dateFrom.value && datePart < dateFrom.value) return false
      if (dateTo.value && datePart > dateTo.value) return false
      return true
    })
  })

  const scopedInspections = computed(() => {
    return inspectionRecordsState.value.filter((record) => {
      if (selectedCircleId.value !== 'all' && record.storeId !== selectedCircleId.value) return false
      if (selectedEventId.value !== 'all' && record.eventId !== selectedEventId.value) return false
      const datePart = record.recordedAt.slice(0, 10)
      if (dateFrom.value && datePart < dateFrom.value) return false
      if (dateTo.value && datePart > dateTo.value) return false
      return true
    })
  })

  const selectedEvent = computed(
    () => eventsState.value.find(e => e.id === selectedEventId.value) ?? null,
  )

  const unresolvedConflictsCount = computed(
    () => conflicts.value.filter(c => !c.resolved).length,
  )

  const pendingSyncCount = computed(() =>
    mockSyncDevices.reduce((sum, d) => sum + d.pendingCount, 0),
  )

  const getCircleName = (circleId: string | null) => {
    if (!circleId) return '共通'
    return circlesState.value.find(c => c.id === circleId)?.name ?? '不明'
  }

  const getProductName = (productId: string) => {
    return productsState.value.find(p => p.id === productId)?.title ?? '不明'
  }

  const getEventName = (eventId: string | null) => {
    if (!eventId) return '—'
    return eventsState.value.find(e => e.id === eventId)?.name ?? '不明'
  }

  const getDeptName = (deptId?: string) => {
    if (!deptId) return '未設定'
    return deptsState.value.find(d => d.id === deptId)?.name ?? '未設定'
  }

  const getTaxRate = (taxTypeId?: string) => {
    return taxRatesState.value.find(t => t.id === taxTypeId) ?? taxRatesState.value[0]!
  }

  const getEmployeeName = (employeeId: string) => {
    return employeesState.value.find(e => e.id === employeeId)?.name ?? '不明'
  }

  const resetFilters = () => {
    selectedEventId.value = 'all'
    dateFrom.value = ''
    dateTo.value = ''
  }

  // Sales & Transactions
  const addSale = (input: NewSaleInput): Sale => {
    const newSale: Sale = { ...input, id: `s-web-${Date.now()}` }
    salesState.value = [newSale, ...salesState.value]

    const product = productsState.value.find(p => p.id === input.productId)
    const tax = getTaxRate(product?.taxTypeId)
    const isTaxIncluded = product?.isTaxIncluded ?? true
    const calc = calculatePosTransactionTotals(
      [
        {
          price: input.unitPrice,
          quantity: input.quantity,
          taxRate: tax.taxRate,
          taxName: tax.name,
          taxSymbol: tax.symbol,
          isTaxIncluded,
        },
      ],
      [],
    )
    const tx: PosTransaction = {
      transactionId: `tx-web-${Date.now().toString().slice(-6)}`,
      type: 'sales',
      status: 'completed',
      createdAt: input.soldAt,
      storeId: input.circleId,
      registerId: 'WEB',
      employeeId: 'emp-admin',
      eventId: input.eventId,
      totalAmount: calc.totalAmount,
      subtotalAmount: calc.subtotalAmount,
      taxAmount: calc.taxAmount,
      taxInfo: calc.taxInfo,
      items: [
        {
          id: `ti-${Date.now()}`,
          itemId: input.productId,
          barcodeId: product?.barcodeId,
          name: product?.title ?? '商品',
          price: input.unitPrice,
          quantity: input.quantity,
          taxRate: tax.taxRate,
          taxName: tax.name,
          taxSymbol: tax.symbol,
          isTaxIncluded,
          itemTotalPrice: calc.itemsTotal,
          deptId: product?.deptId,
        },
      ],
      payments: [
        {
          id: `pay-${Date.now()}`,
          paymentMethodId: '00000000-0000-4000-8000-000000000020',
          name: input.channel === 'イベント会場' ? '現金(非連動)' : input.channel,
          methodType: input.channel === 'イベント会場' ? 'cash' : 'other',
          linkType: 'none',
          amount: calc.totalAmount,
          paymentType: 'payment',
          status: 'completed',
        },
      ],
      discounts: [],
      note: 'Web管理画面から手入力登録',
    }
    transactionsState.value = [tx, ...transactionsState.value]
    return newSale
  }

  const cancelTransaction = (transactionId: string) => {
    const target = transactionsState.value.find(t => t.transactionId === transactionId)
    if (!target || target.status === 'cancelled' || target.type !== 'sales') return
    target.status = 'cancelled'
    target.reason = target.reason ?? 'Web管理画面から全返品処理（デモ）'
    const refundPayments = target.payments
      .filter(p => p.paymentType === 'payment' && p.status === 'completed')
      .map(p => ({
        ...p,
        id: `ref-${Date.now()}-${p.id}`,
        amount: -Math.abs(p.amount),
        paymentType: 'refund' as const,
        status: 'completed' as const,
      }))
    target.payments.forEach((p) => {
      if (p.paymentType === 'payment') p.status = 'cancelled'
    })
    target.payments.push(...refundPayments)
  }

  // Events CRUD
  const upsertEvent = (input: Omit<EventItem, 'id'> & { id?: string }) => {
    if (input.id) {
      const idx = eventsState.value.findIndex(e => e.id === input.id)
      if (idx >= 0) eventsState.value[idx] = { ...input, id: input.id }
      return
    }
    eventsState.value = [{ ...input, id: `ev-${Date.now()}` }, ...eventsState.value]
  }
  const deleteEvent = (id: string) => {
    eventsState.value = eventsState.value.filter(e => e.id !== id)
    if (selectedEventId.value === id) selectedEventId.value = 'all'
  }

  // Products / Dept / Tax CRUD
  const upsertProduct = (input: Omit<Product, 'id' | 'updatedAt' | 'version'> & { id?: string }) => {
    const now = new Date().toISOString()
    if (input.id) {
      const idx = productsState.value.findIndex(p => p.id === input.id)
      if (idx >= 0) {
        const current = productsState.value[idx]!
        productsState.value[idx] = { ...input, id: input.id, updatedAt: now, version: current.version + 1 }
      }
      return
    }
    productsState.value = [
      { ...input, id: `p-${Date.now()}`, updatedAt: now, version: 1 },
      ...productsState.value,
    ]
  }
  const deleteProduct = (id: string) => {
    productsState.value = productsState.value.filter(p => p.id !== id)
  }

  const addDept = (name: string) => {
    if (!name.trim()) return
    deptsState.value = [...deptsState.value, { id: `dept-${Date.now()}`, name: name.trim() }]
  }
  const deleteDept = (id: string) => {
    deptsState.value = deptsState.value.filter(d => d.id !== id)
  }

  const addTaxRate = (input: Omit<TaxRate, 'id'>) => {
    taxRatesState.value = [...taxRatesState.value, { ...input, id: `tax-${Date.now()}` }]
  }
  const deleteTaxRate = (id: string) => {
    const target = taxRatesState.value.find(t => t.id === id)
    if (!target || target.isDefault) return
    taxRatesState.value = taxRatesState.value.filter(t => t.id !== id)
  }

  // MenuKeys / MenuKeyItems CRUD + D&D reorder
  const addMenuKey = (input: { menuName: string; menuColor: number }) => {
    const weight = (menuKeysState.value.length + 1) * 10
    menuKeysState.value = [
      ...menuKeysState.value,
      { id: `mk-${Date.now()}`, status: 'active', weight, menuName: input.menuName, menuColor: input.menuColor },
    ]
  }
  const deleteMenuKey = (id: string) => {
    menuKeysState.value = menuKeysState.value.filter(m => m.id !== id)
    menuKeyItemsState.value = menuKeyItemsState.value.filter(i => i.menuId !== id)
  }
  const reorderMenuKeys = (fromIndex: number, toIndex: number) => {
    const sorted = menuKeysState.value.slice().sort((a, b) => a.weight - b.weight)
    menuKeysState.value = recalculateWeights(reorderByIndex(sorted, fromIndex, toIndex))
  }
  const addMenuKeyItem = (input: Omit<MenuKeyItem, 'id' | 'weight'>) => {
    const siblings = menuKeyItemsState.value.filter(i => i.menuId === input.menuId)
    const weight = (siblings.length + 1) * 10
    menuKeyItemsState.value = [...menuKeyItemsState.value, { ...input, id: `mki-${Date.now()}`, weight }]
  }
  const deleteMenuKeyItem = (id: string) => {
    menuKeyItemsState.value = menuKeyItemsState.value.filter(i => i.id !== id)
  }
  const reorderMenuKeyItems = (menuId: string, fromIndex: number, toIndex: number) => {
    const others = menuKeyItemsState.value.filter(i => i.menuId !== menuId)
    const current = menuKeyItemsState.value.filter(i => i.menuId === menuId).sort((a, b) => a.weight - b.weight)
    const reordered = recalculateWeights(reorderByIndex(current, fromIndex, toIndex))
    menuKeyItemsState.value = [...others, ...reordered]
  }

  // Payments CRUD
  const addPaymentGroup = (input: Omit<PaymentGroup, 'id'>) => {
    paymentGroupsState.value = [...paymentGroupsState.value, { ...input, id: `pg-${Date.now()}` }]
  }
  const deletePaymentGroup = (id: string) => {
    if (id === '00000000-0000-4000-8000-000000000010') return
    paymentGroupsState.value = paymentGroupsState.value.filter(g => g.id !== id)
    paymentMethodsState.value = paymentMethodsState.value.filter(m => m.groupId !== id)
  }
  const addPaymentMethod = (input: Omit<PaymentMethod, 'id'>) => {
    paymentMethodsState.value = [...paymentMethodsState.value, { ...input, id: `pm-${Date.now()}` }]
  }
  const deletePaymentMethod = (id: string) => {
    paymentMethodsState.value = paymentMethodsState.value.filter(m => m.id !== id)
  }

  // Discounts CRUD
  const addBundleRule = (input: Omit<BundleDiscountRule, 'id'>) => {
    const created: BundleDiscountRule = { ...input, id: `br-${Date.now()}` }
    bundleRulesState.value = [...bundleRulesState.value, created]
    return created
  }
  const deleteBundleRule = (id: string) => {
    bundleRulesState.value = bundleRulesState.value.filter(r => r.id !== id)
    bundleRuleItemsState.value = bundleRuleItemsState.value.filter(i => i.ruleId !== id)
  }
  const addBundleRuleItem = (input: Omit<BundleDiscountRuleItem, 'id'>) => {
    bundleRuleItemsState.value = [...bundleRuleItemsState.value, { ...input, id: `bri-${Date.now()}` }]
  }
  const deleteBundleRuleItem = (id: string) => {
    bundleRuleItemsState.value = bundleRuleItemsState.value.filter(i => i.id !== id)
  }

  // Employees CRUD
  const addEmployee = (input: Omit<PosEmployee, 'id'>) => {
    const newId = `emp-${Date.now()}`
    employeesState.value = [...employeesState.value, { ...input, id: newId }]
    return newId
  }
  const upsertEmployee = (employee: PosEmployee) => {
    const idx = employeesState.value.findIndex(e => e.id === employee.id)
    if (idx >= 0) {
      employeesState.value[idx] = { ...employee }
    } else {
      employeesState.value = [...employeesState.value, { ...employee }]
    }
  }
  const deleteEmployee = (id: string) => {
    employeesState.value = employeesState.value.filter(e => e.id !== id)
  }

  // Terminal Profiles CRUD
  const addTerminalProfile = (input: Omit<PosTerminalProfile, 'id'>) => {
    const created: PosTerminalProfile = {
      ...input,
      id: `term-${Date.now()}`,
      cashChanger: { ...input.cashChanger },
      stripeCredit: { ...input.stripeCredit },
      receiptPrinter: { ...input.receiptPrinter },
      barcodeScanner: { ...input.barcodeScanner },
    }
    terminalProfilesState.value = [...terminalProfilesState.value, created]
    return created
  }
  const deleteTerminalProfile = (id: string) => {
    terminalProfilesState.value = terminalProfilesState.value.filter(t => t.id !== id)
  }

  const resolveConflict = (conflictId: string, resolution: 'server' | 'local') => {
    const target = conflicts.value.find(c => c.id === conflictId)
    if (target) {
      target.resolved = true
      target.resolution = resolution
    }
  }

  return {
    selectedCircleId,
    selectedCircle,
    selectedEventId,
    selectedEvent,
    dateFrom,
    dateTo,
    circles,
    allCircles: circles,
    allEvents: eventsState,
    allProducts: productsState,
    depts: deptsState,
    taxRates: taxRatesState,
    menuKeys: menuKeysState,
    menuKeyItems: menuKeyItemsState,
    paymentGroups: paymentGroupsState,
    paymentMethods: paymentMethodsState,
    cashlessDiscountSetting: cashlessDiscountState,
    bundleDiscountRules: bundleRulesState,
    bundleDiscountRuleItems: bundleRuleItemsState,
    employees: employeesState,
    terminalProfiles: terminalProfilesState,
    commonSettings: commonSettingsState,
    pendingStripeTransactions: mockPendingStripeTransactions,
    scopedEvents,
    scopedProducts,
    scopedSales,
    scopedTransactions,
    scopedInspections,
    summary,
    syncDevices: mockSyncDevices,
    conflicts,
    unresolvedConflictsCount,
    pendingSyncCount,
    mobileMenuOpen,
    saleModalOpen,
    toastMessage,
    getCircleName,
    getProductName,
    getEventName,
    getDeptName,
    getTaxRate,
    getEmployeeName,
    resetFilters,
    addSale,
    cancelTransaction,
    upsertEvent,
    deleteEvent,
    upsertProduct,
    deleteProduct,
    addDept,
    deleteDept,
    addTaxRate,
    deleteTaxRate,
    addMenuKey,
    deleteMenuKey,
    reorderMenuKeys,
    addMenuKeyItem,
    deleteMenuKeyItem,
    reorderMenuKeyItems,
    addPaymentGroup,
    deletePaymentGroup,
    addPaymentMethod,
    deletePaymentMethod,
    addBundleRule,
    deleteBundleRule,
    addBundleRuleItem,
    deleteBundleRuleItem,
    addEmployee,
    upsertEmployee,
    deleteEmployee,
    addTerminalProfile,
    deleteTerminalProfile,
    resolveConflict,
    registeredTerminals: registeredTerminalsState,
    upsertCircle,
    deleteCircle,
    registerMockTerminal,
  }
}
