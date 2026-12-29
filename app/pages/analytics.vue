<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatYen } from '~/utils/analytics'
import { getPaymentMethodTypeLabel } from '~/utils/masterFormHelpers'

interface EventItem { id: string; storeId: string; eventName: string }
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
  byItem: Array<{
    itemId: string
    name: string
    deptId: string | null
    deptName: string
    quantity: number
    sales: number
    sharePercent: number
  }>
  byDept: Array<{
    deptId: string
    deptName: string
    quantity: number
    sales: number
    sharePercent: number
  }>
  byPayment: Array<{
    name: string
    methodType: string
    amount: number
    count: number
    sharePercent: number
  }>
}

const { selectedStoreId, refreshLiveStores } = usePortalSession()

const events = ref<EventItem[]>([])
const eventFilter = ref('all')
const dateFrom = ref('')
const dateTo = ref('')
const activeTab = ref<'hourly' | 'item' | 'payment'>('hourly')
const analytics = ref<AnalyticsData | null>(null)
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)

const maxHourlySales = computed(() => {
  if (!analytics.value) return 1
  return Math.max(1, ...analytics.value.hourly.map(h => h.sales))
})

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
    if (!selectedStoreId.value) return
    await loadStoreEvents()
    await loadAnalytics()
  },
  { immediate: true },
)

onMounted(async () => {
  await refreshLiveStores()
})
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-foreground">売上分析</h1>
        <p class="mt-1 text-sm text-muted-foreground">
          時間帯別・商品/部門別・決済方法別の売上集計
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

    <!-- 3タブ切替 -->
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
        <CardHeader><CardTitle class="text-base">商品別売上</CardTitle></CardHeader>
        <CardContent>
          <p v-if="analytics.byItem.length === 0" class="text-sm text-muted-foreground">該当データなし</p>
          <div v-else class="divide-y text-sm">
            <div v-for="row in analytics.byItem" :key="`${row.itemId}-${row.name}`" class="flex items-center justify-between py-2.5">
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
        <CardHeader><CardTitle class="text-base">部門（DEPT）別売上</CardTitle></CardHeader>
        <CardContent>
          <p v-if="analytics.byDept.length === 0" class="text-sm text-muted-foreground">該当データなし</p>
          <div v-else class="divide-y text-sm">
            <div v-for="row in analytics.byDept" :key="row.deptId" class="flex items-center justify-between py-2.5">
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
  </div>
</template>
