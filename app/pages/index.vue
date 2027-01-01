<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { formatYen } from '~/utils/analytics'
import {
  formatJstDateTime,
  resolvePeriodDateRange,
  type PeriodPreset,
} from '~/utils/dateTime'
import { resolveTransactionEmployeeName } from '~/utils/masterFormHelpers'

interface DashboardData {
  today: {
    date: string
    sales: number
    transactionCount: number
    itemsSold: number
  }
  total: {
    sales: number
    transactionCount: number
    cancelledCount: number
  }
  counts: {
    terminals: number
    events: number
  }
  profitSummary?: {
    posSalesTotal: number
    externalSalesTotal: number
    selfConsumptionIncome: number
    totalRevenue: number
    otherExpensesTotal: number
    inventoryExpensesTotal: number
    totalExpenses: number
    estimatedProfit: number
  }
  recentTransactions: Array<{
    transactionId: string
    type: string
    status: string
    createdAt: string
    registerId: string
    employeeId: string
    totalAmount: number
    itemCount: number
  }>
}

interface EmployeeItem { id: string; name: string }
interface TerminalItem {
  id: string
  registerId: number
  terminalName: string | null
  lastSeenAt: string | null
}

const { selectedStoreId, refreshLiveStores } = usePortalSession()

const dashboard = ref<DashboardData | null>(null)
const employees = ref<EmployeeItem[]>([])
const terminals = ref<TerminalItem[]>([])
const periodPreset = ref<PeriodPreset>('all')
const customDateFrom = ref('')
const customDateTo = ref('')
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)

const activePeriodRange = computed(() =>
  resolvePeriodDateRange(periodPreset.value, customDateFrom.value, customDateTo.value),
)

const periodLabel = computed(() => {
  const { dateFrom, dateTo } = activePeriodRange.value
  if (periodPreset.value === 'all') return '全期間'
  if (dateFrom && dateTo) return `${dateFrom} 〜 ${dateTo}`
  if (dateFrom) return `${dateFrom} 以降`
  if (dateTo) return `${dateTo} 以前`
  return '全期間'
})

const selectPeriodPreset = (preset: PeriodPreset) => {
  periodPreset.value = preset
  if (preset !== 'custom') {
    loadDashboard()
  }
}

const employeeNameById = (id: string) =>
  resolveTransactionEmployeeName(id, employees.value)

const typeLabel = (type: string) => {
  switch (type) {
    case 'sales': return '売上'
    case 'deposit': return '入金'
    case 'withdrawal': return '出金'
    case 'check': return '点検'
    case 'settlement': return '精算'
    case 'open': return '開局'
    default: return type
  }
}

const loadDashboard = async () => {
  if (!selectedStoreId.value) return
  isLoading.value = true
  errorMessage.value = null
  try {
    const query: Record<string, string> = {}
    const { dateFrom, dateTo } = activePeriodRange.value
    if (dateFrom) query.dateFrom = dateFrom
    if (dateTo) query.dateTo = dateTo
    dashboard.value = await $fetch<DashboardData>(
      `/api/stores/${selectedStoreId.value}/dashboard`,
      { query },
    )
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'ダッシュボード情報の取得に失敗しました。'
  } finally {
    isLoading.value = false
  }
}

watch(
  selectedStoreId,
  async () => {
    if (!selectedStoreId.value) return
    await loadDashboard()
  },
  { immediate: true },
)

onMounted(async () => {
  await refreshLiveStores()
  const [empRes, termRes] = await Promise.all([
    $fetch<{ employees: EmployeeItem[] }>('/api/employees').catch(() => null),
    $fetch<{ terminals: TerminalItem[] }>('/api/terminals').catch(() => null),
  ])
  if (empRes) employees.value = empRes.employees
  if (termRes) terminals.value = termRes.terminals
})
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-foreground">ダッシュボード</h1>
        <p class="mt-1 text-sm text-muted-foreground">
          選択中サークルの本日の売上・直近の取引・登録済み POS 端末の状況
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="isLoading" @click="loadDashboard">
        更新
      </Button>
    </div>

    <!-- 表示対象期間セレクタ -->
    <Card>
      <CardContent class="pt-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs font-medium text-muted-foreground">表示対象期間:</span>
            <div class="flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
              <Button
                :variant="periodPreset === 'all' ? 'default' : 'ghost'"
                size="sm"
                class="h-7 px-2.5 text-xs"
                @click="selectPeriodPreset('all')"
              >
                全期間
              </Button>
              <Button
                :variant="periodPreset === 'thisYear' ? 'default' : 'ghost'"
                size="sm"
                class="h-7 px-2.5 text-xs"
                @click="selectPeriodPreset('thisYear')"
              >
                今年
              </Button>
              <Button
                :variant="periodPreset === 'lastYear' ? 'default' : 'ghost'"
                size="sm"
                class="h-7 px-2.5 text-xs"
                @click="selectPeriodPreset('lastYear')"
              >
                昨年
              </Button>
              <Button
                :variant="periodPreset === 'custom' ? 'default' : 'ghost'"
                size="sm"
                class="h-7 px-2.5 text-xs"
                @click="selectPeriodPreset('custom')"
              >
                任意の期間
              </Button>
            </div>
            <div v-if="periodPreset === 'custom'" class="flex flex-wrap items-center gap-2">
              <Input v-model="customDateFrom" type="date" class="h-8 w-auto text-xs" @change="loadDashboard" />
              <span class="text-xs text-muted-foreground">〜</span>
              <Input v-model="customDateTo" type="date" class="h-8 w-auto text-xs" @change="loadDashboard" />
              <Button size="sm" variant="outline" class="h-8 text-xs" @click="loadDashboard">
                適用
              </Button>
            </div>
          </div>
          <Badge variant="outline" class="text-[11px]">{{ periodLabel }}</Badge>
        </div>
      </CardContent>
    </Card>

    <Alert v-if="errorMessage" variant="destructive">
      <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
    </Alert>

    <!-- 収支・簡易利益（アカウント全体） -->
    <section
      v-if="dashboard?.profitSummary"
      class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-bold text-slate-900">収支・簡易利益（アカウント全体）</h2>
          <p class="text-[11px] text-slate-500">
            全サークルの POS 売上・POS外売上・家事消費（通達39-2）から、その他経費と在庫由来経費（売上原価・見本誌・廃棄損）を差し引いた簡易利益です。
          </p>
        </div>
        <div class="flex gap-2 text-xs">
          <NuxtLink to="/inventory" class="rounded-md border px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50">
            在庫・入荷管理 →
          </NuxtLink>
          <NuxtLink to="/expenses" class="rounded-md border px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50">
            経費管理 →
          </NuxtLink>
        </div>
      </div>

      <div class="grid gap-4 sm:grid-cols-3">
        <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <p class="text-xs text-slate-500">総収入（売上合計）</p>
          <p class="mt-1 text-xl font-bold tabular-nums text-slate-900">
            {{ formatYen(dashboard.profitSummary.totalRevenue) }}
          </p>
          <p class="mt-1 text-[11px] text-slate-500">
            POS {{ formatYen(dashboard.profitSummary.posSalesTotal) }}
            / POS外 {{ formatYen(dashboard.profitSummary.externalSalesTotal) }}
            <span v-if="dashboard.profitSummary.selfConsumptionIncome > 0">
              / 家事消費 {{ formatYen(dashboard.profitSummary.selfConsumptionIncome) }}
            </span>
          </p>
        </div>

        <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <p class="text-xs text-slate-500">総経費（確定申告ベース）</p>
          <p class="mt-1 text-xl font-bold tabular-nums text-slate-900">
            {{ formatYen(dashboard.profitSummary.totalExpenses) }}
          </p>
          <p class="mt-1 text-[11px] text-slate-500">
            その他経費 {{ formatYen(dashboard.profitSummary.otherExpensesTotal) }}
            / 在庫由来 {{ formatYen(dashboard.profitSummary.inventoryExpensesTotal) }}
          </p>
        </div>

        <div
          class="rounded-xl border p-4"
          :class="
            dashboard.profitSummary.estimatedProfit >= 0
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-red-200 bg-red-50/70'
          "
        >
          <p
            class="text-xs font-semibold"
            :class="
              dashboard.profitSummary.estimatedProfit >= 0 ? 'text-emerald-800' : 'text-red-800'
            "
          >
            簡易利益（売上 − 経費）
          </p>
          <p
            class="mt-1 text-2xl font-bold tabular-nums"
            :class="
              dashboard.profitSummary.estimatedProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
            "
          >
            {{ dashboard.profitSummary.estimatedProfit < 0 ? '-' : '' }}{{ formatYen(Math.abs(dashboard.profitSummary.estimatedProfit)) }}
          </p>
          <p
            class="mt-1 text-[11px]"
            :class="
              dashboard.profitSummary.estimatedProfit >= 0 ? 'text-emerald-700/80' : 'text-red-700/80'
            "
          >
            {{ dashboard.profitSummary.estimatedProfit >= 0 ? '黒字' : '赤字' }}
          </p>
        </div>
      </div>
    </section>

    <!-- 本日の KPI -->
    <div v-if="dashboard" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard
        label="本日の売上（税込）"
        :value="formatYen(dashboard.today.sales)"
        :hint="dashboard.today.date"
      />
      <KpiCard label="本日の取引件数" :value="`${dashboard.today.transactionCount} 件`" />
      <KpiCard label="本日の販売点数" :value="`${dashboard.today.itemsSold} 点`" />
      <KpiCard label="登録済み POS 端末" :value="`${dashboard.counts.terminals} 台`" />
    </div>

    <!-- 期間サマリー ＆ クイックリンク -->
    <div v-if="dashboard" class="grid gap-4 sm:grid-cols-3">
      <KpiCard :label="periodPreset === 'all' ? '累計売上（税込）' : '期間売上（税込）'" :value="formatYen(dashboard.total.sales)" :hint="`${dashboard.total.transactionCount} 件`" />
      <KpiCard label="登録イベント数" :value="`${dashboard.counts.events} 件`" />
      <KpiCard
        :label="periodPreset === 'all' ? '累計取消済み件数' : '期間取消済み件数'"
        :value="`${dashboard.total.cancelledCount} 件`"
        :tone="dashboard.total.cancelledCount > 0 ? 'warning' : 'default'"
      />
    </div>

    <!-- 直近取引 ＆ 登録端末 -->
    <div class="grid gap-6 lg:grid-cols-12">
      <Card class="lg:col-span-7">
        <CardHeader class="flex flex-row items-center justify-between space-y-0">
          <CardTitle class="text-base">直近の取引</CardTitle>
          <NuxtLink to="/sales" class="text-xs font-medium text-primary hover:underline">
            ジャーナル確認へ →
          </NuxtLink>
        </CardHeader>
        <CardContent>
          <p v-if="!dashboard || dashboard.recentTransactions.length === 0" class="text-sm text-muted-foreground">
            まだ取引データがありません。
          </p>
          <div v-else class="divide-y">
            <div
              v-for="tx in dashboard.recentTransactions"
              :key="tx.transactionId"
              class="flex items-center justify-between gap-3 rounded px-2 py-2.5"
              :class="tx.status === 'cancelled' ? 'bg-red-50' : ''"
            >
              <div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <Badge :variant="tx.type === 'sales' ? 'default' : 'secondary'">
                    {{ typeLabel(tx.type) }}
                  </Badge>
                  <Badge v-if="tx.status === 'cancelled'" variant="destructive">取消済み</Badge>
                  <span class="text-xs text-muted-foreground">レジ #{{ tx.registerId }}</span>
                  <span class="text-xs text-muted-foreground">担当: {{ employeeNameById(tx.employeeId) }}</span>
                </div>
                <p class="mt-0.5 text-xs text-muted-foreground">{{ formatJstDateTime(tx.createdAt) }}</p>
              </div>
              <div class="text-right tabular-nums">
                <p class="text-sm font-bold" :class="tx.status === 'cancelled' ? 'text-red-600' : ''">
                  {{ formatYen(tx.totalAmount) }}
                </p>
                <p class="text-[11px] text-muted-foreground">{{ tx.itemCount }} 明細</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card class="lg:col-span-5">
        <CardHeader class="flex flex-row items-center justify-between space-y-0">
          <CardTitle class="text-base">登録済み POS 端末</CardTitle>
          <NuxtLink to="/terminals" class="text-xs font-medium text-primary hover:underline">
            端末管理へ →
          </NuxtLink>
        </CardHeader>
        <CardContent class="space-y-4">
          <p v-if="terminals.length === 0" class="text-sm text-muted-foreground">
            登録済みの POS 端末はありません。
          </p>
          <div v-else class="divide-y">
            <div v-for="t in terminals" :key="t.id" class="flex items-center justify-between py-2 text-xs">
              <div>
                <p class="font-medium text-foreground">
                  レジ #{{ t.registerId }} {{ t.terminalName ? `(${t.terminalName})` : '' }}
                </p>
                <p class="text-muted-foreground">
                  最終通信: {{ t.lastSeenAt ? formatJstDateTime(t.lastSeenAt) : '—' }}
                </p>
              </div>
              <Badge variant="outline">登録済み</Badge>
            </div>
          </div>

          <div class="border-t pt-3">
            <p class="mb-2 text-xs font-semibold text-muted-foreground">クイックアクセス</p>
            <div class="flex flex-wrap gap-2">
              <NuxtLink to="/analytics" class="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted">
                売上分析
              </NuxtLink>
              <NuxtLink to="/inspections" class="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted">
                点検・精算状況
              </NuxtLink>
              <NuxtLink to="/products" class="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted">
                商品管理
              </NuxtLink>
              <NuxtLink to="/stores" class="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted">
                サークル設定
              </NuxtLink>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
