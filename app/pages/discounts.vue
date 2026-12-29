<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface Store { id: string; storeName: string }
interface Item { id: string; name: string }
interface Dept { id: string; name: string }
interface BundleConditionDraft {
  targetType: 'item' | 'dept'
  targetId: string
  requiredQuantity: number
}
interface BundleRule {
  id: string
  name: string
  discountAmount: number
  isActive: boolean
  items: Array<{ id: string; targetType: 'item' | 'dept'; targetId: string; requiredQuantity: number }>
}

const { selectedStoreId, refreshLiveStores } = usePortalSession()
const items = ref<Item[]>([])
const departments = ref<Dept[]>([])
const bundleRules = ref<BundleRule[]>([])
const errorMessage = ref<string | null>(null)
const savedNotice = ref<string | null>(null)

const cashlessForm = reactive({
  isEnabled: false,
  discountType: 'percent' as 'percent' | 'amount',
  discountValue: 0,
})

const editingRuleId = ref<string | null>(null)
const bundleForm = reactive({
  name: '',
  discountAmount: 100,
  isActive: true,
  conditions: [] as BundleConditionDraft[],
})

const defaultCondition = (): BundleConditionDraft => ({
  targetType: items.value.length > 0 ? 'item' : 'dept',
  targetId: items.value[0]?.id ?? departments.value[0]?.id ?? '',
  requiredQuantity: 1,
})

const resetBundleForm = () => {
  editingRuleId.value = null
  bundleForm.name = ''
  bundleForm.discountAmount = 100
  bundleForm.isActive = true
  bundleForm.conditions = [defaultCondition()]
}

const startEditBundle = (rule: BundleRule) => {
  editingRuleId.value = rule.id
  bundleForm.name = rule.name
  bundleForm.discountAmount = rule.discountAmount
  bundleForm.isActive = rule.isActive
  bundleForm.conditions =
    rule.items.length > 0
      ? rule.items.map(c => ({
          targetType: c.targetType,
          targetId: c.targetId,
          requiredQuantity: c.requiredQuantity,
        }))
      : [defaultCondition()]
}

const addCondition = () => {
  if (bundleForm.conditions.length >= 20) return
  bundleForm.conditions.push(defaultCondition())
}

const removeCondition = (index: number) => {
  if (bundleForm.conditions.length <= 1) return
  bundleForm.conditions.splice(index, 1)
}

const onConditionTargetTypeChange = (cond: BundleConditionDraft) => {
  cond.targetId =
    cond.targetType === 'item' ? (items.value[0]?.id ?? '') : (departments.value[0]?.id ?? '')
}

const targetLabel = (targetType: 'item' | 'dept', targetId: string) => {
  if (targetType === 'item') {
    return items.value.find(i => i.id === targetId)?.name ?? '商品不明'
  }
  return departments.value.find(d => d.id === targetId)?.name ?? 'DEPT不明'
}

const loadStoreDiscounts = async () => {
  if (!selectedStoreId.value || selectedStoreId.value === 'all') {
    bundleRules.value = []
    return
  }
  errorMessage.value = null
  try {
    const [cRes, bRes] = await Promise.all([
      $fetch<{
        cashlessDiscountSetting: { isEnabled: boolean; discountType: 'percent' | 'amount'; discountValue: number }
      }>(`/api/stores/${selectedStoreId.value}/cashless-discount`),
      $fetch<{ bundleDiscountRules: BundleRule[] }>(
        `/api/stores/${selectedStoreId.value}/bundle-discounts`,
      ),
    ])
    cashlessForm.isEnabled = cRes.cashlessDiscountSetting.isEnabled
    cashlessForm.discountType = cRes.cashlessDiscountSetting.discountType
    cashlessForm.discountValue = cRes.cashlessDiscountSetting.discountValue
    bundleRules.value = bRes.bundleDiscountRules
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '割引設定の取得に失敗しました。'
  }
}

const handleSaveCashless = async () => {
  if (!selectedStoreId.value) return
  errorMessage.value = null
  savedNotice.value = null
  try {
    await $fetch(`/api/stores/${selectedStoreId.value}/cashless-discount`, {
      method: 'PUT',
      body: {
        isEnabled: cashlessForm.isEnabled,
        discountType: cashlessForm.discountType,
        discountValue: Number(cashlessForm.discountValue) || 0,
      },
    })
    savedNotice.value = 'キャッシュレス値引き設定を保存しました。'
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'キャッシュレス値引き設定の保存に失敗しました。'
  }
}

const handleSaveBundle = async () => {
  if (!selectedStoreId.value) return
  const validConditions = bundleForm.conditions.filter(c => Boolean(c.targetId))
  if (validConditions.length === 0) {
    errorMessage.value = '構成条件を 1 件以上選択してください。'
    return
  }
  errorMessage.value = null
  const body = {
    name: bundleForm.name.trim(),
    discountAmount: Number(bundleForm.discountAmount),
    isActive: bundleForm.isActive,
    items: validConditions.map(c => ({
      targetType: c.targetType,
      targetId: c.targetId,
      requiredQuantity: Number(c.requiredQuantity) || 1,
    })),
  }
  try {
    if (editingRuleId.value) {
      await $fetch(`/api/stores/${selectedStoreId.value}/bundle-discounts/${editingRuleId.value}`, {
        method: 'PATCH',
        body,
      })
    } else {
      await $fetch(`/api/stores/${selectedStoreId.value}/bundle-discounts`, {
        method: 'POST',
        body,
      })
    }
    resetBundleForm()
    await loadStoreDiscounts()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'バンドル割引の保存に失敗しました。'
  }
}

const handleToggleBundleActive = async (rule: BundleRule) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/stores/${selectedStoreId.value}/bundle-discounts/${rule.id}`, {
      method: 'PATCH',
      body: { isActive: !rule.isActive },
    })
    await loadStoreDiscounts()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '有効状態の切替に失敗しました。'
  }
}

const handleDeleteBundle = async (ruleId: string) => {
  try {
    await $fetch(`/api/stores/${selectedStoreId.value}/bundle-discounts/${ruleId}`, {
      method: 'DELETE',
    })
    if (editingRuleId.value === ruleId) resetBundleForm()
    await loadStoreDiscounts()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'バンドル割引の削除に失敗しました。'
  }
}

watch(
  selectedStoreId,
  () => {
    resetBundleForm()
    loadStoreDiscounts()
  },
  { immediate: true },
)

onMounted(async () => {
  await refreshLiveStores()
  const [iRes, dRes] = await Promise.all([
    $fetch<{ items: Item[] }>('/api/items'),
    $fetch<{ departments: Dept[] }>('/api/departments'),
  ])
  items.value = iRes.items
  departments.value = dRes.departments
  resetBundleForm()
  if (selectedStoreId.value) await loadStoreDiscounts()
})
</script>

<template>
  <div class="space-y-6">
    <div>
      <div class="flex items-center gap-2">
        <h1 class="text-2xl font-bold tracking-tight text-foreground">割引・キャッシュレス値引き</h1>
        <Badge>サークル別マスタ</Badge>
      </div>
      <p class="mt-1 text-sm text-muted-foreground">
        選択中サークルのキャッシュレス値引き設定およびバンドル割引ルールを管理します。
      </p>
    </div>

    <Alert v-if="errorMessage" variant="destructive">
      <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
    </Alert>
    <Alert v-if="savedNotice">
      <AlertDescription class="text-xs">{{ savedNotice }}</AlertDescription>
    </Alert>

    <Card v-if="!selectedStoreId || selectedStoreId === 'all'">
      <CardContent class="py-10 text-center text-sm text-muted-foreground">
        割引・キャッシュレス値引きはサークルごとの設定です。上部のサークル切替から個別のサークルを選択してください。
      </CardContent>
    </Card>

    <div v-else class="grid gap-6 lg:grid-cols-2">
      <!-- キャッシュレス値引き -->
      <Card>
        <CardHeader><CardTitle class="text-base">キャッシュレス値引き設定</CardTitle></CardHeader>
        <CardContent>
          <form class="space-y-4" @submit.prevent="handleSaveCashless">
            <label class="flex items-center gap-2 text-sm">
              <input v-model="cashlessForm.isEnabled" type="checkbox">
              キャッシュレス値引きを有効にする
            </label>
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1">
                <Label>値引種別</Label>
                <select
                  v-model="cashlessForm.discountType"
                  class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="percent">割引率 (%)</option>
                  <option value="amount">定額値引 (円)</option>
                </select>
              </div>
              <div class="space-y-1">
                <Label>値引値</Label>
                <Input
                  v-model.number="cashlessForm.discountValue"
                  type="number"
                  min="0"
                  :max="cashlessForm.discountType === 'percent' ? 100 : 10000000"
                />
              </div>
            </div>
            <Button type="submit">設定を保存</Button>
          </form>
        </CardContent>
      </Card>

      <!-- バンドル割引 -->
      <Card>
        <CardHeader>
          <CardTitle class="text-base">
            {{ editingRuleId ? 'バンドル割引ルールを編集' : 'バンドル割引ルール' }}
          </CardTitle>
        </CardHeader>
        <CardContent class="space-y-4">
          <form class="space-y-3" @submit.prevent="handleSaveBundle">
            <div class="grid grid-cols-2 gap-2">
              <div class="space-y-1">
                <Label>ルール名</Label>
                <Input v-model="bundleForm.name" placeholder="例：2冊セット割" required />
              </div>
              <div class="space-y-1">
                <Label>値引額（円）</Label>
                <Input v-model.number="bundleForm.discountAmount" type="number" min="1" required />
              </div>
            </div>

            <label class="flex items-center gap-2 text-xs">
              <input v-model="bundleForm.isActive" type="checkbox">
              このルールを有効にする
            </label>

            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <Label>構成条件（最大 20 件）</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  :disabled="bundleForm.conditions.length >= 20"
                  @click="addCondition"
                >
                  + 条件を追加
                </Button>
              </div>
              <div
                v-for="(cond, idx) in bundleForm.conditions"
                :key="idx"
                class="grid grid-cols-12 items-center gap-2"
              >
                <select
                  v-model="cond.targetType"
                  class="col-span-3 flex h-9 rounded-md border border-input bg-background px-2 text-xs"
                  @change="onConditionTargetTypeChange(cond)"
                >
                  <option value="item">商品</option>
                  <option value="dept">DEPT</option>
                </select>
                <select
                  v-model="cond.targetId"
                  class="col-span-6 flex h-9 rounded-md border border-input bg-background px-2 text-xs"
                  required
                >
                  <option
                    v-for="opt in cond.targetType === 'item' ? items : departments"
                    :key="opt.id"
                    :value="opt.id"
                  >
                    {{ opt.name }}
                  </option>
                </select>
                <Input
                  v-model.number="cond.requiredQuantity"
                  type="number"
                  min="1"
                  max="999"
                  class="col-span-2 h-9 px-2 text-xs"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  class="col-span-1 h-9 px-1 text-destructive"
                  :disabled="bundleForm.conditions.length <= 1"
                  @click="removeCondition(idx)"
                >
                  ×
                </Button>
              </div>
            </div>

            <div class="flex gap-2">
              <Button type="submit" class="flex-1">
                {{ editingRuleId ? 'ルールを更新' : 'ルールを追加' }}
              </Button>
              <Button v-if="editingRuleId" type="button" variant="outline" @click="resetBundleForm">
                キャンセル
              </Button>
            </div>
          </form>

          <div class="divide-y">
            <div v-for="rule in bundleRules" :key="rule.id" class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="flex items-center gap-2">
                  <span class="text-sm font-medium">{{ rule.name }}</span>
                  <Badge :variant="rule.isActive ? 'default' : 'outline'">
                    {{ rule.isActive ? '有効' : '無効' }}
                  </Badge>
                </div>
                <p class="text-xs text-muted-foreground">
                  値引額: ¥{{ rule.discountAmount.toLocaleString() }}
                </p>
                <div class="mt-1 flex flex-wrap gap-1">
                  <Badge v-for="c in rule.items" :key="c.id" variant="secondary" class="text-[11px]">
                    {{ c.targetType === 'dept' ? '[DEPT]' : '' }}{{ targetLabel(c.targetType, c.targetId) }} × {{ c.requiredQuantity }}
                  </Badge>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <Button variant="outline" size="sm" @click="handleToggleBundleActive(rule)">
                  {{ rule.isActive ? '無効化' : '有効化' }}
                </Button>
                <Button variant="outline" size="sm" @click="startEditBundle(rule)">編集</Button>
                <Button variant="destructive" size="sm" @click="handleDeleteBundle(rule.id)">削除</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
