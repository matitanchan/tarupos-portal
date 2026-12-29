<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { getTodayJstDate } from '~/utils/dateTime'

interface ItemOption {
  id: string
  name: string
  price: number
  isConsignment?: boolean
  consignorId?: string | null
}

interface Consignor {
  id: string
  circleName: string
  representativeName: string | null
}

interface InventoryLocation {
  id: string
  name: string
  partnerName: string
  isDefault: boolean
}

interface InventorySummaryRow {
  itemId: string
  itemName: string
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

interface InventoryPurchase {
  id: string
  itemId: string
  locationId: string
  purchaseDate: string
  supplierName: string
  quantity: number
  totalCost: number
  memo: string | null
  hasInvoice: boolean
  invoiceFileName: string | null
  invoiceSha256: string | null
  hasReceipt: boolean
  receiptFileName: string | null
  receiptSha256: string | null
}

interface InventoryMovement {
  id: string
  itemId: string
  movementType: 'shipment' | 'return_in' | 'disposal' | 'sample' | 'self_consumption'
  fromLocationId: string | null
  toLocationId: string | null
  movementDate: string
  quantity: number
  memo: string | null
}

interface ExternalSale {
  id: string
  locationId: string
  saleDate: string
  channel: string
  totalAmount: number
  memo: string | null
  items: Array<{ id?: string; itemId: string; quantity: number }>
}

const activeTab = ref<'summary' | 'purchases' | 'movements' | 'externalSales' | 'masters'>('summary')
const errorMessage = ref<string | null>(null)
const noticeMessage = ref<string | null>(null)
const loading = ref(false)
const saving = ref(false)

const items = ref<ItemOption[]>([])
const locations = ref<InventoryLocation[]>([])
const consignors = ref<Consignor[]>([])
const summaryRows = ref<InventorySummaryRow[]>([])
const purchases = ref<InventoryPurchase[]>([])
const movements = ref<InventoryMovement[]>([])
const externalSales = ref<ExternalSale[]>([])

const itemNameById = (id: string) => items.value.find(i => i.id === id)?.name ?? '不明な商品'
const locationNameById = (id: string | null) =>
  locations.value.find(l => l.id === id)?.name ?? '—'

const defaultLocationId = computed(
  () => locations.value.find(l => l.isDefault)?.id ?? locations.value[0]?.id ?? '',
)

// --- 入荷登録フォーム（棚卸資産） ---
const editingPurchaseId = ref<string | null>(null)
const purchaseInvoiceFile = ref<File | null>(null)
const purchaseReceiptFile = ref<File | null>(null)
const purchaseForm = reactive({
  itemId: '',
  locationId: '',
  purchaseDate: getTodayJstDate(),
  supplierName: '',
  quantity: 1,
  totalCost: 0,
  memo: '',
})

// 電帳法検索フィルタ（入荷）
const purchaseFilter = reactive({
  dateFrom: '',
  dateTo: '',
  amountMin: '',
  amountMax: '',
  supplier: '',
})

const filteredPurchases = computed(() => {
  const kw = purchaseFilter.supplier.trim().toLowerCase()
  const min = purchaseFilter.amountMin !== '' ? Number(purchaseFilter.amountMin) : null
  const max = purchaseFilter.amountMax !== '' ? Number(purchaseFilter.amountMax) : null
  return purchases.value.filter((p) => {
    if (purchaseFilter.dateFrom && p.purchaseDate < purchaseFilter.dateFrom) return false
    if (purchaseFilter.dateTo && p.purchaseDate > purchaseFilter.dateTo) return false
    if (min !== null && !Number.isNaN(min) && p.totalCost < min) return false
    if (max !== null && !Number.isNaN(max) && p.totalCost > max) return false
    if (kw && !p.supplierName.toLowerCase().includes(kw)) return false
    return true
  })
})

const purchaseUnitCostPreview = computed(() => {
  if (!purchaseForm.quantity || purchaseForm.quantity <= 0) return 0
  return Math.round((Number(purchaseForm.totalCost) || 0) / Number(purchaseForm.quantity))
})

// --- 在庫移動・廃棄フォーム ---
const movementForm = reactive({
  itemId: '',
  movementType: 'shipment' as 'shipment' | 'return_in' | 'disposal' | 'sample' | 'self_consumption',
  fromLocationId: '',
  toLocationId: '',
  movementDate: getTodayJstDate(),
  quantity: 1,
  memo: '',
})

const movementTypeLabel = (type: string) => {
  switch (type) {
    case 'shipment':
      return '出荷（拠点へ移動）'
    case 'return_in':
      return '返本・入荷（拠点から戻し）'
    case 'disposal':
      return '廃棄（経費算入可）'
    case 'sample':
      return '見本誌（事業用・経費算入可）'
    case 'self_consumption':
      return '献本・自己消費（家事消費・通達39-2）'
    default:
      return type
  }
}

// --- POS外売上フォーム ---
const editingExternalSaleId = ref<string | null>(null)
const externalSaleForm = reactive({
  saleDate: getTodayJstDate(),
  channel: '',
  locationId: '',
  totalAmount: 0,
  memo: '',
  items: [{ itemId: '', quantity: 1 }] as Array<{ itemId: string; quantity: number }>,
})

// --- 拠点・委託元フォーム ---
const editingLocationId = ref<string | null>(null)
const locationForm = reactive({ name: '', partnerName: '' })

const editingConsignorId = ref<string | null>(null)
const consignorForm = reactive({ circleName: '', representativeName: '' })

const loadAll = async () => {
  loading.value = true
  errorMessage.value = null
  try {
    const [itemsRes, summaryRes, purchasesRes, movementsRes, extSalesRes, consignorsRes] =
      await Promise.all([
        $fetch<{ items: ItemOption[] }>('/api/items'),
        $fetch<{ locations: InventoryLocation[]; rows: InventorySummaryRow[] }>('/api/inventory/summary'),
        $fetch<{ purchases: InventoryPurchase[] }>('/api/inventory/purchases'),
        $fetch<{ movements: InventoryMovement[] }>('/api/inventory/movements'),
        $fetch<{ externalSales: ExternalSale[] }>('/api/external-sales'),
        $fetch<{ consignors: Consignor[] }>('/api/consignors'),
      ])
    items.value = itemsRes.items
    locations.value = summaryRes.locations
    summaryRows.value = summaryRes.rows
    purchases.value = purchasesRes.purchases
    movements.value = movementsRes.movements
    externalSales.value = extSalesRes.externalSales
    consignors.value = consignorsRes.consignors

    if (!purchaseForm.itemId && items.value[0]) purchaseForm.itemId = items.value[0].id
    if (!purchaseForm.locationId && defaultLocationId.value) purchaseForm.locationId = defaultLocationId.value
    if (!movementForm.itemId && items.value[0]) movementForm.itemId = items.value[0].id
    if (!movementForm.fromLocationId && defaultLocationId.value) movementForm.fromLocationId = defaultLocationId.value
    if (!externalSaleForm.locationId && defaultLocationId.value) externalSaleForm.locationId = defaultLocationId.value
    if (externalSaleForm.items.length === 1 && !externalSaleForm.items[0]!.itemId && items.value[0]) {
      externalSaleForm.items[0]!.itemId = items.value[0].id
    }
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '在庫データの読み込みに失敗しました。'
  } finally {
    loading.value = false
  }
}

const resetPurchaseForm = () => {
  editingPurchaseId.value = null
  purchaseForm.itemId = items.value[0]?.id ?? ''
  purchaseForm.locationId = defaultLocationId.value
  purchaseForm.purchaseDate = getTodayJstDate()
  purchaseForm.supplierName = ''
  purchaseForm.quantity = 1
  purchaseForm.totalCost = 0
  purchaseForm.memo = ''
  purchaseInvoiceFile.value = null
  purchaseReceiptFile.value = null
}

const startEditPurchase = (p: InventoryPurchase) => {
  editingPurchaseId.value = p.id
  purchaseForm.itemId = p.itemId
  purchaseForm.locationId = p.locationId
  purchaseForm.purchaseDate = p.purchaseDate
  purchaseForm.supplierName = p.supplierName
  purchaseForm.quantity = p.quantity
  purchaseForm.totalCost = p.totalCost
  purchaseForm.memo = p.memo ?? ''
  purchaseInvoiceFile.value = null
  purchaseReceiptFile.value = null
}

const uploadPurchaseDoc = async (purchaseId: string, docType: 'invoice' | 'receipt', file: File) => {
  const fd = new FormData()
  fd.append('file', file)
  await $fetch(`/api/inventory/purchases/${purchaseId}/document/${docType}`, {
    method: 'POST',
    body: fd,
  })
}

const handleSavePurchase = async () => {
  saving.value = true
  errorMessage.value = null
  noticeMessage.value = null
  try {
    const body = {
      itemId: purchaseForm.itemId,
      locationId: purchaseForm.locationId || defaultLocationId.value,
      purchaseDate: purchaseForm.purchaseDate,
      supplierName: purchaseForm.supplierName.trim(),
      quantity: Number(purchaseForm.quantity),
      totalCost: Number(purchaseForm.totalCost),
      memo: purchaseForm.memo.trim() || null,
    }
    let targetId = editingPurchaseId.value
    if (targetId) {
      await $fetch(`/api/inventory/purchases/${targetId}`, { method: 'PATCH', body })
    } else {
      const res = await $fetch<{ purchase: InventoryPurchase }>('/api/inventory/purchases', {
        method: 'POST',
        body,
      })
      targetId = res.purchase.id
    }
    if (targetId && purchaseInvoiceFile.value) {
      await uploadPurchaseDoc(targetId, 'invoice', purchaseInvoiceFile.value)
    }
    if (targetId && purchaseReceiptFile.value) {
      await uploadPurchaseDoc(targetId, 'receipt', purchaseReceiptFile.value)
    }
    resetPurchaseForm()
    await loadAll()
    noticeMessage.value = '入荷記録を保存しました。'
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '入荷記録の保存に失敗しました。'
  } finally {
    saving.value = false
  }
}

const handleDeletePurchase = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/inventory/purchases/${id}`, { method: 'DELETE' })
    if (editingPurchaseId.value === id) resetPurchaseForm()
    await loadAll()
    noticeMessage.value = '入荷記録を削除しました。'
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '入荷記録の削除に失敗しました。'
  }
}

const handleSaveMovement = async () => {
  saving.value = true
  errorMessage.value = null
  noticeMessage.value = null
  try {
    await $fetch('/api/inventory/movements', {
      method: 'POST',
      body: {
        itemId: movementForm.itemId,
        movementType: movementForm.movementType,
        fromLocationId: movementForm.fromLocationId || null,
        toLocationId:
          movementForm.movementType === 'shipment' || movementForm.movementType === 'return_in'
            ? (movementForm.toLocationId || null)
            : null,
        movementDate: movementForm.movementDate,
        quantity: Number(movementForm.quantity),
        memo: movementForm.memo.trim() || null,
      },
    })
    movementForm.quantity = 1
    movementForm.memo = ''
    await loadAll()
    noticeMessage.value = '在庫移動・廃棄を記録しました。'
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '在庫移動の登録に失敗しました。'
  } finally {
    saving.value = false
  }
}

const handleDeleteMovement = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/inventory/movements/${id}`, { method: 'DELETE' })
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '在庫移動の削除に失敗しました。'
  }
}

const addExternalSaleItemRow = () => {
  externalSaleForm.items.push({ itemId: items.value[0]?.id ?? '', quantity: 1 })
}

const removeExternalSaleItemRow = (index: number) => {
  if (externalSaleForm.items.length <= 1) return
  externalSaleForm.items.splice(index, 1)
}

const resetExternalSaleForm = () => {
  editingExternalSaleId.value = null
  externalSaleForm.saleDate = getTodayJstDate()
  externalSaleForm.channel = ''
  externalSaleForm.locationId = defaultLocationId.value
  externalSaleForm.totalAmount = 0
  externalSaleForm.memo = ''
  externalSaleForm.items = [{ itemId: items.value[0]?.id ?? '', quantity: 1 }]
}

const startEditExternalSale = (es: ExternalSale) => {
  editingExternalSaleId.value = es.id
  externalSaleForm.saleDate = es.saleDate
  externalSaleForm.channel = es.channel
  externalSaleForm.locationId = es.locationId
  externalSaleForm.totalAmount = es.totalAmount
  externalSaleForm.memo = es.memo ?? ''
  externalSaleForm.items = es.items.map(i => ({ itemId: i.itemId, quantity: i.quantity }))
}

const handleSaveExternalSale = async () => {
  saving.value = true
  errorMessage.value = null
  noticeMessage.value = null
  try {
    const body = {
      saleDate: externalSaleForm.saleDate,
      channel: externalSaleForm.channel.trim(),
      locationId: externalSaleForm.locationId || defaultLocationId.value,
      totalAmount: Number(externalSaleForm.totalAmount),
      memo: externalSaleForm.memo.trim() || null,
      items: externalSaleForm.items.map(i => ({
        itemId: i.itemId,
        quantity: Number(i.quantity),
      })),
    }
    if (editingExternalSaleId.value) {
      await $fetch(`/api/external-sales/${editingExternalSaleId.value}`, { method: 'PATCH', body })
    } else {
      await $fetch('/api/external-sales', { method: 'POST', body })
    }
    resetExternalSaleForm()
    await loadAll()
    noticeMessage.value = 'POS外売上を保存しました。'
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'POS外売上の保存に失敗しました。'
  } finally {
    saving.value = false
  }
}

const handleDeleteExternalSale = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/external-sales/${id}`, { method: 'DELETE' })
    if (editingExternalSaleId.value === id) resetExternalSaleForm()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'POS外売上の削除に失敗しました。'
  }
}

const handleSaveLocation = async () => {
  errorMessage.value = null
  try {
    const body = { name: locationForm.name.trim(), partnerName: locationForm.partnerName.trim() }
    if (editingLocationId.value) {
      await $fetch(`/api/inventory/locations/${editingLocationId.value}`, { method: 'PATCH', body })
    } else {
      await $fetch('/api/inventory/locations', { method: 'POST', body })
    }
    editingLocationId.value = null
    locationForm.name = ''
    locationForm.partnerName = ''
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '拠点の保存に失敗しました。'
  }
}

const handleDeleteLocation = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/inventory/locations/${id}`, { method: 'DELETE' })
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '拠点の削除に失敗しました。'
  }
}

const handleSaveConsignor = async () => {
  errorMessage.value = null
  try {
    const body = {
      circleName: consignorForm.circleName.trim(),
      representativeName: consignorForm.representativeName.trim() || null,
    }
    if (editingConsignorId.value) {
      await $fetch(`/api/consignors/${editingConsignorId.value}`, { method: 'PATCH', body })
    } else {
      await $fetch('/api/consignors', { method: 'POST', body })
    }
    editingConsignorId.value = null
    consignorForm.circleName = ''
    consignorForm.representativeName = ''
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '委託元の保存に失敗しました。'
  }
}

const handleDeleteConsignor = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/consignors/${id}`, { method: 'DELETE' })
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '委託元の削除に失敗しました。'
  }
}

onMounted(loadAll)
</script>

<template>
  <div class="space-y-6">
    <div>
      <div class="flex items-center gap-2">
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">在庫・入荷管理</h1>
        <span class="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
          アカウント共通（棚卸資産）
        </span>
      </div>
      <p class="mt-1 text-sm text-slate-500">
        入荷登録（棚卸資産）・拠点別在庫・出荷/返本/廃棄・POS外売上・委託元を管理します。
      </p>
    </div>

    <div v-if="errorMessage" class="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
      {{ errorMessage }}
    </div>
    <div v-if="noticeMessage" class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
      {{ noticeMessage }}
    </div>

    <!-- タブ切替 -->
    <div class="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 w-fit">
      <button
        v-for="tab in [
          { key: 'summary', label: '拠点別在庫サマリー' },
          { key: 'purchases', label: '入荷登録（仕入）' },
          { key: 'movements', label: '出荷・返本・廃棄' },
          { key: 'externalSales', label: 'POS外売上' },
          { key: 'masters', label: '拠点・委託元管理' },
        ]"
        :key="tab.key"
        type="button"
        class="rounded-md px-3.5 py-1.5 text-xs font-medium transition"
        :class="activeTab === tab.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
        @click="activeTab = tab.key as any"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- 1. 拠点別在庫サマリー -->
    <section v-if="activeTab === 'summary'" class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm overflow-x-auto">
      <div class="mb-3 flex items-center justify-between">
        <h2 class="text-base font-bold text-slate-900">商品別・拠点別 在庫一覧</h2>
        <button type="button" class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50" @click="loadAll">
          更新
        </button>
      </div>
      <table class="w-full text-left text-xs border-collapse">
        <thead>
          <tr class="border-b bg-slate-50 text-slate-600">
            <th class="px-3 py-2 font-semibold">商品名</th>
            <th class="px-3 py-2 font-semibold text-right">合計在庫</th>
            <th v-for="loc in locations" :key="loc.id" class="px-3 py-2 font-semibold text-right">
              {{ loc.name }}
            </th>
            <th class="px-3 py-2 font-semibold text-right">累計入荷</th>
            <th class="px-3 py-2 font-semibold text-right">POS販売</th>
            <th class="px-3 py-2 font-semibold text-right">POS外売上</th>
            <th class="px-3 py-2 font-semibold text-right">見本誌</th>
            <th class="px-3 py-2 font-semibold text-right">自己消費</th>
            <th class="px-3 py-2 font-semibold text-right">廃棄</th>
            <th class="px-3 py-2 font-semibold text-right">累計仕入額</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          <tr v-for="row in summaryRows" :key="row.itemId" class="hover:bg-slate-50/70">
            <td class="px-3 py-2.5 font-medium text-slate-900">
              <div class="flex flex-wrap items-center gap-1.5">
                <span>{{ row.itemName }}</span>
                <span
                  v-if="row.isConsignment"
                  class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                >
                  委託{{ row.consignorName ? `（${row.consignorName}）` : '' }}
                </span>
              </div>
            </td>
            <td
              class="px-3 py-2.5 text-right font-bold tabular-nums"
              :class="row.totalStock < 0 ? 'text-amber-700' : 'text-slate-900'"
            >
              {{ row.totalStock.toLocaleString() }}
            </td>
            <td
              v-for="loc in locations"
              :key="loc.id"
              class="px-3 py-2.5 text-right tabular-nums text-slate-700"
            >
              {{ (row.byLocation[loc.id] ?? 0).toLocaleString() }}
            </td>
            <td class="px-3 py-2.5 text-right tabular-nums text-slate-600">{{ row.totalPurchasedQuantity.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums text-slate-600">{{ row.posSoldQuantity.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums text-slate-600">{{ row.externalSoldQuantity.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums text-blue-700">{{ row.sampledQuantity.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums text-amber-700">{{ (row.selfConsumedQuantity ?? 0).toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums text-red-600">{{ row.disposedQuantity.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums font-medium text-slate-800">
              ¥{{ row.totalPurchaseCost.toLocaleString() }}
            </td>
          </tr>
          <tr v-if="summaryRows.length === 0">
            <td :colspan="9 + locations.length" class="px-3 py-8 text-center text-slate-400">
              商品が登録されていません。
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- 2. 入荷登録（棚卸資産） -->
    <div v-else-if="activeTab === 'purchases'" class="space-y-6">
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <h2 class="text-base font-bold text-slate-900">
          {{ editingPurchaseId ? '入荷記録を編集' : '入荷を新規登録（棚卸資産）' }}
        </h2>
        <form class="space-y-4" @submit.prevent="handleSavePurchase">
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">商品（必須）</label>
              <select v-model="purchaseForm.itemId" required class="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm">
                <option v-for="it in items" :key="it.id" :value="it.id">{{ it.name }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">入荷先拠点（必須）</label>
              <select v-model="purchaseForm.locationId" required class="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm">
                <option v-for="loc in locations" :key="loc.id" :value="loc.id">{{ loc.name }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">入荷日（必須）</label>
              <input v-model="purchaseForm.purchaseDate" type="date" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">仕入先（必須）</label>
              <input v-model="purchaseForm.supplierName" type="text" placeholder="例：日光企画" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">入荷個数（必須）</label>
              <input v-model.number="purchaseForm.quantity" type="number" min="1" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums">
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">
                購入代金（円・必須）
                <span class="ml-1 text-[11px] font-normal text-slate-400">
                  単価目安: ¥{{ purchaseUnitCostPreview.toLocaleString() }}/個
                </span>
              </label>
              <input v-model.number="purchaseForm.totalCost" type="number" min="0" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums">
            </div>
          </div>

          <div>
            <label class="mb-1 block text-xs font-medium text-slate-700">メモ（任意）</label>
            <input v-model="purchaseForm.memo" type="text" placeholder="例：初版 100部" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
          </div>

          <div class="grid gap-3 sm:grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div>
              <label class="mb-1 block font-medium text-slate-700">請求書（任意・画像 / PDF・10MB以下）</label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                class="block w-full text-xs"
                @change="purchaseInvoiceFile = ($event.target as HTMLInputElement).files?.[0] ?? null"
              >
            </div>
            <div>
              <label class="mb-1 block font-medium text-slate-700">領収書（任意・画像 / PDF・10MB以下）</label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                class="block w-full text-xs"
                @change="purchaseReceiptFile = ($event.target as HTMLInputElement).files?.[0] ?? null"
              >
            </div>
          </div>

          <div class="flex gap-2">
            <button type="submit" :disabled="saving" class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60">
              {{ editingPurchaseId ? '入荷記録を更新' : '入荷を登録' }}
            </button>
            <button v-if="editingPurchaseId" type="button" class="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium" @click="resetPurchaseForm">
              キャンセル
            </button>
          </div>
        </form>
      </section>

      <!-- 電帳法検索フィルタ + 入荷履歴 -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div class="grid gap-2 sm:grid-cols-5 text-xs">
          <input v-model="purchaseFilter.dateFrom" type="date" class="h-8 rounded border border-slate-200 px-2" title="開始日">
          <input v-model="purchaseFilter.dateTo" type="date" class="h-8 rounded border border-slate-200 px-2" title="終了日">
          <input v-model="purchaseFilter.amountMin" type="number" min="0" placeholder="金額 下限" class="h-8 rounded border border-slate-200 px-2">
          <input v-model="purchaseFilter.amountMax" type="number" min="0" placeholder="金額 上限" class="h-8 rounded border border-slate-200 px-2">
          <input v-model="purchaseFilter.supplier" type="text" placeholder="仕入先で検索" class="h-8 rounded border border-slate-200 px-2">
        </div>

        <div class="divide-y">
          <div v-for="p in filteredPurchases" :key="p.id" class="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
            <div class="space-y-0.5">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-semibold text-slate-900">{{ p.purchaseDate }}</span>
                <span class="font-bold text-slate-900">{{ itemNameById(p.itemId) }}</span>
                <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{{ locationNameById(p.locationId) }}</span>
                <span class="font-semibold text-blue-700">{{ p.quantity.toLocaleString() }} 個 / ¥{{ p.totalCost.toLocaleString() }}</span>
              </div>
              <p class="text-slate-600">
                仕入先: {{ p.supplierName }}
                <span v-if="p.memo"> / メモ: {{ p.memo }}</span>
              </p>
              <div class="flex flex-wrap items-center gap-2 pt-0.5">
                <a
                  v-if="p.hasInvoice"
                  :href="`/api/inventory/purchases/${p.id}/document/invoice`"
                  target="_blank"
                  class="text-blue-600 underline"
                >
                  請求書を表示 ({{ p.invoiceFileName || 'PDF/画像' }})
                </a>
                <a
                  v-if="p.hasReceipt"
                  :href="`/api/inventory/purchases/${p.id}/document/receipt`"
                  target="_blank"
                  class="text-blue-600 underline"
                >
                  領収書を表示 ({{ p.receiptFileName || 'PDF/画像' }})
                </a>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" class="rounded border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50" @click="startEditPurchase(p)">
                編集
              </button>
              <button type="button" class="rounded border border-red-200 px-2.5 py-1 text-xs text-red-600 hover:bg-red-50" @click="handleDeletePurchase(p.id)">
                削除
              </button>
            </div>
          </div>
          <p v-if="filteredPurchases.length === 0" class="py-6 text-center text-xs text-slate-400">
            該当する入荷記録はありません。
          </p>
        </div>
      </section>
    </div>

    <!-- 3. 出荷・返本・廃棄・見本誌・献本 -->
    <div v-else-if="activeTab === 'movements'" class="space-y-6">
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <h2 class="text-base font-bold text-slate-900">出荷・返本・廃棄・見本誌・献本（自己消費）の登録</h2>
        <form class="space-y-4" @submit.prevent="handleSaveMovement">
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">種別</label>
              <select v-model="movementForm.movementType" class="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm">
                <option value="shipment">出荷（拠点へ移動）</option>
                <option value="return_in">返本・入荷（拠点から戻し）</option>
                <option value="disposal">廃棄（経費算入可）</option>
                <option value="sample">見本誌（事業用・経費算入可）</option>
                <option value="self_consumption">献本・自己消費（家事消費・通達39-2）</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">商品</label>
              <select v-model="movementForm.itemId" required class="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm">
                <option v-for="it in items" :key="it.id" :value="it.id">{{ it.name }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">日付</label>
              <input v-model="movementForm.movementDate" type="date" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">
                {{
                  movementForm.movementType === 'shipment' || movementForm.movementType === 'return_in'
                    ? '移動元拠点'
                    : '対象拠点'
                }}
              </label>
              <select v-model="movementForm.fromLocationId" required class="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm">
                <option v-for="loc in locations" :key="loc.id" :value="loc.id">{{ loc.name }}</option>
              </select>
            </div>
            <div v-if="movementForm.movementType === 'shipment' || movementForm.movementType === 'return_in'">
              <label class="mb-1 block text-xs font-medium text-slate-700">移動先拠点</label>
              <select v-model="movementForm.toLocationId" required class="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm">
                <option value="" disabled>選択してください</option>
                <option v-for="loc in locations" :key="loc.id" :value="loc.id">{{ loc.name }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">数量</label>
              <input v-model.number="movementForm.quantity" type="number" min="1" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums">
            </div>
          </div>
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-700">メモ・廃棄理由（任意）</label>
            <input v-model="movementForm.memo" type="text" placeholder="例：乱丁・破損のため廃棄" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
          </div>
          <button type="submit" :disabled="saving" class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60">
            登録する
          </button>
        </form>
      </section>

      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 class="mb-3 text-sm font-bold text-slate-900">移動・廃棄履歴</h3>
        <div class="divide-y text-xs">
          <div v-for="mv in movements" :key="mv.id" class="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <div>
              <span class="font-semibold">{{ mv.movementDate }}</span>
              <span class="mx-2 rounded bg-slate-100 px-2 py-0.5 font-medium">{{ movementTypeLabel(mv.movementType) }}</span>
              <span class="font-bold">{{ itemNameById(mv.itemId) }}</span>
              <span class="ml-2 font-semibold">{{ mv.quantity }} 個</span>
              <p class="mt-0.5 text-slate-500">
                {{ locationNameById(mv.fromLocationId) }}
                <span v-if="mv.toLocationId"> → {{ locationNameById(mv.toLocationId) }}</span>
                <span v-if="mv.memo"> / {{ mv.memo }}</span>
              </p>
            </div>
            <button type="button" class="rounded border border-red-200 px-2.5 py-1 text-red-600 hover:bg-red-50" @click="handleDeleteMovement(mv.id)">
              削除
            </button>
          </div>
          <p v-if="movements.length === 0" class="py-6 text-center text-slate-400">履歴はありません。</p>
        </div>
      </section>
    </div>

    <!-- 4. POS外売上 -->
    <div v-else-if="activeTab === 'externalSales'" class="space-y-6">
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <h2 class="text-base font-bold text-slate-900">
          {{ editingExternalSaleId ? 'POS外売上を編集' : 'POS外売上を登録（通販・書店委託消化等）' }}
        </h2>
        <form class="space-y-4" @submit.prevent="handleSaveExternalSale">
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">販売日（必須）</label>
              <input v-model="externalSaleForm.saleDate" type="date" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">販売チャネル（必須・自由入力）</label>
              <input v-model="externalSaleForm.channel" type="text" placeholder="例：BOOTH、メロンブックス" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">出荷元拠点（在庫引き落とし先）</label>
              <select v-model="externalSaleForm.locationId" required class="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm">
                <option v-for="loc in locations" :key="loc.id" :value="loc.id">{{ loc.name }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">合計販売金額（円・必須）</label>
              <input v-model.number="externalSaleForm.totalAmount" type="number" min="0" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums">
            </div>
          </div>

          <div class="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-700">販売商品と数量</span>
              <button type="button" class="text-xs font-medium text-blue-600 hover:underline" @click="addExternalSaleItemRow">
                + 商品行を追加
              </button>
            </div>
            <div v-for="(line, idx) in externalSaleForm.items" :key="idx" class="flex items-center gap-2">
              <select v-model="line.itemId" required class="h-8 flex-1 rounded border border-slate-200 bg-white px-2 text-xs">
                <option v-for="it in items" :key="it.id" :value="it.id">{{ it.name }}</option>
              </select>
              <input v-model.number="line.quantity" type="number" min="1" required class="h-8 w-24 rounded border border-slate-200 bg-white px-2 text-xs tabular-nums">
              <button
                v-if="externalSaleForm.items.length > 1"
                type="button"
                class="rounded border border-red-200 bg-white px-2 py-1 text-xs text-red-600"
                @click="removeExternalSaleItemRow(idx)"
              >
                ×
              </button>
            </div>
          </div>

          <div>
            <label class="mb-1 block text-xs font-medium text-slate-700">メモ（任意）</label>
            <input v-model="externalSaleForm.memo" type="text" placeholder="例：12月度委託精算分" class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
          </div>

          <div class="flex gap-2">
            <button type="submit" :disabled="saving" class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60">
              {{ editingExternalSaleId ? 'POS外売上を更新' : 'POS外売上を登録' }}
            </button>
            <button v-if="editingExternalSaleId" type="button" class="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium" @click="resetExternalSaleForm">
              キャンセル
            </button>
          </div>
        </form>
      </section>

      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 class="mb-3 text-sm font-bold text-slate-900">POS外売上履歴</h3>
        <div class="divide-y text-xs">
          <div v-for="es in externalSales" :key="es.id" class="flex flex-wrap items-center justify-between gap-2 py-3">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-semibold">{{ es.saleDate }}</span>
                <span class="rounded bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">{{ es.channel }}</span>
                <span class="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{{ locationNameById(es.locationId) }}</span>
                <span class="font-bold text-slate-900">¥{{ es.totalAmount.toLocaleString() }}</span>
              </div>
              <p class="mt-0.5 text-slate-600">
                {{ es.items.map(i => `${itemNameById(i.itemId)} × ${i.quantity}`).join(' / ') }}
                <span v-if="es.memo">（{{ es.memo }}）</span>
              </p>
            </div>
            <div class="flex gap-2">
              <button type="button" class="rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-50" @click="startEditExternalSale(es)">
                編集
              </button>
              <button type="button" class="rounded border border-red-200 px-2.5 py-1 text-red-600 hover:bg-red-50" @click="handleDeleteExternalSale(es.id)">
                削除
              </button>
            </div>
          </div>
          <p v-if="externalSales.length === 0" class="py-6 text-center text-slate-400">POS外売上の記録はありません。</p>
        </div>
      </section>
    </div>

    <!-- 5. 拠点・委託元管理 -->
    <div v-else class="grid gap-6 lg:grid-cols-2">
      <!-- 拠点 -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <h2 class="text-base font-bold text-slate-900">在庫拠点管理</h2>
        <form class="space-y-3" @submit.prevent="handleSaveLocation">
          <div class="grid gap-2 sm:grid-cols-2">
            <input v-model="locationForm.name" type="text" placeholder="拠点名（例：メロンブックス委託）" required class="h-9 rounded-lg border border-slate-200 px-3 text-xs">
            <input v-model="locationForm.partnerName" type="text" placeholder="取引先名（例：株式会社メロンブックス）" required class="h-9 rounded-lg border border-slate-200 px-3 text-xs">
          </div>
          <div class="flex gap-2">
            <button type="submit" class="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white">
              {{ editingLocationId ? '拠点を更新' : '拠点を追加' }}
            </button>
            <button v-if="editingLocationId" type="button" class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs" @click="editingLocationId = null; locationForm.name = ''; locationForm.partnerName = ''">
              キャンセル
            </button>
          </div>
        </form>
        <div class="divide-y text-xs">
          <div v-for="loc in locations" :key="loc.id" class="flex items-center justify-between py-2.5">
            <div>
              <span class="font-semibold text-slate-900">{{ loc.name }}</span>
              <span v-if="loc.isDefault" class="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">既定</span>
              <p class="text-slate-500">取引先: {{ loc.partnerName }}</p>
            </div>
            <div class="flex gap-1.5">
              <button
                type="button"
                class="rounded border border-slate-200 px-2 py-1 hover:bg-slate-50"
                @click="editingLocationId = loc.id; locationForm.name = loc.name; locationForm.partnerName = loc.partnerName"
              >
                編集
              </button>
              <button
                v-if="!loc.isDefault"
                type="button"
                class="rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50"
                @click="handleDeleteLocation(loc.id)"
              >
                削除
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 委託元 -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <h2 class="text-base font-bold text-slate-900">委託元（取引先）管理</h2>
        <form class="space-y-3" @submit.prevent="handleSaveConsignor">
          <div class="grid gap-2 sm:grid-cols-2">
            <input v-model="consignorForm.circleName" type="text" placeholder="サークル名（必須）" required class="h-9 rounded-lg border border-slate-200 px-3 text-xs">
            <input v-model="consignorForm.representativeName" type="text" placeholder="代表者氏名（任意）" class="h-9 rounded-lg border border-slate-200 px-3 text-xs">
          </div>
          <div class="flex gap-2">
            <button type="submit" class="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white">
              {{ editingConsignorId ? '委託元を更新' : '委託元を追加' }}
            </button>
            <button v-if="editingConsignorId" type="button" class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs" @click="editingConsignorId = null; consignorForm.circleName = ''; consignorForm.representativeName = ''">
              キャンセル
            </button>
          </div>
        </form>
        <div class="divide-y text-xs">
          <div v-for="c in consignors" :key="c.id" class="flex items-center justify-between py-2.5">
            <div>
              <span class="font-semibold text-slate-900">{{ c.circleName }}</span>
              <p class="text-slate-500">代表者: {{ c.representativeName || '（未設定）' }}</p>
            </div>
            <div class="flex gap-1.5">
              <button
                type="button"
                class="rounded border border-slate-200 px-2 py-1 hover:bg-slate-50"
                @click="editingConsignorId = c.id; consignorForm.circleName = c.circleName; consignorForm.representativeName = c.representativeName ?? ''"
              >
                編集
              </button>
              <button
                type="button"
                class="rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50"
                @click="handleDeleteConsignor(c.id)"
              >
                削除
              </button>
            </div>
          </div>
          <p v-if="consignors.length === 0" class="py-4 text-center text-slate-400">
            登録済みの委託元はありません。
          </p>
        </div>
      </section>
    </div>
  </div>
</template>
