<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DEFAULT_TAX_FREE_ID } from '~/utils/masterFormHelpers'

interface Department {
  id: string
  name: string
}

interface TaxRate {
  id: string
  name: string
  taxRate: number
  symbol: string
  isDefault: boolean
}

interface ConsignorOption {
  id: string
  circleName: string
  representativeName: string | null
}

interface Item {
  id: string
  barcodeId: string | null
  name: string
  price: number
  taxType: string | null
  isTaxIncluded: boolean
  allowQuantityChange: boolean
  allowDiscount: boolean
  allowCashlessDiscount: boolean
  deptId: string | null
  isConsignment?: boolean
  consignorId?: string | null
  digitalDlEnabled?: boolean
  digitalDlSeq?: number | null
  digitalDlPdfFilename?: string | null
  digitalDlPdfSize?: number | null
  digitalDlR2Synced?: boolean
}

const departments = ref<Department[]>([])
const taxRates = ref<TaxRate[]>([])
const consignors = ref<ConsignorOption[]>([])
const items = ref<Item[]>([])
const errorMessage = ref<string | null>(null)
const isSaving = ref(false)

const newDeptName = ref('')
const editingDeptId = ref<string | null>(null)
const editingDeptName = ref('')

const editingTaxId = ref<string | null>(null)
const taxForm = reactive({
  name: '',
  taxRate: 10,
  symbol: '標',
  isDefault: false,
})

const searchKeyword = ref('')
const filterDeptId = ref('all')

const editingItemId = ref<string | null>(null)
const itemForm = reactive({
  name: '',
  barcodeId: '',
  price: 0,
  deptId: '',
  taxType: DEFAULT_TAX_FREE_ID,
  isTaxIncluded: false,
  allowQuantityChange: true,
  allowDiscount: true,
  allowCashlessDiscount: true,
  isConsignment: false,
  consignorId: '',
})

const deptNameById = (deptId: string | null) =>
  departments.value.find(d => d.id === deptId)?.name ?? '未設定'

const consignorNameById = (consignorId?: string | null) =>
  consignors.value.find(c => c.id === consignorId)?.circleName ?? ''

const taxTypeLabel = (taxType: string | null) => {
  if (!taxType || taxType === DEFAULT_TAX_FREE_ID) return '非課税'
  const found = taxRates.value.find(t => t.id === taxType)
  if (found) return `${found.name} (${found.taxRate}%)`
  return taxType
}

const resetTaxForm = () => {
  editingTaxId.value = null
  taxForm.name = ''
  taxForm.taxRate = 10
  taxForm.symbol = '標'
  taxForm.isDefault = false
}

const startEditTax = (t: TaxRate) => {
  editingTaxId.value = t.id
  taxForm.name = t.name
  taxForm.taxRate = t.taxRate
  taxForm.symbol = t.symbol
  taxForm.isDefault = t.isDefault
}

const handleSaveTax = async () => {
  if (!taxForm.name.trim()) return
  errorMessage.value = null
  const body = {
    name: taxForm.name.trim(),
    taxRate: Number(taxForm.taxRate) || 0,
    symbol: taxForm.symbol.trim() || '非',
    isDefault: taxForm.isDefault,
  }
  try {
    if (editingTaxId.value) {
      await $fetch(`/api/tax-rates/${editingTaxId.value}`, { method: 'PATCH', body })
    } else {
      await $fetch('/api/tax-rates', { method: 'POST', body })
    }
    resetTaxForm()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '税率の保存に失敗しました。'
  }
}

const handleDeleteTax = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/tax-rates/${id}`, { method: 'DELETE' })
    if (editingTaxId.value === id) resetTaxForm()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '税率の削除に失敗しました。'
  }
}

const filteredItems = computed(() => {
  const kw = searchKeyword.value.trim().toLowerCase()
  return items.value.filter((item) => {
    if (filterDeptId.value === 'none' && item.deptId !== null) return false
    if (filterDeptId.value !== 'all' && filterDeptId.value !== 'none' && item.deptId !== filterDeptId.value) {
      return false
    }
    if (!kw) return true
    return (
      item.name.toLowerCase().includes(kw) ||
      (item.barcodeId?.toLowerCase().includes(kw) ?? false)
    )
  })
})

const resetItemForm = () => {
  editingItemId.value = null
  itemForm.name = ''
  itemForm.barcodeId = ''
  itemForm.price = 0
  itemForm.deptId = ''
  itemForm.taxType = DEFAULT_TAX_FREE_ID
  itemForm.isTaxIncluded = false
  itemForm.allowQuantityChange = true
  itemForm.allowDiscount = true
  itemForm.allowCashlessDiscount = true
  itemForm.isConsignment = false
  itemForm.consignorId = ''
}

const startEditItem = (item: Item) => {
  editingItemId.value = item.id
  itemForm.name = item.name
  itemForm.barcodeId = item.barcodeId ?? ''
  itemForm.price = item.price
  itemForm.deptId = item.deptId ?? ''
  itemForm.taxType = item.taxType || DEFAULT_TAX_FREE_ID
  itemForm.isTaxIncluded = item.isTaxIncluded
  itemForm.allowQuantityChange = item.allowQuantityChange
  itemForm.allowDiscount = item.allowDiscount
  itemForm.allowCashlessDiscount = item.allowCashlessDiscount
  itemForm.isConsignment = Boolean(item.isConsignment)
  itemForm.consignorId = item.consignorId ?? ''
}

const loadAll = async () => {
  try {
    const [deptRes, itemRes, taxRes, consignorRes] = await Promise.all([
      $fetch<{ departments: Department[] }>('/api/departments'),
      $fetch<{ items: Item[] }>('/api/items'),
      $fetch<{ taxRates: TaxRate[] }>('/api/tax-rates').catch(() => ({ taxRates: [] })),
      $fetch<{ consignors: ConsignorOption[] }>('/api/consignors').catch(() => ({ consignors: [] })),
    ])
    departments.value = deptRes.departments
    items.value = itemRes.items
    taxRates.value = taxRes.taxRates
    consignors.value = consignorRes.consignors
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '商品・部門データの取得に失敗しました。'
  }
}

const handleCreateDept = async () => {
  if (!newDeptName.value.trim()) return
  errorMessage.value = null
  try {
    await $fetch('/api/departments', { method: 'POST', body: { name: newDeptName.value.trim() } })
    newDeptName.value = ''
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '部門の作成に失敗しました。'
  }
}

const startEditDept = (dept: Department) => {
  editingDeptId.value = dept.id
  editingDeptName.value = dept.name
}

const cancelEditDept = () => {
  editingDeptId.value = null
  editingDeptName.value = ''
}

const handleUpdateDept = async (id: string) => {
  if (!editingDeptName.value.trim()) return
  errorMessage.value = null
  try {
    await $fetch(`/api/departments/${id}`, {
      method: 'PATCH',
      body: { name: editingDeptName.value.trim() },
    })
    cancelEditDept()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '部門名の更新に失敗しました。'
  }
}

const handleDeleteDept = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/departments/${id}`, { method: 'DELETE' })
    if (editingDeptId.value === id) cancelEditDept()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '部門の削除に失敗しました。'
  }
}

const handleSaveItem = async () => {
  errorMessage.value = null
  if (itemForm.barcodeId.trim().length === 17) {
    errorMessage.value = '17 文字のバーコード ID は特殊用途専用のため登録できません。'
    return
  }
  isSaving.value = true
  try {
    const body = {
      name: itemForm.name.trim(),
      barcodeId: itemForm.barcodeId.trim() || null,
      price: Number(itemForm.price),
      deptId: itemForm.deptId || null,
      taxType: itemForm.taxType.trim() || DEFAULT_TAX_FREE_ID,
      isTaxIncluded: itemForm.isTaxIncluded,
      allowQuantityChange: itemForm.allowQuantityChange,
      allowDiscount: itemForm.allowDiscount,
      allowCashlessDiscount: itemForm.allowCashlessDiscount,
      isConsignment: itemForm.isConsignment,
      consignorId: itemForm.isConsignment ? (itemForm.consignorId || null) : null,
    }
    if (editingItemId.value) {
      await $fetch(`/api/items/${editingItemId.value}`, { method: 'PATCH', body })
    } else {
      await $fetch('/api/items', { method: 'POST', body })
    }
    resetItemForm()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '商品の保存に失敗しました。'
  } finally {
    isSaving.value = false
  }
}

const handleDeleteItem = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/items/${id}`, { method: 'DELETE' })
    if (editingItemId.value === id) resetItemForm()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '商品の削除に失敗しました。'
  }
}

const digitalDlBusyItemId = ref<string | null>(null)
const digitalDlNotice = ref<string | null>(null)

const formatSeq4 = (seq: number) => String(seq).padStart(4, '0')
const formatFileSize = (bytes?: number | null) => {
  if (!bytes) return '0 B'
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.ceil(bytes / 1024)} KB`
}

const handleToggleDigitalDl = async (item: Item, enabled: boolean) => {
  digitalDlBusyItemId.value = item.id
  errorMessage.value = null
  digitalDlNotice.value = null
  try {
    const res = await $fetch<{ item: { digitalDlSeq: number | null; digitalDlEnabled: boolean } }>(
      `/api/items/${item.id}/digital-dl`,
      { method: 'PATCH', body: { digitalDlEnabled: enabled } },
    )
    await loadAll()
    digitalDlNotice.value = enabled
      ? `「${item.name}」の電子版 DL を有効にしました（通番 #${formatSeq4(res.item.digitalDlSeq ?? 0)}）。`
      : `「${item.name}」の電子版 DL を無効にしました（通番は欠番として保持されます）。`
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '電子版 DL 設定の更新に失敗しました。'
  } finally {
    digitalDlBusyItemId.value = null
  }
}

const handleUploadDigitalPdf = async (item: Item, event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  if (file.size > 200 * 1024 * 1024) {
    errorMessage.value = 'PDF ファイルサイズは最大 200MB までです。'
    return
  }

  digitalDlBusyItemId.value = item.id
  errorMessage.value = null
  digitalDlNotice.value = null
  try {
    const formData = new FormData()
    formData.append('file', file)
    const res = await $fetch<{
      item: { digitalDlSeq: number | null; digitalDlPdfFilename: string | null }
      syncError?: string | null
    }>(`/api/items/${item.id}/digital-pdf`, {
      method: 'POST',
      body: formData,
    })
    await loadAll()
    digitalDlNotice.value = res.syncError
      ? `PDF を登録しました（通番 #${formatSeq4(res.item.digitalDlSeq ?? 0)}）。※ Cloudflare 同期注意: ${res.syncError}`
      : `「${item.name}」の電子版 PDF を登録しました（通番 #${formatSeq4(res.item.digitalDlSeq ?? 0)}）。`
  } catch (err: any) {
    errorMessage.value =
      err?.data?.data?.error?.message ||
      err?.data?.error?.message ||
      err?.statusMessage ||
      err?.message ||
      'PDF のアップロードに失敗しました。'
  } finally {
    digitalDlBusyItemId.value = null
  }
}

const handleDeleteDigitalPdf = async (item: Item) => {
  if (!confirm(`「${item.name}」の電子版 PDF を削除して DL を無効化しますか？（採番済みの通番は再利用されません）`)) {
    return
  }
  digitalDlBusyItemId.value = item.id
  errorMessage.value = null
  digitalDlNotice.value = null
  try {
    await $fetch(`/api/items/${item.id}/digital-pdf`, { method: 'DELETE' })
    await loadAll()
    digitalDlNotice.value = `「${item.name}」の電子版 PDF を削除しました。`
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'PDF の削除に失敗しました。'
  } finally {
    digitalDlBusyItemId.value = null
  }
}

onMounted(loadAll)
</script>

<template>
  <div class="space-y-6">
    <div>
      <div class="flex items-center gap-2">
        <h1 class="text-2xl font-bold tracking-tight text-foreground">商品・DEPT 管理</h1>
        <Badge variant="secondary">アカウント共通マスタ</Badge>
      </div>
      <p class="mt-1 text-sm text-muted-foreground">
        全サークル共通で利用する部門（DEPT）および商品マスタを管理します。
      </p>
    </div>

    <Alert v-if="errorMessage" variant="destructive">
      <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
    </Alert>
    <Alert v-if="digitalDlNotice">
      <AlertDescription class="text-xs">{{ digitalDlNotice }}</AlertDescription>
    </Alert>

    <Card>
      <CardHeader>
        <CardTitle class="text-base">DEPT（部門）マスタ</CardTitle>
      </CardHeader>
      <CardContent class="space-y-4">
        <form class="flex gap-2" @submit.prevent="handleCreateDept">
          <Input v-model="newDeptName" placeholder="新しい部門名（例：同人誌、グッズ）" class="max-w-sm" />
          <Button type="submit">部門を追加</Button>
        </form>
        <div class="flex flex-wrap gap-2">
          <div
            v-for="d in departments"
            :key="d.id"
            class="inline-flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-xs"
          >
            <template v-if="editingDeptId === d.id">
              <Input v-model="editingDeptName" class="h-7 w-36 text-xs" @keyup.enter="handleUpdateDept(d.id)" />
              <Button type="button" size="sm" class="h-7 px-2 text-xs" @click="handleUpdateDept(d.id)">保存</Button>
              <Button type="button" variant="outline" size="sm" class="h-7 px-2 text-xs" @click="cancelEditDept">取消</Button>
            </template>
            <template v-else>
              <span class="font-medium">{{ d.name }}</span>
              <button
                type="button"
                class="text-muted-foreground hover:text-primary"
                @click="startEditDept(d)"
              >
                編集
              </button>
              <button
                type="button"
                class="text-muted-foreground hover:text-destructive"
                @click="handleDeleteDept(d.id)"
              >
                ×
              </button>
            </template>
          </div>
          <p v-if="departments.length === 0" class="text-xs text-muted-foreground">
            登録済みの部門はありません。
          </p>
        </div>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle class="text-base">税率マスタ</CardTitle>
      </CardHeader>
      <CardContent class="space-y-4">
        <form class="flex flex-wrap items-end gap-2" @submit.prevent="handleSaveTax">
          <div class="space-y-1">
            <Label class="text-xs">税率名</Label>
            <Input v-model="taxForm.name" placeholder="例：標準税率10%" class="h-9 w-44 text-xs" required />
          </div>
          <div class="space-y-1">
            <Label class="text-xs">税率 (%)</Label>
            <Input v-model.number="taxForm.taxRate" type="number" min="0" max="100" step="0.1" class="h-9 w-24 text-xs" required />
          </div>
          <div class="space-y-1">
            <Label class="text-xs">記号（1文字）</Label>
            <Input v-model="taxForm.symbol" placeholder="例：標" maxlength="1" class="h-9 w-20 text-xs" required />
          </div>
          <label class="flex h-9 items-center gap-1.5 px-2 text-xs">
            <input v-model="taxForm.isDefault" type="checkbox"> デフォルト
          </label>
          <Button type="submit" size="sm">{{ editingTaxId ? '税率を更新' : '税率を追加' }}</Button>
          <Button v-if="editingTaxId" type="button" variant="outline" size="sm" @click="resetTaxForm">取消</Button>
        </form>
        <div class="flex flex-wrap gap-2">
          <div
            v-for="t in taxRates"
            :key="t.id"
            class="inline-flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-xs"
          >
            <span class="font-medium">{{ t.name }} ({{ t.taxRate }}% / {{ t.symbol }})</span>
            <Badge v-if="t.isDefault" variant="secondary" class="text-[10px]">既定</Badge>
            <button type="button" class="text-muted-foreground hover:text-primary" @click="startEditTax(t)">編集</button>
            <button type="button" class="text-muted-foreground hover:text-destructive" @click="handleDeleteTax(t.id)">×</button>
          </div>
          <p v-if="taxRates.length === 0" class="text-xs text-muted-foreground">
            登録済みの税率はありません（未登録時は非課税が適用されます）。
          </p>
        </div>
      </CardContent>
    </Card>

    <div class="grid gap-6 lg:grid-cols-12">
      <Card class="lg:col-span-5">
        <CardHeader>
          <CardTitle class="text-base">
            {{ editingItemId ? '商品を編集' : '商品を新規登録' }}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form class="space-y-3" @submit.prevent="handleSaveItem">
            <div class="space-y-1">
              <Label for="item-name">商品名</Label>
              <Input id="item-name" v-model="itemForm.name" placeholder="例：C109 新刊" required />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1">
                <Label for="item-price">単価（円）</Label>
                <Input id="item-price" v-model.number="itemForm.price" type="number" min="0" required />
              </div>
              <div class="space-y-1">
                <Label for="item-dept">DEPT（部門）</Label>
                <select
                  id="item-dept"
                  v-model="itemForm.deptId"
                  class="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                >
                  <option value="">未設定</option>
                  <option v-for="d in departments" :key="d.id" :value="d.id">{{ d.name }}</option>
                </select>
              </div>
            </div>
            <div class="space-y-1">
              <Label for="item-barcode">バーコード ID（任意）</Label>
              <Input id="item-barcode" v-model="itemForm.barcodeId" placeholder="例：4900000000001" />
            </div>
            <div class="space-y-1">
              <Label for="item-tax-type">税区分</Label>
              <select
                id="item-tax-type"
                v-model="itemForm.taxType"
                class="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
              >
                <option :value="DEFAULT_TAX_FREE_ID">非課税 (0%)</option>
                <option
                  v-for="t in taxRates.filter(tr => tr.id !== DEFAULT_TAX_FREE_ID)"
                  :key="t.id"
                  :value="t.id"
                >
                  {{ t.name }} ({{ t.taxRate }}%)
                </option>
              </select>
            </div>
            <div class="grid grid-cols-2 gap-2 pt-1 text-xs">
              <label class="flex items-center gap-2">
                <input v-model="itemForm.isTaxIncluded" type="checkbox"> 内税
              </label>
              <label class="flex items-center gap-2">
                <input v-model="itemForm.allowQuantityChange" type="checkbox"> 数量変更許可
              </label>
              <label class="flex items-center gap-2">
                <input v-model="itemForm.allowDiscount" type="checkbox"> 値引許可
              </label>
              <label class="flex items-center gap-2">
                <input v-model="itemForm.allowCashlessDiscount" type="checkbox"> キャッシュレス値引対象
              </label>
            </div>
            <div class="space-y-2 rounded-md border bg-muted/30 p-3 text-xs">
              <label class="flex items-center gap-2 font-medium">
                <input v-model="itemForm.isConsignment" type="checkbox"> 委託品（他サークルからの受託販売）
              </label>
              <div v-if="itemForm.isConsignment" class="space-y-1">
                <Label for="item-consignor" class="text-xs">委託元サークル</Label>
                <select
                  id="item-consignor"
                  v-model="itemForm.consignorId"
                  class="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="">未選択</option>
                  <option v-for="c in consignors" :key="c.id" :value="c.id">
                    {{ c.circleName }}{{ c.representativeName ? `（${c.representativeName}）` : '' }}
                  </option>
                </select>
              </div>
            </div>
            <div class="flex gap-2 pt-2">
              <Button type="submit" class="flex-1" :disabled="isSaving">
                {{ editingItemId ? '更新する' : '登録する' }}
              </Button>
              <Button v-if="editingItemId" type="button" variant="outline" @click="resetItemForm">
                キャンセル
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card class="lg:col-span-7">
        <CardHeader class="space-y-3">
          <CardTitle class="text-base">
            登録済み商品一覧（{{ filteredItems.length }} / {{ items.length }} 件）
          </CardTitle>
          <div class="flex flex-wrap gap-2">
            <Input
              v-model="searchKeyword"
              placeholder="商品名・バーコードで検索..."
              class="h-8 max-w-xs text-xs"
            />
            <select
              v-model="filterDeptId"
              class="flex h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">すべての DEPT</option>
              <option value="none">DEPT 未設定</option>
              <option v-for="d in departments" :key="d.id" :value="d.id">{{ d.name }}</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          <p v-if="filteredItems.length === 0" class="text-sm text-muted-foreground">
            条件に一致する商品はありません。
          </p>
          <div v-else class="divide-y">
            <div
              v-for="item in filteredItems"
              :key="item.id"
              class="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-medium">{{ item.name }}</span>
                  <Badge variant="outline">¥{{ item.price.toLocaleString() }}</Badge>
                  <Badge variant="secondary">{{ deptNameById(item.deptId) }}</Badge>
                  <Badge variant="outline">{{ taxTypeLabel(item.taxType) }}</Badge>
                  <Badge v-if="item.isConsignment" variant="secondary">
                    委託{{ consignorNameById(item.consignorId) ? `: ${consignorNameById(item.consignorId)}` : '' }}
                  </Badge>
                  <Badge v-if="item.digitalDlSeq != null" :variant="item.digitalDlEnabled ? 'default' : 'outline'">
                    電子版 #{{ formatSeq4(item.digitalDlSeq) }}{{ item.digitalDlEnabled ? '' : ' (停止中)' }}
                  </Badge>
                </div>
                <p class="mt-1 font-mono text-xs text-muted-foreground">
                  JAN/バーコード: {{ item.barcodeId || '未設定' }}
                  / {{ item.isTaxIncluded ? '内税' : '外税' }}
                  / 数量変更:{{ item.allowQuantityChange ? '可' : '不可' }}
                  / 値引:{{ item.allowDiscount ? '可' : '不可' }}
                </p>
                <div class="mt-2 flex flex-wrap items-center gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs">
                  <label class="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                    <input
                      type="checkbox"
                      :checked="Boolean(item.digitalDlEnabled)"
                      :disabled="digitalDlBusyItemId === item.id"
                      @change="handleToggleDigitalDl(item, ($event.target as HTMLInputElement).checked)"
                    >
                    電子版 DL 有効
                  </label>
                  <label
                    class="inline-flex cursor-pointer items-center rounded border bg-background px-2 py-0.5 text-[11px] font-medium hover:bg-muted"
                  >
                    {{ digitalDlBusyItemId === item.id ? '処理中...' : (item.digitalDlPdfFilename ? 'PDF 差替' : 'PDF 登録 (最大200MB)') }}
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      class="hidden"
                      :disabled="digitalDlBusyItemId === item.id"
                      @change="handleUploadDigitalPdf(item, $event)"
                    >
                  </label>
                  <template v-if="item.digitalDlPdfFilename">
                    <span class="text-[11px] text-muted-foreground">
                      {{ item.digitalDlPdfFilename }} ({{ formatFileSize(item.digitalDlPdfSize) }})
                      {{ item.digitalDlR2Synced ? '・R2同期済' : '・R2未同期' }}
                    </span>
                    <button
                      type="button"
                      class="text-[11px] text-destructive underline"
                      :disabled="digitalDlBusyItemId === item.id"
                      @click="handleDeleteDigitalPdf(item)"
                    >
                      PDF削除
                    </button>
                  </template>
                </div>
              </div>
              <div class="flex gap-2">
                <Button variant="outline" size="sm" @click="startEditItem(item)">編集</Button>
                <Button variant="destructive" size="sm" @click="handleDeleteItem(item.id)">削除</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
