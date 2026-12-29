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
import { formatDigitalDlSeq, parseDigitalDlJournalInfo } from '~/utils/digitalDlJournal'
import { resolveTransactionEmployeeName } from '~/utils/masterFormHelpers'

interface EventItem { id: string; storeId: string; eventName: string }
interface EmployeeItem { id: string; name: string }
interface TxItem {
  id: string
  itemId: string
  barcodeId: string | null
  name: string
  price: number
  quantity: number
  discountType?: string | null
  discountAmount?: number | null
  itemTotalPrice: number
  dept: string | null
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
  linkType: string
  amount: number
  paymentType: string
  status: string
}
interface TransactionRow {
  transactionId: string
  storeId: string
  type: string
  status: string
  createdAt: string
  updatedAt: string | null
  registerId: string
  employeeId: string
  eventId: string | null
  totalAmount: number
  subtotalAmount: number
  taxAmount: number
  additionalInfo?: string | null
  items: TxItem[]
  payments: TxPayment[]
  discounts?: TxDiscount[]
}

const { selectedStoreId, refreshLiveStores } = usePortalSession()

const events = ref<EventItem[]>([])
const employees = ref<EmployeeItem[]>([])
const transactions = ref<TransactionRow[]>([])
const eventFilter = ref('all')
const employeeFilter = ref('all')
const typeFilter = ref('all')
const statusFilter = ref('all')
const registerFilter = ref('all')
const dateFrom = ref('')
const dateTo = ref('')
const searchQuery = ref('')
const activeTransactionId = ref<string | null>(null)
const showDigitalDlModal = ref(false)
const isLoading = ref(false)
const errorMessage = ref<string | null>(null)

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
      return 'まとめ売り'
    case 'cashless':
      return 'キャッシュレス'
    default:
      return '割引'
  }
}

const typeLabel = (type: string) => {
  switch (type) {
    case 'sales': return '売上'
    case 'deposit': return '入金'
    case 'withdrawal': return '出金'
    case 'check': return '点検'
    case 'settlement': return '精算'
    case 'open': return '開局'
    case 'return': return '返品'
    case 'other': return 'その他業務'
    default: return type
  }
}

const statusLabel = (status: string) => {
  switch (status) {
    case 'completed': return '完了'
    case 'cancelled': return '取消済み'
    case 'pending': return '処理中'
    case 'failed': return '失敗'
    default: return status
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

const availableRegisterIds = computed(() =>
  Array.from(new Set(transactions.value.map(t => t.registerId))).sort(),
)

const activeTransaction = computed(() =>
  transactions.value.find(t => t.transactionId === activeTransactionId.value) ?? null,
)

const isActiveCancelled = computed(() => activeTransaction.value?.status === 'cancelled')

const activeDigitalDlInfo = computed(() =>
  parseDigitalDlJournalInfo(activeTransaction.value?.additionalInfo),
)

const kpi = computed(() => {
  const validSales = transactions.value.filter(t => t.type === 'sales' && t.status === 'completed')
  const cancelled = transactions.value.filter(t => t.type === 'sales' && t.status === 'cancelled')
  return {
    total: validSales.reduce((s, t) => s + t.totalAmount, 0),
    tax: validSales.reduce((s, t) => s + t.taxAmount, 0),
    count: validSales.length,
    cancelledCount: cancelled.length,
  }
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

const loadTransactions = async () => {
  if (!selectedStoreId.value) return
  isLoading.value = true
  errorMessage.value = null
  try {
    const query: Record<string, string> = {}
    if (eventFilter.value !== 'all') query.eventId = eventFilter.value
    if (employeeFilter.value !== 'all') query.employeeId = employeeFilter.value
    if (typeFilter.value !== 'all') query.type = typeFilter.value
    if (statusFilter.value !== 'all') query.status = statusFilter.value
    if (registerFilter.value !== 'all') query.registerId = registerFilter.value
    if (dateFrom.value) query.dateFrom = dateFrom.value
    if (dateTo.value) query.dateTo = dateTo.value
    if (searchQuery.value.trim()) query.q = searchQuery.value.trim()

    const res = await $fetch<{ transactions: TransactionRow[] }>(
      `/api/stores/${selectedStoreId.value}/transactions`,
      { query },
    )
    transactions.value = res.transactions
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '取引データの取得に失敗しました。'
  } finally {
    isLoading.value = false
  }
}

const resetFilters = () => {
  eventFilter.value = 'all'
  employeeFilter.value = 'all'
  typeFilter.value = 'all'
  statusFilter.value = 'all'
  registerFilter.value = 'all'
  dateFrom.value = ''
  dateTo.value = ''
  searchQuery.value = ''
  loadTransactions()
}

watch(
  activeTransactionId,
  () => {
    showDigitalDlModal.value = false
  },
)

watch(
  selectedStoreId,
  async () => {
    eventFilter.value = 'all'
    activeTransactionId.value = null
    showDigitalDlModal.value = false
    if (!selectedStoreId.value) return
    await loadStoreEvents()
    await loadTransactions()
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
        <h1 class="text-2xl font-bold tracking-tight text-foreground">ジャーナル確認（取引履歴）</h1>
        <p class="mt-1 text-sm text-muted-foreground">
          売上・取消・入出金・点検・精算の取引履歴を確認できます。
        </p>
      </div>
      <Button variant="outline" size="sm" :disabled="isLoading" @click="loadTransactions">
        更新
      </Button>
    </div>

    <Alert v-if="errorMessage" variant="destructive">
      <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
    </Alert>

    <!-- フィルタバー -->
    <Card>
      <CardContent class="pt-5">
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          <div class="space-y-1">
            <Label class="text-xs">イベント</Label>
            <select v-model="eventFilter" class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" @change="loadTransactions">
              <option value="all">すべて</option>
              <option v-for="ev in events" :key="ev.id" :value="ev.id">{{ ev.eventName }}</option>
            </select>
          </div>
          <div class="space-y-1">
            <Label class="text-xs">担当者</Label>
            <select v-model="employeeFilter" class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" @change="loadTransactions">
              <option value="all">すべて</option>
              <option value="selfCheckout">セルフレジ</option>
              <option v-for="emp in employees" :key="emp.id" :value="emp.id">{{ emp.name }}</option>
            </select>
          </div>
          <div class="space-y-1">
            <Label class="text-xs">種別</Label>
            <select v-model="typeFilter" class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" @change="loadTransactions">
              <option value="all">すべて</option>
              <option value="sales">売上</option>
              <option value="deposit">入金</option>
              <option value="withdrawal">出金</option>
              <option value="check">点検</option>
              <option value="settlement">精算</option>
              <option value="other">その他業務</option>
            </select>
          </div>
          <div class="space-y-1">
            <Label class="text-xs">状態</Label>
            <select v-model="statusFilter" class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" @change="loadTransactions">
              <option value="all">すべて</option>
              <option value="completed">完了</option>
              <option value="cancelled">取消済み</option>
            </select>
          </div>
          <div class="space-y-1">
            <Label class="text-xs">レジ番号</Label>
            <select v-model="registerFilter" class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs" @change="loadTransactions">
              <option value="all">すべて</option>
              <option v-for="r in availableRegisterIds" :key="r" :value="r">レジ #{{ r }}</option>
            </select>
          </div>
          <div class="space-y-1">
            <Label class="text-xs">開始日</Label>
            <Input v-model="dateFrom" type="date" class="h-9 text-xs" @change="loadTransactions" />
          </div>
          <div class="space-y-1">
            <Label class="text-xs">終了日</Label>
            <Input v-model="dateTo" type="date" class="h-9 text-xs" @change="loadTransactions" />
          </div>
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <Input
            v-model="searchQuery"
            placeholder="取引 ID または商品名で検索..."
            class="h-8 max-w-sm text-xs"
            @keyup.enter="loadTransactions"
          />
          <Button size="sm" @click="loadTransactions">絞り込む</Button>
          <Button variant="outline" size="sm" @click="resetFilters">リセット</Button>
        </div>
      </CardContent>
    </Card>

    <!-- KPI -->
    <div class="grid gap-4 sm:grid-cols-4">
      <KpiCard label="有効売上（税込）" :value="formatYen(kpi.total)" :hint="`${kpi.count} 件`" />
      <KpiCard label="消費税合計" :value="formatYen(kpi.tax)" />
      <KpiCard label="表示取引件数" :value="`${transactions.length} 件`" />
      <KpiCard label="取消済み件数" :value="`${kpi.cancelledCount} 件`" :tone="kpi.cancelledCount > 0 ? 'warning' : 'default'" />
    </div>

    <!-- 一覧＋詳細 -->
    <div class="grid gap-6 lg:grid-cols-12">
      <Card class="lg:col-span-7">
        <CardHeader>
          <CardTitle class="text-base">取引一覧（{{ transactions.length }} 件）</CardTitle>
        </CardHeader>
        <CardContent>
          <p v-if="isLoading" class="text-sm text-muted-foreground">読み込み中...</p>
          <p v-else-if="transactions.length === 0" class="text-sm text-muted-foreground">
            該当する取引データはありません。
          </p>
          <div v-else class="divide-y">
            <button
              v-for="tx in transactions"
              :key="tx.transactionId"
              type="button"
              class="flex w-full items-center justify-between gap-3 rounded px-2.5 py-3 text-left transition"
              :class="[
                tx.status === 'cancelled'
                  ? 'bg-red-50 hover:bg-red-100/70'
                  : 'hover:bg-muted/40',
                activeTransactionId === tx.transactionId
                  ? (tx.status === 'cancelled' ? 'ring-2 ring-red-400' : 'bg-muted/60')
                  : '',
              ]"
              @click="activeTransactionId = tx.transactionId"
            >
              <div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <Badge :variant="tx.type === 'sales' ? 'default' : 'secondary'">
                    {{ typeLabel(tx.type) }}
                  </Badge>
                  <Badge :variant="tx.status === 'cancelled' ? 'destructive' : 'outline'">
                    {{ statusLabel(tx.status) }}
                  </Badge>
                  <span class="text-xs text-muted-foreground">レジ #{{ tx.registerId }}</span>
                  <span class="text-xs text-muted-foreground">担当: {{ employeeNameById(tx.employeeId) }}</span>
                </div>
                <p class="mt-1 text-xs text-muted-foreground">
                  {{ formatJstDateTime(tx.createdAt) }} / {{ eventNameById(tx.eventId) }}
                </p>
                <p class="font-mono text-[11px] text-muted-foreground">{{ tx.transactionId }}</p>
              </div>
              <div class="text-right tabular-nums">
                <p class="text-sm font-bold" :class="tx.status === 'cancelled' ? 'text-red-600' : ''">
                  {{ formatYen(tx.totalAmount) }}
                </p>
                <p class="text-[11px] text-muted-foreground">{{ tx.items.length }} 明細</p>
              </div>
            </button>
          </div>
        </CardContent>
      </Card>

      <Card class="lg:col-span-5">
        <CardHeader>
          <CardTitle class="text-base">取引詳細</CardTitle>
        </CardHeader>
        <CardContent>
          <p v-if="!activeTransaction" class="text-sm text-muted-foreground">
            左の一覧から取引を選択すると明細と決済内訳を表示します。
          </p>
          <div v-else class="space-y-4 text-xs">
            <div
              v-if="isActiveCancelled"
              class="rounded-lg border-2 border-red-500 bg-red-50 px-4 py-3 text-center"
            >
              <p class="text-2xl font-extrabold tracking-widest text-red-600">取消済み</p>
            </div>

            <div class="space-y-1 rounded-md bg-muted/40 p-3">
              <p class="font-mono text-[11px]">ID: {{ activeTransaction.transactionId }}</p>
              <p>日時: {{ formatJstDateTime(activeTransaction.createdAt) }}</p>
              <p>担当: {{ employeeNameById(activeTransaction.employeeId) }} / レジ #{{ activeTransaction.registerId }}</p>
              <p>
                合計:
                <strong class="text-sm" :class="isActiveCancelled ? 'text-red-600' : ''">
                  {{ formatYen(activeTransaction.totalAmount) }}
                </strong>
              </p>
            </div>

            <div :class="isActiveCancelled ? 'text-red-600' : ''">
              <h3 class="mb-2 font-semibold">商品明細（{{ activeTransaction.items.length }} 件）</h3>
              <div v-if="activeTransaction.items.length === 0" :class="isActiveCancelled ? 'text-red-500' : 'text-muted-foreground'">
                明細なし
              </div>
              <div v-else class="divide-y">
                <div v-for="item in activeTransaction.items" :key="item.id" class="flex justify-between py-1.5">
                  <div>
                    <p class="font-medium">{{ item.name }}</p>
                    <p class="text-[11px]" :class="isActiveCancelled ? 'text-red-500' : 'text-muted-foreground'">
                      {{ formatYen(item.price) }} × {{ item.quantity }}
                      <span
                        v-if="itemDiscountLabel(item)"
                        class="ml-1.5 font-medium"
                        :class="isActiveCancelled ? 'text-red-600' : 'text-amber-700'"
                      >
                        ({{ itemDiscountLabel(item) }})
                      </span>
                    </p>
                  </div>
                  <span class="font-semibold tabular-nums">{{ formatYen(item.itemTotalPrice) }}</span>
                </div>
              </div>
            </div>

            <div
              v-if="activeTransaction.discounts && activeTransaction.discounts.length > 0"
              :class="isActiveCancelled ? 'text-red-600' : ''"
            >
              <h3 class="mb-2 font-semibold">割引・値引明細（{{ activeTransaction.discounts.length }} 件）</h3>
              <div class="divide-y">
                <div
                  v-for="disc in activeTransaction.discounts"
                  :key="disc.id"
                  class="flex items-center justify-between py-1.5"
                >
                  <div class="flex items-center gap-1.5">
                    <Badge variant="outline" class="text-[10px]">
                      {{ txDiscountTypeLabel(disc.discountType) }}
                    </Badge>
                    <p class="font-medium">{{ disc.name }}</p>
                  </div>
                  <span
                    class="font-semibold tabular-nums"
                    :class="isActiveCancelled ? 'text-red-600' : 'text-amber-700'"
                  >
                    -{{ formatYen(Math.abs(disc.amount)) }}
                  </span>
                </div>
              </div>
            </div>

            <div :class="isActiveCancelled ? 'text-red-600' : ''">
              <h3 class="mb-2 font-semibold">決済内訳（{{ activeTransaction.payments.length }} 件）</h3>
              <div v-if="activeTransaction.payments.length === 0" :class="isActiveCancelled ? 'text-red-500' : 'text-muted-foreground'">
                決済情報なし
              </div>
              <div v-else class="divide-y">
                <div v-for="p in activeTransaction.payments" :key="p.id" class="flex items-center justify-between py-1.5">
                  <div class="flex items-center gap-1.5">
                    <p class="font-medium">{{ p.name }}</p>
                    <Badge v-if="paymentNoteLabel(p)" :variant="p.status === 'cancelled' ? 'destructive' : 'outline'" class="text-[10px]">
                      {{ paymentNoteLabel(p) }}
                    </Badge>
                  </div>
                  <span class="font-semibold tabular-nums">{{ formatYen(p.amount) }}</span>
                </div>
              </div>
            </div>

            <div
              v-if="activeDigitalDlInfo"
              class="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
              :class="isActiveCancelled ? 'text-red-600' : ''"
            >
              <div>
                <h3 class="font-semibold">電子書籍発行情報</h3>
                <p class="text-[11px]" :class="isActiveCancelled ? 'text-red-500' : 'text-muted-foreground'">
                  {{ activeDigitalDlInfo.books.length }} 冊 / {{ activeDigitalDlInfo.entries.length }} 枚発行
                </p>
              </div>
              <Button variant="outline" size="sm" @click="showDigitalDlModal = true">
                発行情報を見る
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- 電子書籍発行情報モーダル -->
    <div
      v-if="showDigitalDlModal && activeDigitalDlInfo"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      @click.self="showDigitalDlModal = false"
    >
      <div class="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div class="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 class="text-lg font-semibold text-slate-900">電子書籍発行情報</h2>
            <p class="text-xs text-muted-foreground">
              対象書籍 {{ activeDigitalDlInfo.books.length }} 冊 / 発行トークン {{ activeDigitalDlInfo.entries.length }} 枚
            </p>
          </div>
          <button
            type="button"
            class="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            @click="showDigitalDlModal = false"
          >
            ✕
          </button>
        </div>

        <div class="mt-4 space-y-4">
          <div class="space-y-1.5">
            <h3 class="text-sm font-semibold text-slate-800">
              対象書籍（{{ activeDigitalDlInfo.books.length }} 冊）
            </h3>
            <table class="w-full border-collapse border border-border text-xs">
              <thead>
                <tr class="bg-muted/50">
                  <th class="w-24 border border-border px-2.5 py-1.5 text-center font-medium">通番</th>
                  <th class="border border-border px-2.5 py-1.5 text-left font-medium">書籍名</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="book in activeDigitalDlInfo.books" :key="book.seq">
                  <td class="border border-border px-2.5 py-1.5 text-center font-mono font-semibold">
                    {{ formatDigitalDlSeq(book.seq) }}
                  </td>
                  <td class="border border-border px-2.5 py-1.5">
                    {{ book.name || '（書籍名未記録）' }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="space-y-1.5">
            <h3 class="text-sm font-semibold text-slate-800">
              発行トークン（{{ activeDigitalDlInfo.entries.length }} 枚）
            </h3>
            <table class="w-full border-collapse border border-border text-xs">
              <thead>
                <tr class="bg-muted/50">
                  <th class="border border-border px-2.5 py-1.5 text-left font-medium">Unix タイムスタンプ</th>
                  <th class="border border-border px-2.5 py-1.5 text-left font-medium">nonce</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(entry, idx) in activeDigitalDlInfo.entries"
                  :key="`${entry.issuedAt}-${entry.nonce}-${idx}`"
                >
                  <td class="border border-border px-2.5 py-1.5 font-mono">{{ entry.issuedAt }}</td>
                  <td class="border border-border px-2.5 py-1.5 font-mono">{{ entry.nonce }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="mt-5 flex justify-end border-t border-slate-100 pt-3">
          <Button variant="outline" size="sm" @click="showDigitalDlModal = false">
            閉じる
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>
