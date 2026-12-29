<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { getTodayJstDate } from '~/utils/dateTime'

interface ApiStore {
  id: string
  storeName: string
}

interface ApiEvent {
  id: string
  storeId: string
  eventName: string
  eventShopName: string | null
  eventLocation: string | null
  eventDate: string | null
  status: 'scheduled' | 'active' | 'ended'
  version: number
}

const { selectedStoreId, refreshLiveStores } = usePortalSession()
const stores = ref<ApiStore[]>([])
const events = ref<ApiEvent[]>([])
const isLoading = ref(true)
const isSaving = ref(false)
const pageError = ref<string | null>(null)
const showModal = ref(false)
const formError = ref<string | null>(null)

const form = reactive<{
  id?: string
  version?: number
  storeId: string
  eventName: string
  eventShopName: string
  eventLocation: string
  eventDate: string
  status: 'scheduled' | 'active' | 'ended'
}>({
  storeId: '',
  eventName: '',
  eventShopName: '',
  eventLocation: '',
  eventDate: '',
  status: 'scheduled',
})

const storeNameMap = computed(() => {
  const m = new Map<string, string>()
  for (const s of stores.value) m.set(s.id, s.storeName)
  return m
})

const filteredEvents = computed(() =>
  !selectedStoreId.value || selectedStoreId.value === 'all'
    ? events.value
    : events.value.filter(e => e.storeId === selectedStoreId.value),
)

const statusLabel = (s: ApiEvent['status']) => {
  if (s === 'active') return '開催中'
  if (s === 'ended') return '終了'
  return '開催予定'
}

const fetchAll = async () => {
  isLoading.value = true
  pageError.value = null
  try {
    const storeRes = await $fetch<{ stores: ApiStore[] }>('/api/stores')
    stores.value = storeRes.stores

    const eventLists = await Promise.all(
      storeRes.stores.map(s =>
        $fetch<{ events: ApiEvent[] }>(`/api/stores/${s.id}/events`).then(r => r.events),
      ),
    )
    events.value = eventLists.flat()
  } catch (err: any) {
    if (err?.statusCode === 401) {
      await navigateTo('/login?redirect=/events')
      return
    }
    pageError.value = err?.data?.error?.message || err?.message || 'イベント一覧の取得に失敗しました。'
  } finally {
    isLoading.value = false
  }
}

onMounted(async () => {
  await refreshLiveStores()
  await fetchAll()
})

const openCreate = () => {
  form.id = undefined
  form.version = undefined
  form.storeId =
    selectedStoreId.value && selectedStoreId.value !== 'all'
      ? selectedStoreId.value
      : (stores.value[0]?.id ?? '')
  form.eventName = ''
  form.eventShopName = ''
  form.eventLocation = ''
  form.eventDate = getTodayJstDate()
  form.status = 'scheduled'
  formError.value = null
  showModal.value = true
}

const openEdit = (ev: ApiEvent) => {
  form.id = ev.id
  form.version = ev.version
  form.storeId = ev.storeId
  form.eventName = ev.eventName
  form.eventShopName = ev.eventShopName ?? ''
  form.eventLocation = ev.eventLocation ?? ''
  form.eventDate = ev.eventDate ?? ''
  form.status = ev.status
  formError.value = null
  showModal.value = true
}

const submit = async () => {
  if (!form.storeId) {
    formError.value = '対象サークルを選択してください。'
    return
  }
  if (!form.eventName.trim()) {
    formError.value = 'イベント名を入力してください。'
    return
  }
  isSaving.value = true
  formError.value = null
  try {
    if (form.id) {
      await $fetch(`/api/events/${form.id}`, {
        method: 'PATCH',
        body: {
          eventName: form.eventName.trim(),
          eventShopName: form.eventShopName.trim() || null,
          eventLocation: form.eventLocation.trim() || null,
          eventDate: form.eventDate || null,
          status: form.status,
          expectedVersion: form.version,
        },
      })
    } else {
      await $fetch(`/api/stores/${form.storeId}/events`, {
        method: 'POST',
        body: {
          eventName: form.eventName.trim(),
          eventShopName: form.eventShopName.trim() || null,
          eventLocation: form.eventLocation.trim() || null,
          eventDate: form.eventDate || null,
          status: form.status,
        },
      })
    }
    showModal.value = false
    await fetchAll()
  } catch (err: any) {
    formError.value = err?.data?.error?.message || err?.message || '保存に失敗しました。'
  } finally {
    isSaving.value = false
  }
}

const handleDelete = async (ev: ApiEvent) => {
  if (!confirm(`イベント「${ev.eventName}」を削除しますか？`)) return
  try {
    await $fetch(`/api/events/${ev.id}`, { method: 'DELETE' })
    await fetchAll()
  } catch (err: any) {
    pageError.value = err?.data?.error?.message || err?.message || '削除に失敗しました。'
  }
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">イベント管理</h1>
        <p class="mt-1 text-sm text-slate-500">イベントの登録・編集・削除を行います。</p>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          :disabled="stores.length === 0"
          class="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          @click="openCreate"
        >
          + イベントを追加
        </button>
      </div>
    </div>

    <div
      v-if="pageError"
      class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {{ pageError }}
    </div>

    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div v-if="isLoading" class="p-8 text-center text-sm text-slate-500">
        読み込み中...
      </div>
      <div v-else-if="filteredEvents.length === 0" class="p-8 text-center text-sm text-slate-500">
        イベントが登録されていません。
      </div>
      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th class="px-5 py-3 font-medium">イベント名</th>
              <th class="px-4 py-3 font-medium">出店名 / スペース</th>
              <th class="px-4 py-3 font-medium">会場</th>
              <th class="px-4 py-3 font-medium">サークル</th>
              <th class="px-4 py-3 font-medium">開催日</th>
              <th class="px-4 py-3 font-medium">状態</th>
              <th class="px-5 py-3 font-medium text-right">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="ev in filteredEvents" :key="ev.id" class="hover:bg-slate-50/70">
              <td class="px-5 py-3 font-medium text-slate-900">{{ ev.eventName }}</td>
              <td class="px-4 py-3 text-xs text-slate-700">{{ ev.eventShopName || '—' }}</td>
              <td class="px-4 py-3 text-xs text-slate-500">{{ ev.eventLocation || '—' }}</td>
              <td class="px-4 py-3 text-xs text-slate-600">{{ storeNameMap.get(ev.storeId) || '—' }}</td>
              <td class="px-4 py-3 text-xs tabular-nums text-slate-600">{{ ev.eventDate || '—' }}</td>
              <td class="px-4 py-3">
                <StatusBadge
                  :label="statusLabel(ev.status)"
                  :variant="ev.status === 'active' ? 'success' : ev.status === 'scheduled' ? 'info' : 'default'"
                />
              </td>
              <td class="px-5 py-3 text-right">
                <button
                  type="button"
                  class="mr-2 text-xs font-medium text-slate-700 hover:underline"
                  @click="openEdit(ev)"
                >
                  編集
                </button>
                <button
                  type="button"
                  class="text-xs font-medium text-red-600 hover:underline"
                  @click="handleDelete(ev)"
                >
                  削除
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div
      v-if="showModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div class="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div class="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 class="text-lg font-semibold text-slate-900">
            {{ form.id ? 'イベントを編集' : '新規イベントを作成' }}
          </h2>
          <button type="button" class="text-slate-400 hover:text-slate-700" @click="showModal = false">
            ✕
          </button>
        </div>

        <form class="mt-4 space-y-4" @submit.prevent="submit">
          <div v-if="formError" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {{ formError }}
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700">対象サークル</label>
            <select
              v-model="form.storeId"
              :disabled="Boolean(form.id)"
              class="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
            >
              <option v-for="s in stores" :key="s.id" :value="s.id">{{ s.storeName }}</option>
            </select>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700">イベント名 <span class="text-red-500">*</span></label>
            <input
              v-model="form.eventName"
              type="text"
              placeholder="例：コミックマーケット C109"
              class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-slate-700">出店名 / スペース</label>
              <input
                v-model="form.eventShopName"
                type="text"
                placeholder="例：東A-01a"
                class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
            </div>
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-slate-700">会場</label>
              <input
                v-model="form.eventLocation"
                type="text"
                placeholder="例：東京ビッグサイト"
                class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-slate-700">開催日</label>
              <input
                v-model="form.eventDate"
                type="date"
                class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
            </div>
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-slate-700">状態</label>
              <select
                v-model="form.status"
                class="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="scheduled">開催予定</option>
                <option value="active">開催中</option>
                <option value="ended">終了</option>
              </select>
            </div>
          </div>

          <div class="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              class="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
              @click="showModal = false"
            >
              キャンセル
            </button>
            <button
              type="submit"
              :disabled="isSaving"
              class="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
            >
              {{ isSaving ? '保存中...' : '保存する' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
