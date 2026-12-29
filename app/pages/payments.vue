<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { argbIntToHex, hexToArgbInt } from '~/utils/argbColor'
import {
  DEFAULT_CASH_PAYMENT_GROUP_ID,
  PAYMENT_LINK_TYPE_OPTIONS,
  PAYMENT_METHOD_TYPE_OPTIONS,
  getPaymentLinkTypeLabel,
  getPaymentMethodTypeLabel,
  validatePaymentIconFile,
} from '~/utils/masterFormHelpers'

interface PaymentGroup {
  id: string
  name: string
  color: number
  weight?: number
  isActive: boolean
  allowCashlessDiscount: boolean
  iconImageSha256: string | null
}

interface PaymentMethod {
  id: string
  groupId: string
  name: string
  methodType: string
  linkType: string
  canIssueInvoice: boolean
  canDelete: boolean
  canUseSelfRegister: boolean
  minAmount: number
  weight?: number
  isActive: boolean
  walletAddress: string | null
  contractAddress: string | null
  chainId: number | null
  tokenDecimals: number | null
  iconImageSha256: string | null
}

const groups = ref<PaymentGroup[]>([])
const methods = ref<PaymentMethod[]>([])
const errorMessage = ref<string | null>(null)
const draggingGroupId = ref<string | null>(null)
const dragOverGroupId = ref<string | null>(null)
const draggingMethodId = ref<string | null>(null)
const dragOverMethodId = ref<string | null>(null)

const editingGroupId = ref<string | null>(null)
const groupIconInputRef = ref<HTMLInputElement | null>(null)
const selectedGroupIconFile = ref<File | null>(null)
const groupIconPreviewUrl = ref<string | null>(null)
const removeExistingGroupIcon = ref(false)
const groupForm = reactive({
  name: '',
  colorHex: '#1e88e5',
  isActive: true,
  allowCashlessDiscount: true,
})

const editingMethodId = ref<string | null>(null)
const methodIconInputRef = ref<HTMLInputElement | null>(null)
const selectedMethodIconFile = ref<File | null>(null)
const methodIconPreviewUrl = ref<string | null>(null)
const removeExistingMethodIcon = ref(false)
const methodForm = reactive({
  groupId: '',
  name: '',
  methodType: 'credit',
  linkType: 'none',
  minAmount: 0,
  canIssueInvoice: true,
  canDelete: true,
  canUseSelfRegister: true,
  isActive: true,
  walletAddress: '',
  contractAddress: '',
  chainId: '' as string | number,
  tokenDecimals: 18 as string | number,
})

const isEditingCashGroup = computed(() => {
  if (editingGroupId.value === DEFAULT_CASH_PAYMENT_GROUP_ID) return true
  return groupForm.name.trim() === '現金'
})

const groupNameById = (groupId: string) =>
  groups.value.find(g => g.id === groupId)?.name ?? '不明'

const filteredMethods = computed(() => {
  if (!methodForm.groupId) return methods.value
  return methods.value.filter(m => m.groupId === methodForm.groupId)
})

const revokeIfBlobUrl = (url: string | null) => {
  if (url && url.startsWith('blob:')) {
    URL.revokeObjectURL(url)
  }
}

const clearGroupIconSelection = (markForRemoval = false) => {
  revokeIfBlobUrl(groupIconPreviewUrl.value)
  selectedGroupIconFile.value = null
  groupIconPreviewUrl.value = null
  removeExistingGroupIcon.value = markForRemoval
  if (groupIconInputRef.value) groupIconInputRef.value.value = ''
}

const clearMethodIconSelection = (markForRemoval = false) => {
  revokeIfBlobUrl(methodIconPreviewUrl.value)
  selectedMethodIconFile.value = null
  methodIconPreviewUrl.value = null
  removeExistingMethodIcon.value = markForRemoval
  if (methodIconInputRef.value) methodIconInputRef.value.value = ''
}

const onGroupIconPicked = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const err = validatePaymentIconFile(file)
  if (err) {
    errorMessage.value = err
    input.value = ''
    return
  }
  errorMessage.value = null
  revokeIfBlobUrl(groupIconPreviewUrl.value)
  selectedGroupIconFile.value = file
  removeExistingGroupIcon.value = false
  groupIconPreviewUrl.value = URL.createObjectURL(file)
}

const onMethodIconPicked = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const err = validatePaymentIconFile(file)
  if (err) {
    errorMessage.value = err
    input.value = ''
    return
  }
  errorMessage.value = null
  revokeIfBlobUrl(methodIconPreviewUrl.value)
  selectedMethodIconFile.value = file
  removeExistingMethodIcon.value = false
  methodIconPreviewUrl.value = URL.createObjectURL(file)
}

const resetGroupForm = () => {
  editingGroupId.value = null
  groupForm.name = ''
  groupForm.colorHex = '#1e88e5'
  groupForm.isActive = true
  groupForm.allowCashlessDiscount = true
  clearGroupIconSelection(false)
}

const startEditGroup = (g: PaymentGroup) => {
  editingGroupId.value = g.id
  groupForm.name = g.name
  groupForm.colorHex = argbIntToHex(g.color)
  groupForm.isActive = g.isActive
  groupForm.allowCashlessDiscount =
    g.id === DEFAULT_CASH_PAYMENT_GROUP_ID || g.name === '現金' ? false : g.allowCashlessDiscount
  clearGroupIconSelection(false)
  if (g.iconImageSha256) {
    groupIconPreviewUrl.value = `/api/payment-groups/${g.id}/icon?v=${g.iconImageSha256}`
  }
}

const resetMethodForm = () => {
  editingMethodId.value = null
  methodForm.name = ''
  methodForm.methodType = 'credit'
  methodForm.linkType = 'none'
  methodForm.minAmount = 0
  methodForm.canIssueInvoice = true
  methodForm.canDelete = true
  methodForm.canUseSelfRegister = true
  methodForm.isActive = true
  methodForm.walletAddress = ''
  methodForm.contractAddress = ''
  methodForm.chainId = ''
  methodForm.tokenDecimals = 18
  clearMethodIconSelection(false)
}

const startEditMethod = (m: PaymentMethod) => {
  editingMethodId.value = m.id
  methodForm.groupId = m.groupId
  methodForm.name = m.name
  methodForm.methodType = m.methodType
  methodForm.linkType = m.linkType
  methodForm.minAmount = m.minAmount
  methodForm.canIssueInvoice = m.canIssueInvoice
  methodForm.canDelete = m.canDelete
  methodForm.canUseSelfRegister = m.canUseSelfRegister
  methodForm.isActive = m.isActive
  methodForm.walletAddress = m.walletAddress ?? ''
  methodForm.contractAddress = m.contractAddress ?? ''
  methodForm.chainId = m.chainId ?? ''
  methodForm.tokenDecimals = m.tokenDecimals ?? 18
  clearMethodIconSelection(false)
  if (m.iconImageSha256) {
    methodIconPreviewUrl.value = `/api/payment-methods/${m.id}/icon?v=${m.iconImageSha256}`
  }
}

const loadAll = async () => {
  try {
    const [gRes, mRes] = await Promise.all([
      $fetch<{ paymentGroups: PaymentGroup[] }>('/api/payment-groups'),
      $fetch<{ paymentMethods: PaymentMethod[] }>('/api/payment-methods'),
    ])
    groups.value = gRes.paymentGroups
    methods.value = mRes.paymentMethods
    if (!groups.value.some(g => g.id === methodForm.groupId)) {
      methodForm.groupId = groups.value[0]?.id ?? ''
    }
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '決済方法の取得に失敗しました。'
  }
}

const handleSaveGroup = async () => {
  errorMessage.value = null
  const body = {
    name: groupForm.name.trim(),
    color: hexToArgbInt(groupForm.colorHex),
    isActive: groupForm.isActive,
    allowCashlessDiscount: isEditingCashGroup.value ? false : groupForm.allowCashlessDiscount,
  }
  try {
    let targetId = editingGroupId.value
    if (targetId) {
      await $fetch(`/api/payment-groups/${targetId}`, { method: 'PATCH', body })
    } else {
      const res = await $fetch<{ paymentGroup: PaymentGroup }>('/api/payment-groups', {
        method: 'POST',
        body,
      })
      targetId = res.paymentGroup.id
    }
    if (selectedGroupIconFile.value && targetId) {
      const formData = new FormData()
      formData.append('file', selectedGroupIconFile.value)
      await $fetch(`/api/payment-groups/${targetId}/icon`, { method: 'POST', body: formData })
    } else if (removeExistingGroupIcon.value && editingGroupId.value) {
      await $fetch(`/api/payment-groups/${editingGroupId.value}/icon`, { method: 'DELETE' })
    }
    resetGroupForm()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '決済グループの保存に失敗しました。'
  }
}

const handleDeleteGroup = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/payment-groups/${id}`, { method: 'DELETE' })
    if (editingGroupId.value === id) resetGroupForm()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '決済グループの削除に失敗しました。'
  }
}

const handleSaveMethod = async () => {
  errorMessage.value = null
  const isStable = methodForm.methodType === 'stablecoin'
  const body = {
    groupId: methodForm.groupId,
    name: methodForm.name.trim(),
    methodType: methodForm.methodType,
    linkType: methodForm.linkType,
    minAmount: Number(methodForm.minAmount) || 0,
    canIssueInvoice: methodForm.canIssueInvoice,
    canDelete: methodForm.canDelete,
    canUseSelfRegister: methodForm.canUseSelfRegister,
    isActive: methodForm.isActive,
    walletAddress: isStable ? (methodForm.walletAddress.trim() || null) : null,
    contractAddress: isStable ? (methodForm.contractAddress.trim() || null) : null,
    chainId: isStable && methodForm.chainId !== '' ? Number(methodForm.chainId) : null,
    tokenDecimals: isStable && methodForm.tokenDecimals !== '' ? Number(methodForm.tokenDecimals) : null,
  }
  try {
    let targetId = editingMethodId.value
    if (targetId) {
      await $fetch(`/api/payment-methods/${targetId}`, { method: 'PATCH', body })
    } else {
      const res = await $fetch<{ paymentMethod: PaymentMethod }>('/api/payment-methods', {
        method: 'POST',
        body,
      })
      targetId = res.paymentMethod.id
    }
    if (selectedMethodIconFile.value && targetId) {
      const formData = new FormData()
      formData.append('file', selectedMethodIconFile.value)
      await $fetch(`/api/payment-methods/${targetId}/icon`, { method: 'POST', body: formData })
    } else if (removeExistingMethodIcon.value && editingMethodId.value) {
      await $fetch(`/api/payment-methods/${editingMethodId.value}/icon`, { method: 'DELETE' })
    }
    resetMethodForm()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '決済方法の保存に失敗しました。'
  }
}

const handleDeleteMethod = async (id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/payment-methods/${id}`, { method: 'DELETE' })
    if (editingMethodId.value === id) resetMethodForm()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '決済方法の削除に失敗しました。'
  }
}

const handleUploadIcon = async (target: 'groups' | 'methods', id: string, event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const validationErr = validatePaymentIconFile(file)
  if (validationErr) {
    errorMessage.value = validationErr
    input.value = ''
    return
  }
  errorMessage.value = null
  const formData = new FormData()
  formData.append('file', file)
  try {
    await $fetch(`/api/payment-${target}/${id}/icon`, { method: 'POST', body: formData })
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'アイコン画像のアップロードに失敗しました。'
  } finally {
    input.value = ''
  }
}

const handleDeleteIcon = async (target: 'groups' | 'methods', id: string) => {
  errorMessage.value = null
  try {
    await $fetch(`/api/payment-${target}/${id}/icon`, { method: 'DELETE' })
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'アイコン画像の削除に失敗しました。'
  }
}

const onGroupDragStart = (groupId: string) => {
  draggingGroupId.value = groupId
}

const onGroupDragOver = (groupId: string) => {
  if (draggingGroupId.value && draggingGroupId.value !== groupId) {
    dragOverGroupId.value = groupId
  }
}

const onGroupDrop = async (targetGroupId: string) => {
  const sourceId = draggingGroupId.value
  draggingGroupId.value = null
  dragOverGroupId.value = null
  if (!sourceId || sourceId === targetGroupId) return

  const next = [...groups.value]
  const fromIdx = next.findIndex(g => g.id === sourceId)
  const toIdx = next.findIndex(g => g.id === targetGroupId)
  if (fromIdx < 0 || toIdx < 0) return
  const [moved] = next.splice(fromIdx, 1)
  next.splice(toIdx, 0, moved!)
  groups.value = next

  try {
    const res = await $fetch<{ paymentGroups: PaymentGroup[] }>('/api/payment-groups/reorder', {
      method: 'PUT',
      body: { orderedIds: next.map(g => g.id) },
    })
    groups.value = res.paymentGroups
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '決済グループの並び替え保存に失敗しました。'
    await loadAll()
  }
}

const onMethodDragStart = (methodId: string) => {
  draggingMethodId.value = methodId
}

const onMethodDragOver = (methodId: string) => {
  if (draggingMethodId.value && draggingMethodId.value !== methodId) {
    dragOverMethodId.value = methodId
  }
}

const onMethodDrop = async (targetMethodId: string) => {
  const sourceId = draggingMethodId.value
  draggingMethodId.value = null
  dragOverMethodId.value = null
  if (!sourceId || sourceId === targetMethodId || !methodForm.groupId) return

  const nextFiltered = [...filteredMethods.value]
  const fromIdx = nextFiltered.findIndex(m => m.id === sourceId)
  const toIdx = nextFiltered.findIndex(m => m.id === targetMethodId)
  if (fromIdx < 0 || toIdx < 0) return
  const [moved] = nextFiltered.splice(fromIdx, 1)
  nextFiltered.splice(toIdx, 0, moved!)

  const otherMethods = methods.value.filter(m => m.groupId !== methodForm.groupId)
  methods.value = [...nextFiltered, ...otherMethods]

  try {
    const res = await $fetch<{ paymentMethods: PaymentMethod[] }>('/api/payment-methods/reorder', {
      method: 'PUT',
      body: {
        groupId: methodForm.groupId,
        orderedIds: nextFiltered.map(m => m.id),
      },
    })
    methods.value = res.paymentMethods
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '決済方法の並び替え保存に失敗しました。'
    await loadAll()
  }
}

onMounted(loadAll)

onBeforeUnmount(() => {
  revokeIfBlobUrl(groupIconPreviewUrl.value)
  revokeIfBlobUrl(methodIconPreviewUrl.value)
})
</script>

<template>
  <div class="space-y-6">
    <div>
      <div class="flex items-center gap-2">
        <h1 class="text-2xl font-bold tracking-tight text-foreground">決済方法管理</h1>
        <Badge variant="secondary">アカウント共通マスタ</Badge>
      </div>
      <p class="mt-1 text-sm text-muted-foreground">
        決済グループ・決済方法およびアイコン画像を管理します。
      </p>
    </div>

    <Alert v-if="errorMessage" variant="destructive">
      <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
    </Alert>

    <div class="grid gap-6 lg:grid-cols-2">
      <!-- 決済グループ -->
      <Card>
        <CardHeader>
          <CardTitle class="text-base">
            {{ editingGroupId ? '決済グループを編集' : '決済グループ' }}
          </CardTitle>
        </CardHeader>
        <CardContent class="space-y-4">
          <form class="space-y-3" @submit.prevent="handleSaveGroup">
            <div class="flex gap-2">
              <Input v-model="groupForm.name" placeholder="例：キャッシュレス、現金" required />
              <input v-model="groupForm.colorHex" type="color" class="h-9 w-12 shrink-0 rounded border">
            </div>
            <div class="flex flex-wrap gap-4 text-xs">
              <label class="flex items-center gap-2">
                <input v-model="groupForm.isActive" type="checkbox">
                有効
              </label>
              <label class="flex items-center gap-2">
                <input
                  v-model="groupForm.allowCashlessDiscount"
                  type="checkbox"
                  :disabled="isEditingCashGroup"
                >
                キャッシュレス値引き対象（現金は対象外）
              </label>
            </div>
            <div class="space-y-1.5">
              <Label>アイコン画像（任意・PNG / JPEG / WebP・10MB 以下）</Label>
              <div class="flex items-center gap-3">
                <img
                  v-if="groupIconPreviewUrl"
                  :src="groupIconPreviewUrl"
                  alt="グループアイコンプレビュー"
                  class="h-10 w-10 shrink-0 rounded border object-contain"
                >
                <input
                  ref="groupIconInputRef"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  class="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-xs file:font-medium"
                  @change="onGroupIconPicked"
                >
                <Button
                  v-if="groupIconPreviewUrl"
                  type="button"
                  variant="outline"
                  size="sm"
                  @click="clearGroupIconSelection(Boolean(editingGroupId))"
                >
                  クリア
                </Button>
              </div>
            </div>
            <div class="flex gap-2">
              <Button type="submit" class="flex-1">
                {{ editingGroupId ? 'グループを更新' : 'グループを追加' }}
              </Button>
              <Button v-if="editingGroupId" type="button" variant="outline" @click="resetGroupForm">
                キャンセル
              </Button>
            </div>
          </form>

          <div class="divide-y">
            <p v-if="groups.length > 1" class="pb-1.5 text-[11px] text-muted-foreground">
              行をドラッグ＆ドロップして表示順を変更できます
            </p>
            <div
              v-for="g in groups"
              :key="g.id"
              draggable="true"
              class="flex flex-wrap items-center justify-between gap-2 rounded px-1 py-2.5 transition-colors cursor-grab active:cursor-grabbing"
              :class="dragOverGroupId === g.id ? 'bg-blue-50 ring-1 ring-blue-300' : ''"
              @dragstart="onGroupDragStart(g.id)"
              @dragover.prevent="onGroupDragOver(g.id)"
              @drop.prevent="onGroupDrop(g.id)"
              @dragend="draggingGroupId = null; dragOverGroupId = null"
            >
              <div class="flex items-center gap-2">
                <span class="select-none text-muted-foreground/70 text-sm" title="ドラッグして並び替え">⋮⋮</span>
                <img
                  v-if="g.iconImageSha256"
                  :src="`/api/payment-groups/${g.id}/icon?v=${g.iconImageSha256}`"
                  alt=""
                  class="h-7 w-7 rounded border object-contain"
                >
                <span
                  v-else
                  class="inline-block h-5 w-5 rounded-full border"
                  :style="{ backgroundColor: argbIntToHex(g.color) }"
                />
                <div>
                  <div class="flex items-center gap-1.5">
                    <span class="text-sm font-medium">{{ g.name }}</span>
                    <Badge v-if="!g.isActive" variant="outline">無効</Badge>
                    <Badge v-if="g.allowCashlessDiscount" variant="secondary">値引対象</Badge>
                  </div>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <label class="cursor-pointer text-xs text-primary underline">
                  アイコン設定
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    class="hidden"
                    @change="handleUploadIcon('groups', g.id, $event)"
                  >
                </label>
                <button
                  v-if="g.iconImageSha256"
                  type="button"
                  class="text-xs text-destructive underline"
                  @click="handleDeleteIcon('groups', g.id)"
                >
                  画像削除
                </button>
                <Button variant="outline" size="sm" @click="startEditGroup(g)">編集</Button>
                <Button variant="destructive" size="sm" @click="handleDeleteGroup(g.id)">削除</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <!-- 決済方法 -->
      <Card>
        <CardHeader>
          <CardTitle class="text-base">
            {{ editingMethodId ? '決済方法を編集' : '決済方法' }}
          </CardTitle>
        </CardHeader>
        <CardContent class="space-y-4">
          <form class="space-y-3" @submit.prevent="handleSaveMethod">
            <div class="grid grid-cols-2 gap-2">
              <div class="space-y-1">
                <Label>所属グループ</Label>
                <select
                  v-model="methodForm.groupId"
                  class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  required
                >
                  <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.name }}</option>
                </select>
              </div>
              <div class="space-y-1">
                <Label>決済方法名</Label>
                <Input v-model="methodForm.name" placeholder="例：クレジットカード" required />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <div class="space-y-1">
                <Label>種別</Label>
                <select
                  v-model="methodForm.methodType"
                  class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option v-for="opt in PAYMENT_METHOD_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                    {{ opt.label }}
                  </option>
                </select>
              </div>
              <div class="space-y-1">
                <Label>連動設定</Label>
                <select
                  v-model="methodForm.linkType"
                  class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option v-for="opt in PAYMENT_LINK_TYPE_OPTIONS" :key="opt.value" :value="opt.value">
                    {{ opt.label }}
                  </option>
                </select>
              </div>
            </div>

            <div class="space-y-1">
              <Label>下限金額（円 / 0 で制限なし）</Label>
              <Input v-model.number="methodForm.minAmount" type="number" min="0" max="10000000" />
            </div>

            <div v-if="methodForm.methodType === 'stablecoin'" class="space-y-2 rounded-md border bg-muted/30 p-3">
              <div class="grid grid-cols-2 gap-2">
                <div class="space-y-1">
                  <Label>受け取りウォレットアドレス</Label>
                  <Input v-model="methodForm.walletAddress" placeholder="0x..." required />
                </div>
                <div class="space-y-1">
                  <Label>コントラクトアドレス</Label>
                  <Input v-model="methodForm.contractAddress" placeholder="0x..." required />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div class="space-y-1">
                  <Label>Chain ID</Label>
                  <Input v-model="methodForm.chainId" type="number" min="1" step="1" placeholder="例: 137 (Polygon)" required />
                </div>
                <div class="space-y-1">
                  <Label>小数桁数 (Decimals)</Label>
                  <Input v-model="methodForm.tokenDecimals" type="number" min="0" max="36" step="1" placeholder="例: 18" required />
                </div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2 pt-1 text-xs">
              <label class="flex items-center gap-2">
                <input v-model="methodForm.canIssueInvoice" type="checkbox"> インボイス発行可
              </label>
              <label class="flex items-center gap-2">
                <input v-model="methodForm.canDelete" type="checkbox"> 取消・削除許可
              </label>
              <label class="flex items-center gap-2">
                <input v-model="methodForm.canUseSelfRegister" type="checkbox"> セルフレジ利用可
              </label>
              <label class="flex items-center gap-2">
                <input v-model="methodForm.isActive" type="checkbox"> 有効
              </label>
            </div>

            <div class="space-y-1.5">
              <Label>アイコン画像（任意・PNG / JPEG / WebP・10MB 以下）</Label>
              <div class="flex items-center gap-3">
                <img
                  v-if="methodIconPreviewUrl"
                  :src="methodIconPreviewUrl"
                  alt="決済方法アイコンプレビュー"
                  class="h-10 w-10 shrink-0 rounded border object-contain"
                >
                <input
                  ref="methodIconInputRef"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  class="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-xs file:font-medium"
                  @change="onMethodIconPicked"
                >
                <Button
                  v-if="methodIconPreviewUrl"
                  type="button"
                  variant="outline"
                  size="sm"
                  @click="clearMethodIconSelection(Boolean(editingMethodId))"
                >
                  クリア
                </Button>
              </div>
            </div>

            <div class="flex gap-2">
              <Button type="submit" class="flex-1" :disabled="groups.length === 0">
                {{ editingMethodId ? '決済方法を更新' : '決済方法を追加' }}
              </Button>
              <Button v-if="editingMethodId" type="button" variant="outline" @click="resetMethodForm">
                キャンセル
              </Button>
            </div>
          </form>

          <div v-if="methodForm.groupId" class="flex items-center justify-between border-t pt-3">
            <p class="text-xs font-semibold text-muted-foreground">
              「{{ groupNameById(methodForm.groupId) }}」の決済方法（{{ filteredMethods.length }} 件）
            </p>
          </div>

          <div v-if="filteredMethods.length === 0" class="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">
            このグループにはまだ決済方法が登録されていません。
          </div>

          <div v-else class="divide-y">
            <p v-if="filteredMethods.length > 1" class="pb-1.5 text-[11px] text-muted-foreground">
              行をドラッグ＆ドロップして表示順を変更できます
            </p>
            <div
              v-for="m in filteredMethods"
              :key="m.id"
              draggable="true"
              class="flex flex-wrap items-center justify-between gap-2 rounded px-1 py-2.5 transition-colors cursor-grab active:cursor-grabbing"
              :class="dragOverMethodId === m.id ? 'bg-blue-50 ring-1 ring-blue-300' : ''"
              @dragstart="onMethodDragStart(m.id)"
              @dragover.prevent="onMethodDragOver(m.id)"
              @drop.prevent="onMethodDrop(m.id)"
              @dragend="draggingMethodId = null; dragOverMethodId = null"
            >
              <div class="flex items-center gap-2">
                <span class="select-none text-muted-foreground/70 text-sm" title="ドラッグして並び替え">⋮⋮</span>
                <img
                  v-if="m.iconImageSha256"
                  :src="`/api/payment-methods/${m.id}/icon?v=${m.iconImageSha256}`"
                  alt=""
                  class="h-7 w-7 rounded border object-contain"
                >
                <div>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="text-sm font-medium">{{ m.name }}</span>
                    <Badge variant="secondary">{{ groupNameById(m.groupId) }}</Badge>
                    <Badge v-if="!m.isActive" variant="outline">無効</Badge>
                    <Badge v-if="m.minAmount > 0" variant="outline">下限 ¥{{ m.minAmount.toLocaleString() }}</Badge>
                  </div>
                  <p class="text-xs text-muted-foreground">
                    {{ getPaymentMethodTypeLabel(m.methodType) }} / {{ getPaymentLinkTypeLabel(m.linkType) }}
                    <span v-if="m.methodType === 'stablecoin' && m.chainId">
                      / Chain ID: {{ m.chainId }} (小数桁数: {{ m.tokenDecimals ?? 18 }})
                    </span>
                  </p>
                  <p class="text-[11px] text-muted-foreground">
                    インボイス:{{ m.canIssueInvoice ? '可' : '不可' }} /
                    取消:{{ m.canDelete ? '可' : '不可' }} /
                    セルフ:{{ m.canUseSelfRegister ? '可' : '不可' }}
                  </p>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <label class="cursor-pointer text-xs text-primary underline">
                  アイコン設定
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    class="hidden"
                    @change="handleUploadIcon('methods', m.id, $event)"
                  >
                </label>
                <button
                  v-if="m.iconImageSha256"
                  type="button"
                  class="text-xs text-destructive underline"
                  @click="handleDeleteIcon('methods', m.id)"
                >
                  画像削除
                </button>
                <Button variant="outline" size="sm" @click="startEditMethod(m)">編集</Button>
                <Button variant="destructive" size="sm" @click="handleDeleteMethod(m.id)">削除</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
