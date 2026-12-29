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
import { resolveTransactionEmployeeName } from '~/utils/masterFormHelpers'

interface EventItem { id: string; eventName: string }
interface EmployeeItem { id: string; name: string }
interface InspectionRecord {
  transactionId: string
  displayType: 'open' | 'check' | 'settlement' | 'deposit' | 'withdrawal'
  status: string
  createdAt: string
  registerId: string
  employeeId: string
  eventId: string | null
  amount: number
  expectedAmount: number | null
  actualAmount: number | null
  discrepancy: number | null
  reason: string | null
  message: string | null
}
interface InspectionSummary {
  totalCount: number
  checkSettlementCount: number
  discrepancyCount: number
  netDiscrepancy: number
  cashMovementCount: number
}

const { selectedStoreId, refreshLiveStores } = usePortalSession()

const events = ref<EventItem[]>([])
const employees = ref<EmployeeItem[]>([])
const records = ref<InspectionRecord[]>([])
const summary = ref<InspectionSummary>({
  totalCount: 0,
  checkSettlementCount: 0,
  discrepancyCount: 0,
  netDiscrepancy: 0,
  cashMovementCount: 0,
})

const typeFilter = ref('all')
const eventFilter = ref('all')
const employeeFilter = ref('all')
const registerFilter = ref('all')
const dateFrom = ref('')
const dateTo = ref('')
const activeId = ref<string | null>(null)
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)

const displayTypeLabel = (t: InspectionRecord['displayType']) => {
  switch (t) {
    case 'open': return '開局'
    case 'check': return '中間点検'
    case 'settlement': return '精算'
    case 'deposit': return '入金'
    case 'withdrawal': return '出金'
  }
}

const reasonLabel = (reason: string | null) => {
  switch (reason) {
    case 'open': return '開局（釣銭準備金）'
    case 'replenish': return 'レジ金補充'
    case 'settlement': return '精算・閉局'
    case 'collect': return 'レジ金回収'
    case 'abnormal': return '異常出金'
    case 'other': return 'その他'
    default: return reason || '—'
  }
}

const employeeNameById = (id: string) =>
  resolveTransactionEmployeeName(id, employees.value)

const eventNameById = (id: string | null) =>
  id ? (events.value.find(e => e.id === id)?.eventName ?? '—') : '—'

const availableRegisterIds = computed(() =>
  Array.from(new Set(records.value.map(r => r.registerId))).sort(),
)

const activeRecord = computed(() =>
  records.value.find(r => r.transactionId === activeId.value) ?? null,
)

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

const loadInspections = async () => {
  if (!selectedStoreId.value) return
  isLoading.value = true
  errorMessage.value = null
  try {
    const query: Record<string, string> = {}
    if (typeFilter.value !== 'all') query.type = typeFilter.value
    if (eventFilter.value !== 'all') query.eventId = eventFilter.value
    if (employeeFilter.value !== 'all') query.employeeId = employeeFilter.value
    if (registerFilter.value !== 'all') query.registerId = registerFilter.value
    if (dateFrom.value) query.dateFrom = dateFrom.value
    if (dateTo.value) query.dateTo = dateTo.value

    const res = await $fetch<{ summary: InspectionSummary; records: InspectionRecord[] }>(
      `/api/stores/${selectedStoreId.value}/inspections`,
      { query },
    )
    summary.value = res.summary
    records.value = res.records
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '点検・精算データの取得に失敗しました。'
  } finally {
    isLoading.value = false
  }
}

const resetFilters = () => {
  typeFilter.value = 'all'
  eventFilter.value = 'all'
  employeeFilter.value = 'all'
  registerFilter.value = 'all'
  dateFrom.value = ''
  dateTo.value = ''
  loadInspections()
}

watch(
  selectedStoreId,
  async () => {
    eventFilter.value = 'all'
    activeId.value = null
    if (!selectedStoreId.value) return
    await loadStoreEvents()
    await loadInspections()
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
        <h1 class="text-2xl font-bold tracking-tight text-foreground">点検・精算状況</h1>
        <p class="mt-1 text-sm text-muted-foreground">
          開局・中間点検・精算およびレジ入出金の履歴と在高過不足を確認できます。
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="isLoading" @click="loadInspections">
        更新
      </Button>
    </div>

    <Alert v-if="errorMessage" variant="destructive">
      <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
    </Alert>

    <!-- フィルタ -->
    <Card>
      <CardContent class="pt-5">
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div class="space-y-1">
            <Label class="text-xs">種別</Label>
            <select v-model="typeFilter" class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" @change="loadInspections">
              <option value="all">すべて</option>
              <option value="open">開局</option>
              <option value="check">中間点検</option>
              <option value="settlement">精算</option>
              <option value="deposit">入金</option>
              <option value="withdrawal">出金</option>
            </select>
          </div>
          <div class="space-y-1">
            <Label class="text-xs">イベント</Label>
            <select v-model="eventFilter" class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" @change="loadInspections">
              <option value="all">すべて</option>
              <option v-for="ev in events" :key="ev.id" :value="ev.id">{{ ev.eventName }}</option>
            </select>
          </div>
          <div class="space-y-1">
            <Label class="text-xs">担当者</Label>
            <select v-model="employeeFilter" class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" @change="loadInspections">
              <option value="all">すべて</option>
              <option value="selfCheckout">セルフレジ</option>
              <option v-for="emp in employees" :key="emp.id" :value="emp.id">{{ emp.name }}</option>
            </select>
          </div>
          <div class="space-y-1">
            <Label class="text-xs">レジ番号</Label>
            <select v-model="registerFilter" class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" @change="loadInspections">
              <option value="all">すべて</option>
              <option v-for="r in availableRegisterIds" :key="r" :value="r">レジ #{{ r }}</option>
            </select>
          </div>
          <div class="space-y-1">
            <Label class="text-xs">開始日</Label>
            <Input v-model="dateFrom" type="date" class="h-9 text-xs" @change="loadInspections" />
          </div>
          <div class="space-y-1">
            <Label class="text-xs">終了日</Label>
            <Input v-model="dateTo" type="date" class="h-9 text-xs" @change="loadInspections" />
          </div>
        </div>
        <div class="mt-3">
          <Button variant="outline" size="sm" @click="resetFilters">リセット</Button>
        </div>
      </CardContent>
    </Card>

    <!-- KPI -->
    <div class="grid gap-4 sm:grid-cols-4">
      <KpiCard label="対象記録件数" :value="`${summary.totalCount} 件`" />
      <KpiCard label="点検・精算回数" :value="`${summary.checkSettlementCount} 回`" />
      <KpiCard
        label="過不足発生件数"
        :value="`${summary.discrepancyCount} 件`"
        :tone="summary.discrepancyCount > 0 ? 'warning' : 'default'"
      />
      <KpiCard
        label="累計過不足額"
        :value="`${summary.netDiscrepancy > 0 ? '+' : ''}${formatYen(summary.netDiscrepancy)}`"
        :tone="summary.netDiscrepancy !== 0 ? 'warning' : 'positive'"
      />
    </div>

    <!-- 一覧＋詳細 -->
    <div class="grid gap-6 lg:grid-cols-12">
      <Card class="lg:col-span-7">
        <CardHeader>
          <CardTitle class="text-base">点検・精算・入出金一覧（{{ records.length }} 件）</CardTitle>
        </CardHeader>
        <CardContent>
          <p v-if="isLoading" class="text-sm text-muted-foreground">読み込み中...</p>
          <p v-else-if="records.length === 0" class="text-sm text-muted-foreground">
            該当する点検・精算・入出金データはありません。
          </p>
          <div v-else class="divide-y">
            <button
              v-for="rec in records"
              :key="rec.transactionId"
              type="button"
              class="flex w-full items-center justify-between gap-3 rounded px-2.5 py-3 text-left transition"
              :class="[
                rec.discrepancy !== null && rec.discrepancy !== 0
                  ? 'bg-amber-50 hover:bg-amber-100/70'
                  : 'hover:bg-muted/40',
                activeId === rec.transactionId ? 'ring-2 ring-slate-400' : '',
              ]"
              @click="activeId = rec.transactionId"
            >
              <div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <Badge :variant="rec.displayType === 'settlement' ? 'default' : 'secondary'">
                    {{ displayTypeLabel(rec.displayType) }}
                  </Badge>
                  <Badge v-if="rec.discrepancy !== null && rec.discrepancy !== 0" variant="destructive">
                    過不足 {{ rec.discrepancy > 0 ? '+' : '' }}{{ formatYen(rec.discrepancy) }}
                  </Badge>
                  <span class="text-xs text-muted-foreground">レジ #{{ rec.registerId }}</span>
                  <span class="text-xs text-muted-foreground">担当: {{ employeeNameById(rec.employeeId) }}</span>
                </div>
                <p class="mt-1 text-xs text-muted-foreground">
                  {{ formatJstDateTime(rec.createdAt) }} / {{ eventNameById(rec.eventId) }}
                </p>
              </div>
              <div class="text-right tabular-nums">
                <p class="text-sm font-bold">{{ formatYen(rec.amount) }}</p>
                <p v-if="rec.expectedAmount !== null" class="text-[11px] text-muted-foreground">
                  想定 {{ formatYen(rec.expectedAmount) }}
                </p>
              </div>
            </button>
          </div>
        </CardContent>
      </Card>

      <Card class="lg:col-span-5">
        <CardHeader>
          <CardTitle class="text-base">詳細</CardTitle>
        </CardHeader>
        <CardContent>
          <p v-if="!activeRecord" class="text-sm text-muted-foreground">
            左の一覧から記録を選択すると詳細を表示します。
          </p>
          <div v-else class="space-y-4 text-xs">
            <div
              v-if="activeRecord.discrepancy !== null && activeRecord.discrepancy !== 0"
              class="rounded-lg border-2 border-amber-500 bg-amber-50 px-4 py-3 text-center"
            >
              <p class="text-base font-bold text-amber-800">
                在高不一致: {{ activeRecord.discrepancy > 0 ? '+' : '' }}{{ formatYen(activeRecord.discrepancy) }}
              </p>
            </div>

            <div class="space-y-1.5 rounded-md bg-muted/40 p-3">
              <p>種別: <strong>{{ displayTypeLabel(activeRecord.displayType) }}</strong></p>
              <p>日時: {{ formatJstDateTime(activeRecord.createdAt) }}</p>
              <p>担当: {{ employeeNameById(activeRecord.employeeId) }} / レジ #{{ activeRecord.registerId }}</p>
              <p>イベント: {{ eventNameById(activeRecord.eventId) }}</p>
            </div>

            <div v-if="activeRecord.expectedAmount !== null" class="space-y-1.5 rounded-md border p-3 tabular-nums">
              <div class="flex justify-between">
                <span class="text-muted-foreground">想定在高</span>
                <span class="font-semibold">{{ formatYen(activeRecord.expectedAmount) }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-muted-foreground">実在高</span>
                <span class="font-semibold">{{ formatYen(activeRecord.actualAmount ?? activeRecord.amount) }}</span>
              </div>
              <div class="flex justify-between border-t pt-1.5">
                <span class="font-semibold">過不足</span>
                <span
                  class="font-bold"
                  :class="(activeRecord.discrepancy ?? 0) !== 0 ? 'text-red-600' : 'text-emerald-600'"
                >
                  {{ (activeRecord.discrepancy ?? 0) > 0 ? '+' : '' }}{{ formatYen(activeRecord.discrepancy ?? 0) }}
                </span>
              </div>
            </div>

            <div v-else class="space-y-1.5 rounded-md border p-3">
              <p>金額: <strong class="text-sm tabular-nums">{{ formatYen(activeRecord.amount) }}</strong></p>
              <p>理由: {{ reasonLabel(activeRecord.reason) }}</p>
              <p v-if="activeRecord.message">メモ: {{ activeRecord.message }}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
