<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  getTodayJstDate,
  resolvePeriodDateRange,
  type PeriodPreset,
} from '~/utils/dateTime'

interface ExpenseCategory {
  id: string
  name: string
  isPreset: boolean
  sortOrder: number
}

interface ExpenseRecord {
  id: string
  categoryId: string
  paymentDate: string
  payee: string
  amount: number
  purpose: string
  excludedAmount: number
  excludedReason: string | null
  allocationRatio: number | null
  allocationReason: string | null
  deductibleAmount: number
  hasInvoice: boolean
  invoiceFileName: string | null
  hasReceipt: boolean
  receiptFileName: string | null
}

interface InventoryTaxItemRow {
  itemId: string
  itemName: string
  isConsignment: boolean
  unitPrice: number
  avgPurchaseUnitCost: number
  soldAndSelfConsumedQuantity: number
  cogsAmount: number
  sampledQuantity: number
  sampleCostAmount: number
  disposedQuantity: number
  disposalCostAmount: number
  selfConsumedQuantity: number
  selfConsumptionUnitPrice: number
  selfConsumptionIncome: number
}

interface InventoryTaxSummary {
  items: InventoryTaxItemRow[]
  totalCogs: number
  totalSampleCost: number
  totalDisposalCost: number
  totalInventoryExpenses: number
  totalSelfConsumptionIncome: number
}

const activeTab = ref<'expenses' | 'inventoryCosts' | 'categories'>('expenses')
const errorMessage = ref<string | null>(null)
const noticeMessage = ref<string | null>(null)
const saving = ref(false)

const categories = ref<ExpenseCategory[]>([])
const expenses = ref<ExpenseRecord[]>([])
const inventoryTaxSummary = ref<InventoryTaxSummary>({
  items: [],
  totalCogs: 0,
  totalSampleCost: 0,
  totalDisposalCost: 0,
  totalInventoryExpenses: 0,
  totalSelfConsumptionIncome: 0,
})

const categoryNameById = (id: string) =>
  categories.value.find(c => c.id === id)?.name ?? '不明'

// --- 経費フォーム ---
const editingExpenseId = ref<string | null>(null)
const invoiceFile = ref<File | null>(null)
const receiptFile = ref<File | null>(null)
const form = reactive({
  paymentDate: getTodayJstDate(),
  payee: '',
  amount: 0,
  purpose: '',
  categoryId: '',
  hasExclusion: false,
  excludedAmount: 0,
  excludedReason: '',
  hasAllocation: false,
  allocationRatio: 50,
  allocationReason: '',
})

const deductiblePreview = computed(() => {
  const amt = Math.max(0, Number(form.amount) || 0)
  const excl = form.hasExclusion ? Math.max(0, Number(form.excludedAmount) || 0) : 0
  const afterExcl = Math.max(0, amt - excl)
  if (!form.hasAllocation) return afterExcl
  const ratio = Math.min(99, Math.max(1, Number(form.allocationRatio) || 1))
  return Math.floor((afterExcl * ratio) / 100)
})

// 電帳法検索フィルタ
const periodPreset = ref<PeriodPreset>('all')
const filter = reactive({
  dateFrom: '',
  dateTo: '',
  amountMin: '',
  amountMax: '',
  payee: '',
  categoryId: 'all',
})

const activePeriodLabel = computed(() => {
  if (periodPreset.value === 'all' && !filter.dateFrom && !filter.dateTo) return '全期間'
  if (filter.dateFrom && filter.dateTo) return `${filter.dateFrom} 〜 ${filter.dateTo}`
  if (filter.dateFrom) return `${filter.dateFrom} 以降`
  if (filter.dateTo) return `${filter.dateTo} 以前`
  return '全期間'
})

const loadInventorySummary = async () => {
  try {
    const query: Record<string, string> = {}
    if (filter.dateFrom) query.dateFrom = filter.dateFrom
    if (filter.dateTo) query.dateTo = filter.dateTo
    const invRes = await $fetch<{ taxSummary?: InventoryTaxSummary }>(
      '/api/inventory/summary',
      { query },
    )
    if (invRes.taxSummary) {
      inventoryTaxSummary.value = invRes.taxSummary
    }
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '在庫由来経費の集計に失敗しました。'
  }
}

const selectPeriodPreset = async (preset: PeriodPreset) => {
  periodPreset.value = preset
  if (preset !== 'custom') {
    const range = resolvePeriodDateRange(preset)
    filter.dateFrom = range.dateFrom
    filter.dateTo = range.dateTo
    await loadInventorySummary()
  }
}

const applyCustomPeriod = async () => {
  periodPreset.value = 'custom'
  await loadInventorySummary()
}

const filteredExpenses = computed(() => {
  const kw = filter.payee.trim().toLowerCase()
  const min = filter.amountMin !== '' ? Number(filter.amountMin) : null
  const max = filter.amountMax !== '' ? Number(filter.amountMax) : null
  return expenses.value.filter((e) => {
    if (filter.dateFrom && e.paymentDate < filter.dateFrom) return false
    if (filter.dateTo && e.paymentDate > filter.dateTo) return false
    if (min !== null && !Number.isNaN(min) && e.amount < min) return false
    if (max !== null && !Number.isNaN(max) && e.amount > max) return false
    if (filter.categoryId !== 'all' && e.categoryId !== filter.categoryId) return false
    if (kw && !e.payee.toLowerCase().includes(kw) && !e.purpose.toLowerCase().includes(kw)) return false
    return true
  })
})

const totalPaidAmount = computed(() =>
  filteredExpenses.value.reduce((acc, e) => acc + e.amount, 0),
)
const totalDeductibleAmount = computed(() =>
  filteredExpenses.value.reduce((acc, e) => acc + e.deductibleAmount, 0),
)
const expenseOwnerDrawAmount = computed(() =>
  Math.max(0, totalPaidAmount.value - totalDeductibleAmount.value),
)
const grandTotalExpenses = computed(
  () => totalDeductibleAmount.value + inventoryTaxSummary.value.totalInventoryExpenses,
)
const totalOwnerDrawAmount = computed(
  () => expenseOwnerDrawAmount.value + inventoryTaxSummary.value.totalSelfConsumptionIncome,
)

// --- 経費区分フォーム ---
const newCategoryName = ref('')
const editingCategoryId = ref<string | null>(null)
const editingCategoryName = ref('')

const loadAll = async () => {
  errorMessage.value = null
  try {
    const query: Record<string, string> = {}
    if (filter.dateFrom) query.dateFrom = filter.dateFrom
    if (filter.dateTo) query.dateTo = filter.dateTo
    const [catRes, expRes, invRes] = await Promise.all([
      $fetch<{ categories: ExpenseCategory[] }>('/api/expense-categories'),
      $fetch<{ expenses: ExpenseRecord[] }>('/api/expenses'),
      $fetch<{ taxSummary?: InventoryTaxSummary }>('/api/inventory/summary', { query }).catch(() => ({ taxSummary: undefined })),
    ])
    categories.value = catRes.categories
    expenses.value = expRes.expenses
    if (invRes.taxSummary) {
      inventoryTaxSummary.value = invRes.taxSummary
    }
    if (!form.categoryId && categories.value[0]) {
      form.categoryId = categories.value[0].id
    }
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '経費データの読み込みに失敗しました。'
  }
}

const resetForm = () => {
  editingExpenseId.value = null
  form.paymentDate = getTodayJstDate()
  form.payee = ''
  form.amount = 0
  form.purpose = ''
  form.categoryId = categories.value[0]?.id ?? ''
  form.hasExclusion = false
  form.excludedAmount = 0
  form.excludedReason = ''
  form.hasAllocation = false
  form.allocationRatio = 50
  form.allocationReason = ''
  invoiceFile.value = null
  receiptFile.value = null
}

const startEdit = (e: ExpenseRecord) => {
  editingExpenseId.value = e.id
  form.paymentDate = e.paymentDate
  form.payee = e.payee
  form.amount = e.amount
  form.purpose = e.purpose
  form.categoryId = e.categoryId
  form.hasExclusion = e.excludedAmount > 0
  form.excludedAmount = e.excludedAmount
  form.excludedReason = e.excludedReason ?? ''
  form.hasAllocation = e.allocationRatio !== null
  form.allocationRatio = e.allocationRatio ?? 50
  form.allocationReason = e.allocationReason ?? ''
  invoiceFile.value = null
  receiptFile.value = null
}

const uploadDoc = async (expenseId: string, docType: 'invoice' | 'receipt', file: File) => {
  const fd = new FormData()
  fd.append('file', file)
  await $fetch(`/api/expenses/${expenseId}/document/${docType}`, {
    method: 'POST',
    body: fd,
  })
}

const handleSaveExpense = async () => {
  saving.value = true
  errorMessage.value = null
  noticeMessage.value = null
  try {
    const body = {
      categoryId: form.categoryId,
      paymentDate: form.paymentDate,
      payee: form.payee.trim(),
      amount: Number(form.amount),
      purpose: form.purpose.trim(),
      excludedAmount: form.hasExclusion ? Number(form.excludedAmount) : 0,
      excludedReason: form.hasExclusion ? (form.excludedReason.trim() || null) : null,
      allocationRatio: form.hasAllocation ? Number(form.allocationRatio) : null,
      allocationReason: form.hasAllocation ? (form.allocationReason.trim() || null) : null,
    }
    let targetId = editingExpenseId.value
    if (targetId) {
      await $fetch(`/api/expenses/${targetId}`, { method: 'PATCH', body })
    } else {
      const res = await $fetch<{ expense: ExpenseRecord }>('/api/expenses', {
        method: 'POST',
        body,
      })
      targetId = res.expense.id
    }
    if (targetId && invoiceFile.value) {
      await uploadDoc(targetId, 'invoice', invoiceFile.value)
    }
    if (targetId && receiptFile.value) {
      await uploadDoc(targetId, 'receipt', receiptFile.value)
    }
    resetForm()
    await loadAll()
    noticeMessage.value = '経費を保存しました。'
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '経費の保存に失敗しました。'
  } finally {
    saving.value = false
  }
}

const handleDeleteExpense = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/expenses/${id}`, { method: 'DELETE' })
    if (editingExpenseId.value === id) resetForm()
    await loadAll()
    noticeMessage.value = '経費を削除しました。'
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '経費の削除に失敗しました。'
  }
}

const handleCreateCategory = async () => {
  if (!newCategoryName.value.trim()) return
  errorMessage.value = null
  try {
    await $fetch('/api/expense-categories', {
      method: 'POST',
      body: { name: newCategoryName.value.trim() },
    })
    newCategoryName.value = ''
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '経費区分の追加に失敗しました。'
  }
}

const handleUpdateCategory = async (id: string) => {
  if (!editingCategoryName.value.trim()) return
  errorMessage.value = null
  try {
    await $fetch(`/api/expense-categories/${id}`, {
      method: 'PATCH',
      body: { name: editingCategoryName.value.trim() },
    })
    editingCategoryId.value = null
    editingCategoryName.value = ''
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '経費区分の更新に失敗しました。'
  }
}

const handleDeleteCategory = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/expense-categories/${id}`, { method: 'DELETE' })
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '経費区分の削除に失敗しました。'
  }
}

onMounted(loadAll)
</script>

<template>
  <div class="space-y-6">
    <div>
      <div class="flex items-center gap-2">
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">経費管理</h1>
        <span class="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
          アカウント共通（その他経費）
        </span>
      </div>
      <p class="mt-1 text-sm text-slate-500">
        仕入（棚卸資産）以外の経費を登録・管理します。一部除外・家事按分（1〜99%・1円未満切り捨て）・証憑添付に対応しています。
      </p>
    </div>

    <div v-if="errorMessage" class="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
      {{ errorMessage }}
    </div>
    <div v-if="noticeMessage" class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
      {{ noticeMessage }}
    </div>

    <div class="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 w-fit">
      <button
        type="button"
        class="rounded-md px-3.5 py-1.5 text-xs font-medium transition"
        :class="activeTab === 'expenses' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
        @click="activeTab = 'expenses'"
      >
        経費登録・一覧
      </button>
      <button
        type="button"
        class="rounded-md px-3.5 py-1.5 text-xs font-medium transition"
        :class="activeTab === 'inventoryCosts' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
        @click="activeTab = 'inventoryCosts'"
      >
        在庫由来の経費・家事消費（通達39-2）
      </button>
      <button
        type="button"
        class="rounded-md px-3.5 py-1.5 text-xs font-medium transition"
        :class="activeTab === 'categories' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
        @click="activeTab = 'categories'"
      >
        経費区分管理
      </button>
    </div>

    <!-- 表示対象期間セレクタ -->
    <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-xs font-medium text-slate-600">表示対象期間:</span>
        <div class="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            class="rounded-md px-3 py-1 text-xs font-medium transition"
            :class="periodPreset === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
            @click="selectPeriodPreset('all')"
          >
            全期間
          </button>
          <button
            type="button"
            class="rounded-md px-3 py-1 text-xs font-medium transition"
            :class="periodPreset === 'thisYear' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
            @click="selectPeriodPreset('thisYear')"
          >
            今年
          </button>
          <button
            type="button"
            class="rounded-md px-3 py-1 text-xs font-medium transition"
            :class="periodPreset === 'lastYear' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
            @click="selectPeriodPreset('lastYear')"
          >
            昨年
          </button>
          <button
            type="button"
            class="rounded-md px-3 py-1 text-xs font-medium transition"
            :class="periodPreset === 'custom' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'"
            @click="selectPeriodPreset('custom')"
          >
            任意の期間
          </button>
        </div>
        <div v-if="periodPreset === 'custom'" class="flex flex-wrap items-center gap-2">
          <input
            v-model="filter.dateFrom"
            type="date"
            class="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
            @change="applyCustomPeriod"
          />
          <span class="text-xs text-slate-500">〜</span>
          <input
            v-model="filter.dateTo"
            type="date"
            class="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
            @change="applyCustomPeriod"
          />
          <button
            type="button"
            class="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            @click="applyCustomPeriod"
          >
            適用
          </button>
        </div>
      </div>
      <span class="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
        {{ activePeriodLabel }}
      </span>
    </div>

    <!-- 統合 KPI サマリー（その他経費 + 売上原価/見本誌/廃棄損 + 事業主貸） -->
    <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div class="rounded-xl border border-slate-200 bg-white p-4">
        <p class="text-xs text-slate-500">その他経費（除外・按分後）</p>
        <p class="mt-1 text-xl font-bold tabular-nums text-slate-900">¥{{ totalDeductibleAmount.toLocaleString() }}</p>
        <p class="mt-0.5 text-[11px] text-slate-400">支払総額 ¥{{ totalPaidAmount.toLocaleString() }}（{{ filteredExpenses.length }}件）</p>
      </div>
      <div class="rounded-xl border border-slate-200 bg-white p-4">
        <p class="text-xs text-slate-500">在庫由来経費（売上原価・見本誌・廃棄）</p>
        <p class="mt-1 text-xl font-bold tabular-nums text-slate-900">¥{{ inventoryTaxSummary.totalInventoryExpenses.toLocaleString() }}</p>
        <p class="mt-0.5 text-[11px] text-slate-400">
          原価 ¥{{ inventoryTaxSummary.totalCogs.toLocaleString() }} / 見本 ¥{{ inventoryTaxSummary.totalSampleCost.toLocaleString() }} / 廃棄 ¥{{ inventoryTaxSummary.totalDisposalCost.toLocaleString() }}
        </p>
      </div>
      <div class="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
        <p class="text-xs font-semibold text-blue-800">総経費合計（確定申告ベース）</p>
        <p class="mt-1 text-2xl font-bold tabular-nums text-blue-700">¥{{ grandTotalExpenses.toLocaleString() }}</p>
        <p class="mt-0.5 text-[11px] text-blue-700/80">その他経費 ＋ 在庫由来経費</p>
      </div>
      <div class="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
        <p class="text-xs font-semibold text-amber-900">事業主貸 相当額（通達39-2含む）</p>
        <p class="mt-1 text-xl font-bold tabular-nums text-amber-800">¥{{ totalOwnerDrawAmount.toLocaleString() }}</p>
        <p class="mt-0.5 text-[11px] text-amber-800/80">
          家事消費収入 ¥{{ inventoryTaxSummary.totalSelfConsumptionIncome.toLocaleString() }} ＋ 経費私用分 ¥{{ expenseOwnerDrawAmount.toLocaleString() }}
        </p>
      </div>
    </div>

    <div v-if="activeTab === 'expenses'" class="space-y-6">

      <!-- 経費登録フォーム -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-base font-bold text-slate-900">
            {{ editingExpenseId ? '経費を編集' : '経費を新規登録' }}
          </h2>
          <span class="rounded-lg bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800 tabular-nums">
            経費計上額プレビュー: ¥{{ deductiblePreview.toLocaleString() }}
          </span>
        </div>

        <form class="space-y-4" @submit.prevent="handleSaveExpense">
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">支払日（必須）</label>
              <input v-model="form.paymentDate" type="date" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">支払先（必須）</label>
              <input v-model="form.payee" type="text" placeholder="例：ヤマト運輸" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">金額（円・必須）</label>
              <input v-model.number="form.amount" type="number" min="1" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums">
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">経費区分（必須）</label>
              <select v-model="form.categoryId" required class="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm">
                <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
              </select>
            </div>
          </div>

          <div>
            <label class="mb-1 block text-xs font-medium text-slate-700">用途（必須・自由入力）</label>
            <input v-model="form.purpose" type="text" placeholder="例：コミケ会場への搬入送料" required class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
          </div>

          <!-- 一部除外 ＆ 按分 -->
          <div class="grid gap-4 md:grid-cols-2">
            <div class="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <label class="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input v-model="form.hasExclusion" type="checkbox">
                一部を除外する
              </label>
              <div v-if="form.hasExclusion" class="space-y-2 text-xs">
                <div>
                  <label class="mb-1 block text-slate-600">除外金額（円）</label>
                  <input v-model.number="form.excludedAmount" type="number" min="1" required class="h-8 w-full rounded border border-slate-200 bg-white px-2.5 tabular-nums">
                </div>
                <div>
                  <label class="mb-1 block text-slate-600">除外の理由（必須）</label>
                  <input v-model="form.excludedReason" type="text" placeholder="例：私用の飲食物が含まれるため" required class="h-8 w-full rounded border border-slate-200 bg-white px-2.5">
                </div>
              </div>
            </div>

            <div class="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <label class="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input v-model="form.hasAllocation" type="checkbox">
                按分する（1〜99%）
              </label>
              <div v-if="form.hasAllocation" class="space-y-2 text-xs">
                <div>
                  <label class="mb-1 block text-slate-600">按分割合（1〜99%）</label>
                  <input v-model.number="form.allocationRatio" type="number" min="1" max="99" required class="h-8 w-full rounded border border-slate-200 bg-white px-2.5 tabular-nums">
                </div>
                <div>
                  <label class="mb-1 block text-slate-600">按分の理由（必須）</label>
                  <input v-model="form.allocationReason" type="text" placeholder="例：作業面積比率 30%" required class="h-8 w-full rounded border border-slate-200 bg-white px-2.5">
                </div>
              </div>
            </div>
          </div>

          <!-- 証憑添付 -->
          <div class="grid gap-3 sm:grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div>
              <label class="mb-1 block font-medium text-slate-700">領収書（任意・画像 / PDF・10MB以下）</label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                class="block w-full text-xs"
                @change="receiptFile = ($event.target as HTMLInputElement).files?.[0] ?? null"
              >
            </div>
            <div>
              <label class="mb-1 block font-medium text-slate-700">請求書（任意・画像 / PDF・10MB以下）</label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                class="block w-full text-xs"
                @change="invoiceFile = ($event.target as HTMLInputElement).files?.[0] ?? null"
              >
            </div>
          </div>

          <div class="flex gap-2">
            <button type="submit" :disabled="saving" class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60">
              {{ editingExpenseId ? '経費を更新' : '経費を登録' }}
            </button>
            <button v-if="editingExpenseId" type="button" class="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium" @click="resetForm">
              キャンセル
            </button>
          </div>
        </form>
      </section>

      <!-- 電帳法検索フィルタ ＆ 経費一覧 -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div class="grid gap-2 sm:grid-cols-3 lg:grid-cols-6 text-xs">
          <input v-model="filter.dateFrom" type="date" class="h-8 rounded border border-slate-200 px-2" title="開始日">
          <input v-model="filter.dateTo" type="date" class="h-8 rounded border border-slate-200 px-2" title="終了日">
          <input v-model="filter.amountMin" type="number" min="0" placeholder="金額 下限" class="h-8 rounded border border-slate-200 px-2">
          <input v-model="filter.amountMax" type="number" min="0" placeholder="金額 上限" class="h-8 rounded border border-slate-200 px-2">
          <select v-model="filter.categoryId" class="h-8 rounded border border-slate-200 bg-white px-2">
            <option value="all">すべての経費区分</option>
            <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
          <input v-model="filter.payee" type="text" placeholder="支払先・用途で検索" class="h-8 rounded border border-slate-200 px-2">
        </div>

        <div class="divide-y text-xs">
          <div v-for="e in filteredExpenses" :key="e.id" class="flex flex-wrap items-start justify-between gap-3 py-3">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-semibold text-slate-900">{{ e.paymentDate }}</span>
                <span class="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{{ categoryNameById(e.categoryId) }}</span>
                <span class="font-bold text-slate-900">{{ e.payee }}</span>
                <span class="font-bold text-blue-700 tabular-nums">計上 ¥{{ e.deductibleAmount.toLocaleString() }}</span>
                <span v-if="e.deductibleAmount !== e.amount" class="text-slate-400 tabular-nums">（支払総額 ¥{{ e.amount.toLocaleString() }}）</span>
              </div>
              <p class="text-slate-700">{{ e.purpose }}</p>
              <p v-if="e.excludedAmount > 0" class="text-amber-700">
                除外: ¥{{ e.excludedAmount.toLocaleString() }}（{{ e.excludedReason }}）
              </p>
              <p v-if="e.allocationRatio !== null" class="text-indigo-700">
                按分: {{ e.allocationRatio }}%（{{ e.allocationReason }}）
              </p>
              <div class="flex flex-wrap gap-3 pt-0.5">
                <a v-if="e.hasReceipt" :href="`/api/expenses/${e.id}/document/receipt`" target="_blank" class="text-blue-600 underline">
                  領収書を表示 ({{ e.receiptFileName || 'ファイル' }})
                </a>
                <a v-if="e.hasInvoice" :href="`/api/expenses/${e.id}/document/invoice`" target="_blank" class="text-blue-600 underline">
                  請求書を表示 ({{ e.invoiceFileName || 'ファイル' }})
                </a>
              </div>
            </div>
            <div class="flex gap-2">
              <button type="button" class="rounded border border-slate-200 px-2.5 py-1 hover:bg-slate-50" @click="startEdit(e)">
                編集
              </button>
              <button type="button" class="rounded border border-red-200 px-2.5 py-1 text-red-600 hover:bg-red-50" @click="handleDeleteExpense(e.id)">
                削除
              </button>
            </div>
          </div>
          <p v-if="filteredExpenses.length === 0" class="py-6 text-center text-slate-400">
            該当する経費はありません。
          </p>
        </div>
      </section>
    </div>

    <!-- 在庫由来の経費・家事消費（通達39-2） -->
    <section v-else-if="activeTab === 'inventoryCosts'" class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 overflow-x-auto">
      <div>
        <h2 class="text-base font-bold text-slate-900">在庫由来の経費（売上原価・見本誌・廃棄損）＆ 家事消費（所得税基本通達 39-2）</h2>
        <p class="mt-1 text-xs text-slate-500">
          販売・見本誌・廃棄した自社在庫の仕入原価を経費として自動算出します。献本・自己消費は通達 39-2 に基づき「max(仕入単価, 通常売価×70%)」を家事消費（借方：事業主貸 / 貸方：家事消費）として算出します。
        </p>
      </div>
      <table class="w-full text-left text-xs border-collapse">
        <thead>
          <tr class="border-b bg-slate-50 text-slate-600">
            <th class="px-3 py-2 font-semibold">商品名</th>
            <th class="px-3 py-2 font-semibold text-right">通常売価</th>
            <th class="px-3 py-2 font-semibold text-right">平均仕入単価</th>
            <th class="px-3 py-2 font-semibold text-right">売上原価（販売+自己消費）</th>
            <th class="px-3 py-2 font-semibold text-right">見本誌原価</th>
            <th class="px-3 py-2 font-semibold text-right">廃棄損</th>
            <th class="px-3 py-2 font-semibold text-right">自己消費数</th>
            <th class="px-3 py-2 font-semibold text-right">家事消費単価(39-2)</th>
            <th class="px-3 py-2 font-semibold text-right">家事消費収入(事業主貸)</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          <tr v-for="row in inventoryTaxSummary.items" :key="row.itemId" class="hover:bg-slate-50/70">
            <td class="px-3 py-2.5 font-medium text-slate-900">
              {{ row.itemName }}
              <span v-if="row.isConsignment" class="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">委託(対象外)</span>
            </td>
            <td class="px-3 py-2.5 text-right tabular-nums">¥{{ row.unitPrice.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums">¥{{ row.avgPurchaseUnitCost.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums font-medium">¥{{ row.cogsAmount.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums">¥{{ row.sampleCostAmount.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums text-red-600">¥{{ row.disposalCostAmount.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums">{{ row.selfConsumedQuantity.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums">¥{{ row.selfConsumptionUnitPrice.toLocaleString() }}</td>
            <td class="px-3 py-2.5 text-right tabular-nums font-bold text-amber-800">¥{{ row.selfConsumptionIncome.toLocaleString() }}</td>
          </tr>
          <tr v-if="inventoryTaxSummary.items.length === 0">
            <td colspan="9" class="px-3 py-8 text-center text-slate-400">商品が登録されていません。</td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- 経費区分管理 -->
    <section v-else class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div>
        <h2 class="text-base font-bold text-slate-900">経費区分管理</h2>
        <p class="mt-0.5 text-xs text-slate-500">標準 18 区分に加えて、独自の経費区分を追加・管理できます。</p>
      </div>

      <form class="flex gap-2" @submit.prevent="handleCreateCategory">
        <input v-model="newCategoryName" type="text" placeholder="新しい経費区分名（例：イベント出展料）" required class="h-9 max-w-sm flex-1 rounded-lg border border-slate-200 px-3 text-sm">
        <button type="submit" class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800">
          区分を追加
        </button>
      </form>

      <div class="divide-y text-xs">
        <div v-for="c in categories" :key="c.id" class="flex items-center justify-between gap-2 py-2.5">
          <div class="flex items-center gap-2">
            <template v-if="editingCategoryId === c.id">
              <input v-model="editingCategoryName" type="text" class="h-8 rounded border border-slate-200 px-2 text-xs">
              <button type="button" class="rounded bg-slate-900 px-2.5 py-1 text-white" @click="handleUpdateCategory(c.id)">保存</button>
              <button type="button" class="rounded border border-slate-200 px-2.5 py-1" @click="editingCategoryId = null">取消</button>
            </template>
            <template v-else>
              <span class="font-medium text-slate-900">{{ c.name }}</span>
              <span v-if="c.isPreset" class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">標準</span>
            </template>
          </div>
          <div v-if="!c.isPreset && editingCategoryId !== c.id" class="flex gap-1.5">
            <button type="button" class="rounded border border-slate-200 px-2 py-1 hover:bg-slate-50" @click="editingCategoryId = c.id; editingCategoryName = c.name">
              名称変更
            </button>
            <button type="button" class="rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50" @click="handleDeleteCategory(c.id)">
              削除
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
