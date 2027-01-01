<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatYen } from '~/utils/analytics'
import { formatJstDateTime } from '~/utils/dateTime'
import { getPaymentMethodTypeLabel, resolveTransactionEmployeeName } from '~/utils/masterFormHelpers'

interface EventItem { id: string; storeId: string; eventName: string }
interface EmployeeItem { id: string; name: string }
interface AnalyticsItemRow {
  itemId: string
  name: string
  deptId: string | null
  deptName: string
  quantity: number
  sales: number
  sharePercent: number
}
interface AnalyticsDeptRow {
  deptId: string
  deptName: string
  quantity: number
  sales: number
  sharePercent: number
}
interface ManualDiscountRow {
  transactionId: string
  itemRowId: string
  itemName: string
  discountType: string | null
  discountValue: number | null
  discountAmount: number
  createdAt: string
}
interface GroupedDiscountRow {
  name: string
  count: number
  totalAmount: number
}
interface AnalyticsData {
  summary: {
    totalSales: number
    transactionCount: number
    averageSpend: number
    totalItemsSold: number
    totalTax: number
    cancelledCount: number
  }
  hourly: Array<{ hour: number; sales: number; transactionCount: number; itemCount: number }>
  byItem: AnalyticsItemRow[]
  byDept: AnalyticsDeptRow[]
  byItemDiscounted: AnalyticsItemRow[]
  byDeptDiscounted: AnalyticsDeptRow[]
  byPayment: Array<{
    name: string
    methodType: string
    amount: number
    count: number
    sharePercent: number
  }>
  discounts: {
    manual: ManualDiscountRow[]
    bundle: GroupedDiscountRow[]
    cashless: GroupedDiscountRow[]
  }
}
interface TxItem {
  id: string
  itemId: string
  name: string
  price: number
  quantity: number
  discountType?: string | null
  discountAmount?: number | null
  itemTotalPrice: number
}
interface TxDiscount {
  id: string
  discountType: string
  name: string
  amount: number
  createdAt: string
}
interface TxPayment {
  id: string
  name: string
  methodType: string
  amount: number
  paymentType: string
  status: string
}
interface TransactionRow {
  transactionId: string
  type: string
  status: string
  createdAt: string
  registerId: string
  employeeId: string
  eventId: string | null
  totalAmount: number
  subtotalAmount: number
  taxAmount: number
  items: TxItem[]
  payments: TxPayment[]
  discounts?: TxDiscount[]
}

const { selectedStoreId, refreshLiveStores } = usePortalSession()

const events = ref<EventItem[]>([])
const employees = ref<EmployeeItem[]>([])
const eventFilter = ref('all')
const dateFrom = ref('')
const dateTo = ref('')
const activeTab = ref<'hourly' | 'item' | 'payment' | 'discount'>('hourly')
const itemSalesMode = ref<'before' | 'after'>('before')
const deptSalesMode = ref<'before' | 'after'>('before')
const analytics = ref<AnalyticsData | null>(null)
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)

const showTxModal = ref(false)
const isTxLoading = ref(false)
const txModalError = ref<string | null>(null)
const selectedTx = ref<TransactionRow | null>(null)
const txCache = ref<Map<string, TransactionRow>>(new Map())

const maxHourlySales = computed(() => {
  if (!analytics.value) return 1
  return Math.max(1, ...analytics.value.hourly.map(h => h.sales))
})

const displayedItems = computed(() => {
  if (!analytics.value) return []
  return itemSalesMode.value === 'after'
    ? analytics.value.byItemDiscounted
    : analytics.value.byItem
})

const displayedDepts = computed(() => {
  if (!analytics.value) return []
  return deptSalesMode.value === 'after'
    ? analytics.value.byDeptDiscounted
    : analytics.value.byDept
})

const manualDiscountTypeLabel = (row: ManualDiscountRow): string | null => {
  if (!row.discountType || row.discountValue == null || row.discountValue === 0) return null
  const type = row.discountType.toLowerCase()
  if (type === 'percentage' || type === 'percent' || type === 'rate') {
    return `-${Math.abs(row.discountValue)}%`
  }
  return `-${formatYen(Math.abs(row.discountValue))}`
}

const itemDiscountLabel = (item: TxItem): string | null => {
  const amt = item.discountAmount
  if (amt == null || amt === 0) return null
  const type = (item.discountType || '').toLowerCase()
  if (type === 'percentage' || type === 'percent' || type === 'rate') {
    return `割引 -${Math.abs(amt)}%`
  }
  return `値引 -${formatYen(Math.abs(amt))}`
}

const txDiscountTypeLabel = (type: string): string => {
  switch (type) {
    case 'bundle':
      return '設定割引'
    case 'cashless':
      return 'キャッシュレス'
    default:
      return '割引'
  }
}

const paymentNoteLabel = (p: TxPayment): string | null => {
  if (p.paymentType === 'change') return 'お釣り'
  if (p.paymentType === 'refund') return '返金'
  if (p.status === 'cancelled') return '取消済み'
  return null
}

const eventNameById = (id: string | null) =>
  id ? (events.value.find(e => e.id === id)?.eventName ?? '—') : '—'

const employeeNameById = (id: string) =>
  resolveTransactionEmployeeName(id, employees.value)

const openTransactionModal = async (transactionId: string) => {
  if (!selectedStoreId.value) return
  showTxModal.value = true
  txModalError.value = null
  const cached = txCache.value.get(transactionId)
  if (cached) {
    selectedTx.value = cached
    return
  }

  selectedTx.value = null
  isTxLoading.value = true
  try {
    const res = await $fetch<{ transactions: TransactionRow[] }>(
      `/api/stores/${selectedStoreId.value}/transactions`,
      { query: { q: transactionId, status: 'completed' } },
    )
    const activeTransactions = res.transactions.filter(t => t.status !== 'cancelled')
    const nextCache = new Map(txCache.value)
    for (const tx of activeTransactions) {
      nextCache.set(tx.transactionId, tx)
    }
    txCache.value = nextCache
    const found = activeTransactions.find(t => t.transactionId === transactionId) ?? null
    if (!found) {
      txModalError.value = '対象の取引データが見つかりませんでした。'
    }
    selectedTx.value = found
  } catch (err: any) {
    txModalError.value = err?.data?.error?.message || '取引データの取得に失敗しました。'
  } finally {
    isTxLoading.value = false
  }
}

const loadStoreEvents = async () => {
  if (!selectedStoreId.value || selectedStoreId.value === 'all') {
    events.value = []
    return
  }
  try {
    const res = await $fetch<{ events: EventItem[] }>(`/api/stores/${selectedStoreId.value}/events`)
    events.value = res.events
  } catch {
    events.value = []
  }
}

const loadAnalytics = async () => {
  if (!selectedStoreId.value) return
  isLoading.value = true
  errorMessage.value = null
  try {
    const query: Record<string, string> = {}
    if (eventFilter.value !== 'all') query.eventId = eventFilter.value
    if (dateFrom.value) query.dateFrom = dateFrom.value
    if (dateTo.value) query.dateTo = dateTo.value
    analytics.value = await $fetch<AnalyticsData>(
      `/api/stores/${selectedStoreId.value}/analytics`,
      { query },
    )
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '売上分析データの取得に失敗しました。'
  } finally {
    isLoading.value = false
  }
}

const resetFilters = () => {
  eventFilter.value = 'all'
  dateFrom.value = ''
  dateTo.value = ''
  loadAnalytics()
}

watch(
  selectedStoreId,
  async () => {
    eventFilter.value = 'all'
    txCache.value = new Map()
    showTxModal.value = false
    selectedTx.value = null
    if (!selectedStoreId.value) return
    await loadStoreEvents()
    await loadAnalytics()
  },
  { immediate: true },
)

onMounted(async () => {
  await refreshLiveStores()
  try {
    const empRes = await $fetch<{ employees: EmployeeItem[] }>('/api/employees')
    employees.value = empRes.employees
  } catch {
    employees.value = []
  }
})
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-foreground">売上分析</h1>
        <p class="mt-1 text-sm text-muted-foreground">
          時間帯別・商品/部門別・決済方法別・値引き情報の売上集計
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="isLoading" @click="loadAnalytics">
        更新
      </Button>
    </div>

    <Alert v-if="errorMessage" variant="destructive">
      <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
    </Alert>

    <!-- 期間・イベントフィルタ -->
    <Card>
      <CardContent class="pt-5">
        <div class="flex flex-wrap items-end gap-3">
          <div class="space-y-1">
            <Label class="text-xs">イベント</Label>
            <select v-model="eventFilter" class="flex h-9 rounded-md border border-input bg-background px-3 text-xs" @change="loadAnalytics">
              <option value="all">すべてのイベント</option>
              <option v-for="ev in events" :key="ev.id" :value="ev.id">{{ ev.eventName }}</option>
            </select>
          </div>
          <div class="space-y-1">
            <Label class="text-xs">開始日</Label>
            <Input v-model="dateFrom" type="date" class="h-9 text-xs" @change="loadAnalytics" />
          </div>
          <div class="space-y-1">
            <Label class="text-xs">終了日</Label>
            <Input v-model="dateTo" type="date" class="h-9 text-xs" @change="loadAnalytics" />
          </div>
          <Button variant="outline" size="sm" @click="resetFilters">リセット</Button>
        </div>
      </CardContent>
    </Card>

    <!-- KPI サマリー -->
    <div v-if="analytics" class="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
      <KpiCard label="総売上（税込）" :value="formatYen(analytics.summary.totalSales)" />
      <KpiCard label="取引件数" :value="`${analytics.summary.transactionCount} 件`" />
      <KpiCard label="客単価" :value="formatYen(analytics.summary.averageSpend)" />
      <KpiCard label="総販売点数" :value="`${analytics.summary.totalItemsSold} 点`" />
      <KpiCard label="消費税合計" :value="formatYen(analytics.summary.totalTax)" />
      <KpiCard
        label="取消済み件数"
        :value="`${analytics.summary.cancelledCount} 件`"
        :tone="analytics.summary.cancelledCount > 0 ? 'warning' : 'default'"
      />
    </div>

    <!-- 4タブ切替 -->
    <div class="flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1 w-fit">
      <Button
        :variant="activeTab === 'hourly' ? 'default' : 'ghost'"
        size="sm"
        @click="activeTab = 'hourly'"
      >
        時間帯別
      </Button>
      <Button
        :variant="activeTab === 'item' ? 'default' : 'ghost'"
        size="sm"
        @click="activeTab = 'item'"
      >
        商品・部門別
      </Button>
      <Button
        :variant="activeTab === 'payment' ? 'default' : 'ghost'"
        size="sm"
        @click="activeTab = 'payment'"
      >
        決済方法別
      </Button>
      <Button
        :variant="activeTab === 'discount' ? 'default' : 'ghost'"
        size="sm"
        @click="activeTab = 'discount'"
      >
        値引き情報
      </Button>
    </div>

    <div v-if="isLoading" class="text-sm text-muted-foreground">集計中...</div>

    <!-- 時間帯別タブ -->
    <Card v-else-if="analytics && activeTab === 'hourly'">
      <CardHeader>
        <CardTitle class="text-base">時間帯別売上</CardTitle>
      </CardHeader>
      <CardContent>
        <div class="space-y-2">
          <div
            v-for="row in analytics.hourly.filter(h => h.sales > 0 || h.transactionCount > 0)"
            :key="row.hour"
            class="grid grid-cols-12 items-center gap-3 text-xs"
          >
            <span class="col-span-2 font-medium">{{ row.hour }}時台</span>
            <div class="col-span-6 h-4 overflow-hidden rounded bg-muted">
              <div
                class="h-full rounded bg-slate-900"
                :style="{ width: `${Math.max(4, Math.round((row.sales / maxHourlySales) * 100))}%` }"
              />
            </div>
            <span class="col-span-4 text-right tabular-nums">
              <strong>{{ formatYen(row.sales) }}</strong>
              <span class="ml-2 text-muted-foreground">{{ row.transactionCount }}件 / {{ row.itemCount }}点</span>
            </span>
          </div>
          <p
            v-if="analytics.hourly.every(h => h.sales === 0 && h.transactionCount === 0)"
            class="py-6 text-center text-sm text-muted-foreground"
          >
            該当期間の売上データはまだありません。
          </p>
        </div>
      </CardContent>
    </Card>

    <!-- 商品・部門別タブ -->
    <div v-else-if="analytics && activeTab === 'item'" class="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader class="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle class="text-base">商品別売上</CardTitle>
          <div class="flex gap-1 rounded-md border bg-muted/40 p-0.5">
            <Button
              :variant="itemSalesMode === 'before' ? 'default' : 'ghost'"
              size="sm"
              class="h-7 px-2.5 text-xs"
              @click="itemSalesMode = 'before'"
            >
              割引前(手動割引込)
            </Button>
            <Button
              :variant="itemSalesMode === 'after' ? 'default' : 'ghost'"
              size="sm"
              class="h-7 px-2.5 text-xs"
              @click="itemSalesMode = 'after'"
            >
              割引反映後
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <p v-if="displayedItems.length === 0" class="text-sm text-muted-foreground">該当データなし</p>
          <div v-else class="divide-y text-sm">
            <div v-for="row in displayedItems" :key="`${row.itemId}-${row.name}`" class="flex items-center justify-between py-2.5">
              <div>
                <p class="font-medium">{{ row.name }}</p>
                <p class="text-xs text-muted-foreground">{{ row.deptName }} / 構成比 {{ row.sharePercent }}%</p>
              </div>
              <div class="text-right tabular-nums">
                <p class="font-semibold">{{ formatYen(row.sales) }}</p>
                <p class="text-xs text-muted-foreground">{{ row.quantity }} 点</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader class="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle class="text-base">部門（DEPT）別売上</CardTitle>
          <div class="flex gap-1 rounded-md border bg-muted/40 p-0.5">
            <Button
              :variant="deptSalesMode === 'before' ? 'default' : 'ghost'"
              size="sm"
              class="h-7 px-2.5 text-xs"
              @click="deptSalesMode = 'before'"
            >
              割引前(手動割引込)
            </Button>
            <Button
              :variant="deptSalesMode === 'after' ? 'default' : 'ghost'"
              size="sm"
              class="h-7 px-2.5 text-xs"
              @click="deptSalesMode = 'after'"
            >
              割引反映後
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <p v-if="displayedDepts.length === 0" class="text-sm text-muted-foreground">該当データなし</p>
          <div v-else class="divide-y text-sm">
            <div v-for="row in displayedDepts" :key="row.deptId" class="flex items-center justify-between py-2.5">
              <div>
                <p class="font-medium">{{ row.deptName }}</p>
                <p class="text-xs text-muted-foreground">構成比 {{ row.sharePercent }}%</p>
              </div>
              <div class="text-right tabular-nums">
                <p class="font-semibold">{{ formatYen(row.sales) }}</p>
                <p class="text-xs text-muted-foreground">{{ row.quantity }} 点</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- 決済方法別タブ -->
    <Card v-else-if="analytics && activeTab === 'payment'">
      <CardHeader><CardTitle class="text-base">決済方法別売上</CardTitle></CardHeader>
      <CardContent>
        <p v-if="analytics.byPayment.length === 0" class="text-sm text-muted-foreground">該当データなし</p>
        <div v-else class="divide-y text-sm">
          <div v-for="row in analytics.byPayment" :key="`${row.methodType}-${row.name}`" class="flex items-center justify-between py-2.5">
            <div>
              <p class="font-medium">{{ row.name }}</p>
              <p class="text-xs text-muted-foreground">{{ getPaymentMethodTypeLabel(row.methodType) }} / 構成比 {{ row.sharePercent }}%</p>
            </div>
            <div class="text-right tabular-nums">
              <p class="font-semibold">{{ formatYen(row.amount) }}</p>
              <p class="text-xs text-muted-foreground">{{ row.count }} 件</p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 値引き情報タブ -->
    <div v-else-if="analytics && activeTab === 'discount'" class="grid gap-6 lg:grid-cols-2">
      <Card class="lg:col-span-2">
        <CardHeader>
          <CardTitle class="text-base">手動値引き（{{ analytics.discounts.manual.length }} 件）</CardTitle>
        </CardHeader>
        <CardContent>
          <p v-if="analytics.discounts.manual.length === 0" class="text-sm text-muted-foreground">
            該当する手動値引きはありません。
          </p>
          <div v-else class="divide-y text-sm">
            <button
              v-for="row in analytics.discounts.manual"
              :key="row.itemRowId"
              type="button"
              class="flex w-full items-center justify-between gap-3 rounded px-2.5 py-2.5 text-left transition hover:bg-muted/50"
              @click="openTransactionModal(row.transactionId)"
            >
              <div>
                <p class="font-medium tabular-nums">{{ formatJstDateTime(row.createdAt) }}</p>
                <p class="text-xs text-muted-foreground">
                  {{ row.itemName }}
                  <span v-if="manualDiscountTypeLabel(row)" class="ml-1.5">
                    ({{ manualDiscountTypeLabel(row) }})
                  </span>
                </p>
              </div>
              <div class="text-right tabular-nums">
                <p class="font-semibold text-amber-700">-{{ formatYen(row.discountAmount) }}</p>
                <p class="text-[11px] text-muted-foreground">取引を確認</p>
              </div>
            </button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="text-base">設定割引（バンドル割引）</CardTitle>
        </CardHeader>
        <CardContent>
          <p v-if="analytics.discounts.bundle.length === 0" class="text-sm text-muted-foreground">
            該当する設定割引はありません。
          </p>
          <div v-else class="divide-y text-sm">
            <div v-for="row in analytics.discounts.bundle" :key="row.name" class="flex items-center justify-between py-2.5">
              <div>
                <p class="font-medium">{{ row.name }}</p>
                <p class="text-xs text-muted-foreground">{{ row.count }} 件</p>
              </div>
              <p class="font-semibold tabular-nums text-amber-700">-{{ formatYen(row.totalAmount) }}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="text-base">キャッシュレス割引</CardTitle>
        </CardHeader>
        <CardContent>
          <p v-if="analytics.discounts.cashless.length === 0" class="text-sm text-muted-foreground">
            該当するキャッシュレス割引はありません。
          </p>
          <div v-else class="divide-y text-sm">
            <div v-for="row in analytics.discounts.cashless" :key="row.name" class="flex items-center justify-between py-2.5">
              <div>
                <p class="font-medium">{{ row.name }}</p>
                <p class="text-xs text-muted-foreground">{{ row.count }} 件</p>
              </div>
              <p class="font-semibold tabular-nums text-amber-700">-{{ formatYen(row.totalAmount) }}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- 取引確認ポップアップ -->
    <div
      v-if="showTxModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      @click.self="showTxModal = false"
    >
      <div class="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div class="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 class="text-lg font-semibold text-slate-900">取引確認</h2>
          <button
            type="button"
            class="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            @click="showTxModal = false"
          >
            ✕
          </button>
        </div>

        <div class="mt-4 space-y-4 text-xs">
          <p v-if="isTxLoading" class="py-6 text-center text-sm text-muted-foreground">読み込み中...</p>
          <Alert v-else-if="txModalError" variant="destructive">
            <AlertDescription class="text-xs">{{ txModalError }}</AlertDescription>
          </Alert>
          <template v-else-if="selectedTx">
            <div class="space-y-1 rounded-md bg-muted/40 p-3">
              <p class="font-mono text-[11px]">ID: {{ selectedTx.transactionId }}</p>
              <p>日時: {{ formatJstDateTime(selectedTx.createdAt) }}</p>
              <p>イベント: {{ eventNameById(selectedTx.eventId) }}</p>
              <p>担当: {{ employeeNameById(selectedTx.employeeId) }} / レジ #{{ selectedTx.registerId }}</p>
              <p>
                合計:
                <strong class="text-sm">{{ formatYen(selectedTx.totalAmount) }}</strong>
              </p>
            </div>

            <div>
              <h3 class="mb-2 font-semibold">商品明細（{{ selectedTx.items.length }} 件）</h3>
              <div class="divide-y">
                <div v-for="item in selectedTx.items" :key="item.id" class="flex justify-between py-1.5">
                  <div>
                    <p class="font-medium">{{ item.name }}</p>
                    <p class="text-[11px] text-muted-foreground">
                      {{ formatYen(item.price) }} × {{ item.quantity }}
                      <span v-if="itemDiscountLabel(item)" class="ml-1.5 font-medium text-amber-700">
                        ({{ itemDiscountLabel(item) }})
                      </span>
                    </p>
                  </div>
                  <span class="font-semibold tabular-nums">{{ formatYen(item.itemTotalPrice) }}</span>
                </div>
              </div>
            </div>

            <div v-if="selectedTx.discounts && selectedTx.discounts.length > 0">
              <h3 class="mb-2 font-semibold">割引・値引明細（{{ selectedTx.discounts.length }} 件）</h3>
              <div class="divide-y">
                <div v-for="disc in selectedTx.discounts" :key="disc.id" class="flex items-center justify-between py-1.5">
                  <div class="flex items-center gap-1.5">
                    <Badge variant="outline" class="text-[10px]">
                      {{ txDiscountTypeLabel(disc.discountType) }}
                    </Badge>
                    <p class="font-medium">{{ disc.name }}</p>
                  </div>
                  <span class="font-semibold tabular-nums text-amber-700">-{{ formatYen(Math.abs(disc.amount)) }}</span>
                </div>
              </div>
            </div>

            <div>
              <h3 class="mb-2 font-semibold">決済内訳（{{ selectedTx.payments.length }} 件）</h3>
              <div class="divide-y">
                <div
                  v-for="p in selectedTx.payments.filter(p => p.status !== 'cancelled')"
                  :key="p.id"
                  class="flex items-center justify-between py-1.5"
                >
                  <div class="flex items-center gap-1.5">
                    <p class="font-medium">{{ p.name }}</p>
                    <Badge v-if="paymentNoteLabel(p)" variant="outline" class="text-[10px]">
                      {{ paymentNoteLabel(p) }}
                    </Badge>
                  </div>
                  <span class="font-semibold tabular-nums">{{ formatYen(p.amount) }}</span>
                </div>
              </div>
            </div>
          </template>
        </div>

        <div class="mt-5 flex justify-end border-t border-slate-100 pt-3">
          <Button variant="outline" size="sm" @click="showTxModal = false">
            閉じる
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>
