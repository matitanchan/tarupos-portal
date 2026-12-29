<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'

interface MediaItem {
  id: string
  category: 'media' | 'acceptance' | 'suspended'
  fileName: string
  mimeType: string
  extension: string
  sizeBytes: number
  sha256: string
  sortOrder: number
}

interface CustomerDisplayResponse {
  customerDisplay: {
    slideshowIntervalSeconds: number
    slideshowMuted: boolean
    completionAutoReturnSeconds: number
    version: number
    media: MediaItem[]
    acceptance: MediaItem[]
    suspended: MediaItem[]
  }
}

const { selectedStoreId } = usePortalSession()

const isAllSelected = computed(() => !selectedStoreId.value || selectedStoreId.value === 'all')

const loading = ref(false)
const saving = ref(false)
const uploadingMedia = ref(false)
const uploadingAcceptance = ref(false)
const uploadingSuspended = ref(false)
const errorMessage = ref<string | null>(null)
const noticeMessage = ref<string | null>(null)

const form = reactive({
  slideshowIntervalSeconds: 8,
  slideshowMuted: true,
  completionAutoReturnSeconds: 0,
})

const mediaItems = ref<MediaItem[]>([])
const acceptanceItems = ref<MediaItem[]>([])
const suspendedItems = ref<MediaItem[]>([])

const mediaUrl = (item: MediaItem) =>
  `/api/stores/${selectedStoreId.value}/customer-display/media/${item.id}?v=${item.sha256.slice(0, 8)}`

const formatSize = (bytes: number) => {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

const loadSettings = async () => {
  if (isAllSelected.value) {
    mediaItems.value = []
    acceptanceItems.value = []
    suspendedItems.value = []
    return
  }
  loading.value = true
  errorMessage.value = null
  try {
    const res = await $fetch<CustomerDisplayResponse>(
      `/api/stores/${selectedStoreId.value}/customer-display`,
    )
    const cd = res.customerDisplay
    form.slideshowIntervalSeconds = cd.slideshowIntervalSeconds
    form.slideshowMuted = cd.slideshowMuted
    form.completionAutoReturnSeconds = cd.completionAutoReturnSeconds
    mediaItems.value = cd.media
    acceptanceItems.value = cd.acceptance
    suspendedItems.value = cd.suspended ?? []
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'カスタマーディスプレイ設定の読み込みに失敗しました。'
  } finally {
    loading.value = false
  }
}

const handleSaveSettings = async (overrideOrders?: { mediaOrder?: string[]; acceptanceOrder?: string[] }) => {
  if (isAllSelected.value) return
  saving.value = true
  errorMessage.value = null
  noticeMessage.value = null
  try {
    const res = await $fetch<CustomerDisplayResponse>(
      `/api/stores/${selectedStoreId.value}/customer-display`,
      {
        method: 'PUT',
        body: {
          slideshowIntervalSeconds: Number(form.slideshowIntervalSeconds),
          slideshowMuted: form.slideshowMuted,
          completionAutoReturnSeconds: Number(form.completionAutoReturnSeconds),
          ...(overrideOrders?.mediaOrder ? { mediaOrder: overrideOrders.mediaOrder } : {}),
          ...(overrideOrders?.acceptanceOrder ? { acceptanceOrder: overrideOrders.acceptanceOrder } : {}),
        },
      },
    )
    const cd = res.customerDisplay
    form.slideshowIntervalSeconds = cd.slideshowIntervalSeconds
    form.slideshowMuted = cd.slideshowMuted
    form.completionAutoReturnSeconds = cd.completionAutoReturnSeconds
    mediaItems.value = cd.media
    acceptanceItems.value = cd.acceptance
    suspendedItems.value = cd.suspended ?? []
    noticeMessage.value = 'カスタマーディスプレイ設定を保存しました（POS 端末へ自動同期されます）。'
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '設定の保存に失敗しました。'
  } finally {
    saving.value = false
  }
}

const handleUpload = async (category: 'media' | 'acceptance' | 'suspended', event: Event) => {
  if (isAllSelected.value) return
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  const maxBytes = category === 'media' && file.type === 'video/mp4'
    ? 50 * 1024 * 1024
    : 10 * 1024 * 1024
  if (file.size > maxBytes) {
    errorMessage.value =
      category === 'media' && file.type === 'video/mp4'
        ? '動画ファイルは 50MB 以下にしてください。'
        : '画像ファイルは 10MB 以下にしてください。'
    return
  }

  if (category === 'media') uploadingMedia.value = true
  else if (category === 'acceptance') uploadingAcceptance.value = true
  else uploadingSuspended.value = true
  errorMessage.value = null
  noticeMessage.value = null

  try {
    const fd = new FormData()
    fd.append('category', category)
    fd.append('file', file)
    await $fetch(`/api/stores/${selectedStoreId.value}/customer-display/media`, {
      method: 'POST',
      body: fd,
    })
    await loadSettings()
    noticeMessage.value =
      category === 'media'
        ? '待機メディアをアップロードしました。'
        : category === 'acceptance'
          ? 'アクセプタンス画像をアップロードしました。'
          : '休止中画面の画像を設定しました。'
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || 'アップロードに失敗しました。'
  } finally {
    uploadingMedia.value = false
    uploadingAcceptance.value = false
    uploadingSuspended.value = false
  }
}

const handleDelete = async (item: MediaItem) => {
  if (isAllSelected.value) return
  errorMessage.value = null
  noticeMessage.value = null
  try {
    await $fetch(`/api/stores/${selectedStoreId.value}/customer-display/media/${item.id}`, {
      method: 'DELETE',
    })
    await loadSettings()
    noticeMessage.value = `「${item.fileName}」を削除しました。`
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '削除に失敗しました。'
  }
}

const moveItem = async (category: 'media' | 'acceptance', index: number, delta: -1 | 1) => {
  const list = category === 'media' ? [...mediaItems.value] : [...acceptanceItems.value]
  const nextIndex = index + delta
  if (nextIndex < 0 || nextIndex >= list.length) return
  const [moved] = list.splice(index, 1)
  list.splice(nextIndex, 0, moved!)
  if (category === 'media') {
    mediaItems.value = list
    await handleSaveSettings({ mediaOrder: list.map(i => i.id) })
  } else {
    acceptanceItems.value = list
    await handleSaveSettings({ acceptanceOrder: list.map(i => i.id) })
  }
}

watch(selectedStoreId, () => {
  loadSettings()
})

onMounted(() => {
  loadSettings()
})
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold tracking-tight text-slate-900">カスタマーディスプレイ設定</h1>
      <p class="mt-1 text-sm text-slate-500">
        選択中のサークルごとに、待機画面の画像・動画スライドショーおよび決済選択画面のアクセプタンス画像を設定します。
      </p>
    </div>

    <div
      v-if="isAllSelected"
      class="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
    >
      カスタマーディスプレイ設定はサークルごとの設定です。画面上部のサークル切替から個別のサークルを選択してください。
    </div>

    <template v-else>
      <div v-if="errorMessage" class="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
        {{ errorMessage }}
      </div>
      <div v-if="noticeMessage" class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
        {{ noticeMessage }}
      </div>

      <!-- スライドショー・表示設定 -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <h2 class="text-base font-bold text-slate-900">スライドショー・表示設定</h2>
        <form class="space-y-4" @submit.prevent="handleSaveSettings()">
          <div class="grid gap-4 sm:grid-cols-3">
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">スライド切替間隔（秒 / 2〜120）</label>
              <input
                v-model.number="form.slideshowIntervalSeconds"
                type="number"
                min="2"
                max="120"
                class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums"
              >
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-slate-700">会計完了→待機 自動復帰（秒 / 0で無効）</label>
              <input
                v-model.number="form.completionAutoReturnSeconds"
                type="number"
                min="0"
                max="120"
                class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums"
              >
            </div>
            <label class="flex items-center gap-2 pt-5 text-xs font-medium text-slate-700">
              <input v-model="form.slideshowMuted" type="checkbox" class="h-4 w-4 rounded border-slate-300">
              動画の音声をミュート（消音）にする
            </label>
          </div>
          <button
            type="submit"
            :disabled="saving || loading"
            class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {{ saving ? '保存中...' : '表示設定を保存' }}
          </button>
        </form>
      </section>

      <!-- 待機メディア（画像・動画スライドショー） -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900">
              待機メディア（画像・動画スライドショー）
              <span class="ml-2 text-xs font-normal text-slate-500">{{ mediaItems.length }} / 20 件</span>
            </h2>
            <p class="mt-0.5 text-xs text-slate-500">
              PNG / JPEG / WebP（最大 10MB）または MP4 動画（最大 50MB）をアップロードできます。
            </p>
          </div>
          <label
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
            :class="{ 'pointer-events-none opacity-60': uploadingMedia || mediaItems.length >= 20 }"
          >
            <span>{{ uploadingMedia ? 'アップロード中...' : '+ 画像・動画を追加' }}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,video/mp4"
              class="hidden"
              :disabled="uploadingMedia || mediaItems.length >= 20"
              @change="handleUpload('media', $event)"
            >
          </label>
        </div>

        <div v-if="mediaItems.length === 0" class="rounded-lg border border-dashed border-slate-200 p-8 text-center text-xs text-slate-400">
          待機メディアが登録されていません。
        </div>

        <div v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="(item, idx) in mediaItems"
            :key="item.id"
            class="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 flex flex-col"
          >
            <div class="relative aspect-video bg-slate-900 flex items-center justify-center overflow-hidden">
              <video
                v-if="item.mimeType === 'video/mp4'"
                :src="mediaUrl(item)"
                class="h-full w-full object-contain"
                controls
                muted
                preload="metadata"
              />
              <img
                v-else
                :src="mediaUrl(item)"
                :alt="item.fileName"
                class="h-full w-full object-contain"
              >
              <span class="absolute left-2 top-2 rounded bg-slate-900/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                #{{ idx + 1 }} {{ item.mimeType === 'video/mp4' ? '動画' : '画像' }}
              </span>
            </div>
            <div class="p-3 flex items-center justify-between gap-2 bg-white">
              <div class="min-w-0">
                <p class="truncate text-xs font-medium text-slate-800">{{ item.fileName }}</p>
                <p class="text-[11px] text-slate-400">{{ formatSize(item.sizeBytes) }}</p>
              </div>
              <div class="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  :disabled="idx === 0 || saving"
                  class="rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  title="前へ移動"
                  @click="moveItem('media', idx, -1)"
                >
                  ↑
                </button>
                <button
                  type="button"
                  :disabled="idx === mediaItems.length - 1 || saving"
                  class="rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  title="次へ移動"
                  @click="moveItem('media', idx, 1)"
                >
                  ↓
                </button>
                <button
                  type="button"
                  class="rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                  @click="handleDelete(item)"
                >
                  削除
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- アクセプタンス画像（決済選択画面） -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900">
              アクセプタンス画像（決済選択画面）
              <span class="ml-2 text-xs font-normal text-slate-500">{{ acceptanceItems.length }} / 10 件</span>
            </h2>
            <p class="mt-0.5 text-xs text-slate-500">
              利用可能な決済ブランド一覧などの画像（PNG / JPEG / WebP、最大 10MB）を設定します。
            </p>
          </div>
          <label
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
            :class="{ 'pointer-events-none opacity-60': uploadingAcceptance || acceptanceItems.length >= 10 }"
          >
            <span>{{ uploadingAcceptance ? 'アップロード中...' : '+ アクセプタンス画像を追加' }}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              class="hidden"
              :disabled="uploadingAcceptance || acceptanceItems.length >= 10"
              @change="handleUpload('acceptance', $event)"
            >
          </label>
        </div>

        <div v-if="acceptanceItems.length === 0" class="rounded-lg border border-dashed border-slate-200 p-8 text-center text-xs text-slate-400">
          アクセプタンス画像が登録されていません。
        </div>

        <div v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="(item, idx) in acceptanceItems"
            :key="item.id"
            class="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 flex flex-col"
          >
            <div class="relative aspect-video bg-white flex items-center justify-center overflow-hidden border-b border-slate-100">
              <img
                :src="mediaUrl(item)"
                :alt="item.fileName"
                class="h-full w-full object-contain p-2"
              >
              <span class="absolute left-2 top-2 rounded bg-slate-900/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                #{{ idx + 1 }}
              </span>
            </div>
            <div class="p-3 flex items-center justify-between gap-2 bg-white">
              <div class="min-w-0">
                <p class="truncate text-xs font-medium text-slate-800">{{ item.fileName }}</p>
                <p class="text-[11px] text-slate-400">{{ formatSize(item.sizeBytes) }}</p>
              </div>
              <div class="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  :disabled="idx === 0 || saving"
                  class="rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  title="前へ移動"
                  @click="moveItem('acceptance', idx, -1)"
                >
                  ↑
                </button>
                <button
                  type="button"
                  :disabled="idx === acceptanceItems.length - 1 || saving"
                  class="rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  title="次へ移動"
                  @click="moveItem('acceptance', idx, 1)"
                >
                  ↓
                </button>
                <button
                  type="button"
                  class="rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                  @click="handleDelete(item)"
                >
                  削除
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 休止中画面の画像（任意・1 枚） -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900">
              休止中画面の画像（任意・1 枚）
              <span class="ml-2 text-xs font-normal text-slate-500">{{ suspendedItems.length }} / 1 件</span>
            </h2>
            <p class="mt-0.5 text-xs text-slate-500">
              未設定時は「レジ休止中 / 他のレジをご利用ください」が表示されます。PNG / JPEG / WebP（最大 10MB）を設定できます（新規アップロード時は自動で差し替えられます）。
            </p>
          </div>
          <label
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
            :class="{ 'pointer-events-none opacity-60': uploadingSuspended }"
          >
            <span>
              {{
                uploadingSuspended
                  ? 'アップロード中...'
                  : suspendedItems.length > 0
                    ? '画像を差し替える'
                    : '+ 休止中画像を設定'
              }}
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              class="hidden"
              :disabled="uploadingSuspended"
              @change="handleUpload('suspended', $event)"
            >
          </label>
        </div>

        <div v-if="suspendedItems.length === 0" class="rounded-lg border border-dashed border-slate-200 p-8 text-center text-xs text-slate-400">
          休止中画像は未設定です（未設定時は「レジ休止中 / 他のレジをご利用ください」が表示されます）。
        </div>

        <div v-else class="max-w-md overflow-hidden rounded-xl border border-slate-200 bg-slate-50 flex flex-col">
          <div class="relative aspect-video bg-black flex items-center justify-center overflow-hidden border-b border-slate-100">
            <img
              :src="mediaUrl(suspendedItems[0]!)"
              :alt="suspendedItems[0]!.fileName"
              class="h-full w-full object-contain"
            >
          </div>
          <div class="p-3 flex items-center justify-between gap-2 bg-white">
            <div class="min-w-0">
              <p class="truncate text-xs font-medium text-slate-800">{{ suspendedItems[0]!.fileName }}</p>
              <p class="text-[11px] text-slate-400">{{ formatSize(suspendedItems[0]!.sizeBytes) }}</p>
            </div>
            <button
              type="button"
              class="shrink-0 rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
              @click="handleDelete(suspendedItems[0]!)"
            >
              削除
            </button>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
