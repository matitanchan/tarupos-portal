<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { argbIntToHex, hexToArgbInt } from '~/utils/argbColor'

interface Store { id: string; storeName: string }
interface Item { id: string; name: string; price: number }
interface MenuKey { id: string; menuName: string; menuColor: number; weight: number }
interface MenuKeyItem { id: string; menuId: string; itemId: string; keyName: string; keyColor: number; weight: number }

const { selectedStoreId, refreshLiveStores } = usePortalSession()
const items = ref<Item[]>([])
const menuKeys = ref<MenuKey[]>([])
const menuKeyItems = ref<MenuKeyItem[]>([])
const errorMessage = ref<string | null>(null)

const editingMenuKeyId = ref<string | null>(null)
const keyForm = reactive({ menuName: '', menuColorHex: '#334155', weight: 100 })

const editingMenuKeyItemId = ref<string | null>(null)
const editingMenuKeyItemOriginMenuId = ref<string>('')
const itemForm = reactive({ menuId: '', itemId: '', keyName: '', keyColorHex: '#0f172a', weight: 100 })

const itemById = (itemId: string) => items.value.find(i => i.id === itemId)

const sortedMenuKeys = computed(() =>
  [...menuKeys.value].sort((a, b) => a.weight - b.weight),
)

const itemsForMenu = (menuId: string) =>
  menuKeyItems.value
    .filter(mki => mki.menuId === menuId)
    .sort((a, b) => a.weight - b.weight)

const resetKeyForm = () => {
  editingMenuKeyId.value = null
  keyForm.menuName = ''
  keyForm.menuColorHex = '#334155'
  keyForm.weight = 100
}

const startEditMenuKey = (mk: MenuKey) => {
  editingMenuKeyId.value = mk.id
  keyForm.menuName = mk.menuName
  keyForm.menuColorHex = argbIntToHex(mk.menuColor)
  keyForm.weight = mk.weight
}

const resetItemForm = () => {
  editingMenuKeyItemId.value = null
  editingMenuKeyItemOriginMenuId.value = ''
  itemForm.keyName = ''
  itemForm.keyColorHex = '#0f172a'
  itemForm.weight = 100
}

const startEditMenuKeyItem = (mki: MenuKeyItem) => {
  editingMenuKeyItemId.value = mki.id
  editingMenuKeyItemOriginMenuId.value = mki.menuId
  itemForm.menuId = mki.menuId
  itemForm.itemId = mki.itemId
  itemForm.keyName = mki.keyName
  itemForm.keyColorHex = argbIntToHex(mki.keyColor)
  itemForm.weight = mki.weight
}

const loadStoreMenuKeys = async () => {
  if (!selectedStoreId.value || selectedStoreId.value === 'all') {
    menuKeys.value = []
    menuKeyItems.value = []
    return
  }
  try {
    const res = await $fetch<{ menuKeys: MenuKey[]; menuKeyItems: MenuKeyItem[] }>(
      `/api/stores/${selectedStoreId.value}/menu-keys`,
    )
    menuKeys.value = res.menuKeys
    menuKeyItems.value = res.menuKeyItems
    if (!itemForm.menuId && menuKeys.value[0]) {
      itemForm.menuId = menuKeys.value[0].id
    }
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'メニューキーの取得に失敗しました。'
  }
}

const handleSaveMenuKey = async () => {
  if (!selectedStoreId.value) return
  errorMessage.value = null
  const body = {
    menuName: keyForm.menuName.trim(),
    menuColor: hexToArgbInt(keyForm.menuColorHex),
    weight: Number(keyForm.weight) || 0,
  }
  try {
    if (editingMenuKeyId.value) {
      await $fetch(`/api/stores/${selectedStoreId.value}/menu-keys/${editingMenuKeyId.value}`, {
        method: 'PATCH',
        body,
      })
    } else {
      await $fetch(`/api/stores/${selectedStoreId.value}/menu-keys`, {
        method: 'POST',
        body,
      })
    }
    resetKeyForm()
    await loadStoreMenuKeys()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'メニュータブの保存に失敗しました。'
  }
}

const handleDeleteMenuKey = async (menuKeyId: string) => {
  try {
    await $fetch(`/api/stores/${selectedStoreId.value}/menu-keys/${menuKeyId}`, { method: 'DELETE' })
    if (editingMenuKeyId.value === menuKeyId) resetKeyForm()
    await loadStoreMenuKeys()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'メニュータブの削除に失敗しました。'
  }
}

const handleSaveMenuKeyItem = async () => {
  if (!selectedStoreId.value || !itemForm.menuId) return
  errorMessage.value = null
  const body = {
    itemId: itemForm.itemId,
    keyName: itemForm.keyName.trim(),
    keyColor: hexToArgbInt(itemForm.keyColorHex),
    weight: Number(itemForm.weight) || 0,
  }
  try {
    if (editingMenuKeyItemId.value) {
      const targetMenuId = editingMenuKeyItemOriginMenuId.value || itemForm.menuId
      await $fetch(
        `/api/stores/${selectedStoreId.value}/menu-keys/${targetMenuId}/items/${editingMenuKeyItemId.value}`,
        { method: 'PATCH', body },
      )
    } else {
      await $fetch(`/api/stores/${selectedStoreId.value}/menu-keys/${itemForm.menuId}/items`, {
        method: 'POST',
        body,
      })
    }
    resetItemForm()
    await loadStoreMenuKeys()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'メニューキー項目の保存に失敗しました。'
  }
}

const handleDeleteMenuKeyItem = async (menuId: string, itemId: string) => {
  try {
    await $fetch(`/api/stores/${selectedStoreId.value}/menu-keys/${menuId}/items/${itemId}`, {
      method: 'DELETE',
    })
    if (editingMenuKeyItemId.value === itemId) resetItemForm()
    await loadStoreMenuKeys()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'メニューキー項目の削除に失敗しました。'
  }
}

watch(
  selectedStoreId,
  () => {
    resetKeyForm()
    resetItemForm()
    loadStoreMenuKeys()
  },
  { immediate: true },
)

onMounted(async () => {
  await refreshLiveStores()
  const iRes = await $fetch<{ items: Item[] }>('/api/items')
  items.value = iRes.items
  if (items.value[0]) itemForm.itemId = items.value[0].id
  if (selectedStoreId.value) await loadStoreMenuKeys()
})
</script>

<template>
  <div class="space-y-6">
    <div>
      <div class="flex items-center gap-2">
        <h1 class="text-2xl font-bold tracking-tight text-foreground">メニューキー配置</h1>
        <Badge>サークル別マスタ</Badge>
      </div>
      <p class="mt-1 text-sm text-muted-foreground">
        選択中サークルのレジ画面メニュータブと商品ボタン配置・表示順を管理します。
      </p>
    </div>

    <Alert v-if="errorMessage" variant="destructive">
      <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
    </Alert>

    <Card v-if="!selectedStoreId || selectedStoreId === 'all'">
      <CardContent class="py-10 text-center text-sm text-muted-foreground">
        メニューキー配置はサークルごとの設定です。上部のサークル切替から個別のサークルを選択してください。
      </CardContent>
    </Card>

    <template v-else>
    <div class="grid gap-6 lg:grid-cols-2">
      <!-- メニュータブフォーム -->
      <Card>
        <CardHeader>
          <CardTitle class="text-base">
            {{ editingMenuKeyId ? 'メニュータブを編集' : 'メニュータブを追加' }}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form class="space-y-3" @submit.prevent="handleSaveMenuKey">
            <div class="grid grid-cols-12 gap-2">
              <div class="col-span-7 space-y-1">
                <Label>タブ名</Label>
                <Input v-model="keyForm.menuName" placeholder="例：新刊" required />
              </div>
              <div class="col-span-3 space-y-1">
                <Label>表示順</Label>
                <Input v-model.number="keyForm.weight" type="number" min="0" max="9999" required />
              </div>
              <div class="col-span-2 space-y-1">
                <Label>色</Label>
                <input v-model="keyForm.menuColorHex" type="color" class="h-9 w-full rounded border">
              </div>
            </div>
            <div class="flex gap-2">
              <Button type="submit" class="flex-1">
                {{ editingMenuKeyId ? 'タブを更新' : 'タブを追加' }}
              </Button>
              <Button v-if="editingMenuKeyId" type="button" variant="outline" @click="resetKeyForm">
                キャンセル
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <!-- メニューキー項目フォーム -->
      <Card>
        <CardHeader>
          <CardTitle class="text-base">
            {{ editingMenuKeyItemId ? 'メニューキー項目を編集' : 'メニューキー項目を追加' }}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form class="space-y-3" @submit.prevent="handleSaveMenuKeyItem">
            <div class="grid grid-cols-2 gap-2">
              <div class="space-y-1">
                <Label>所属タブ</Label>
                <select
                  v-model="itemForm.menuId"
                  :disabled="Boolean(editingMenuKeyItemId)"
                  class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-60"
                  required
                >
                  <option v-for="mk in sortedMenuKeys" :key="mk.id" :value="mk.id">{{ mk.menuName }}</option>
                </select>
              </div>
              <div class="space-y-1">
                <Label>紐づけ商品</Label>
                <select
                  v-model="itemForm.itemId"
                  class="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  required
                >
                  <option v-for="it in items" :key="it.id" :value="it.id">{{ it.name }} (¥{{ it.price }})</option>
                </select>
              </div>
            </div>
            <div class="grid grid-cols-12 gap-2">
              <div class="col-span-7 space-y-1">
                <Label>ボタン表示名</Label>
                <Input v-model="itemForm.keyName" placeholder="ボタン表示名" required />
              </div>
              <div class="col-span-3 space-y-1">
                <Label>表示順</Label>
                <Input v-model.number="itemForm.weight" type="number" min="0" max="9999" required />
              </div>
              <div class="col-span-2 space-y-1">
                <Label>色</Label>
                <input v-model="itemForm.keyColorHex" type="color" class="h-9 w-full rounded border">
              </div>
            </div>
            <div class="flex gap-2">
              <Button type="submit" class="flex-1" :disabled="menuKeys.length === 0 || items.length === 0">
                {{ editingMenuKeyItemId ? '項目を更新' : '項目を追加' }}
              </Button>
              <Button v-if="editingMenuKeyItemId" type="button" variant="outline" @click="resetItemForm">
                キャンセル
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>

    <!-- タブ別階層一覧 -->
    <div class="space-y-4">
      <p v-if="sortedMenuKeys.length === 0" class="text-sm text-muted-foreground">
        登録済みのメニュータブはまだありません。
      </p>
      <Card v-for="mk in sortedMenuKeys" :key="mk.id">
        <CardHeader class="flex flex-row items-center justify-between space-y-0 pb-3">
          <div class="flex items-center gap-2">
            <span class="h-4 w-4 rounded-full border" :style="{ backgroundColor: argbIntToHex(mk.menuColor) }" />
            <CardTitle class="text-base">{{ mk.menuName }}</CardTitle>
            <Badge variant="outline">表示順: {{ mk.weight }}</Badge>
          </div>
          <div class="flex gap-2">
            <Button variant="outline" size="sm" @click="startEditMenuKey(mk)">タブ編集</Button>
            <Button variant="destructive" size="sm" @click="handleDeleteMenuKey(mk.id)">タブ削除</Button>
          </div>
        </CardHeader>
        <CardContent>
          <p v-if="itemsForMenu(mk.id).length === 0" class="text-xs text-muted-foreground">
            このタブに登録されたメニューキーはまだありません。
          </p>
          <div v-else class="divide-y">
            <div
              v-for="mki in itemsForMenu(mk.id)"
              :key="mki.id"
              class="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <div class="flex items-center gap-2">
                <span class="h-4 w-4 rounded border" :style="{ backgroundColor: argbIntToHex(mki.keyColor) }" />
                <span class="text-sm font-medium">{{ mki.keyName }}</span>
                <Badge variant="secondary">
                  {{ itemById(mki.itemId) ? `${itemById(mki.itemId)!.name} (¥${itemById(mki.itemId)!.price.toLocaleString()})` : '商品不明' }}
                </Badge>
                <Badge variant="outline">順: {{ mki.weight }}</Badge>
              </div>
              <div class="flex gap-2">
                <Button variant="outline" size="sm" @click="startEditMenuKeyItem(mki)">編集</Button>
                <Button variant="destructive" size="sm" @click="handleDeleteMenuKeyItem(mki.menuId, mki.id)">削除</Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
    </template>
  </div>
</template>
