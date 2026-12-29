<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'

interface ApiStore {
  id: string
  userId: string
  storeName: string
  description: string | null
  receiptImageKey: string | null
  receiptImageSha256: string | null
  website: string | null
  mailAddr: string | null
  headerMessage: string | null
  footerMessage: string | null
  version: number
  updatedAt: string
}

const stores = ref<ApiStore[]>([])
const { refreshLiveStores } = usePortalSession()
const isLoading = ref(true)
const isSaving = ref(false)
const pageError = ref<string | null>(null)
const savedNotice = ref<string | null>(null)

const showModal = ref(false)
const formError = ref<string | null>(null)
const selectedLogoFile = ref<File | null>(null)
const logoPreviewUrl = ref<string | null>(null)
const removeExistingLogo = ref(false)

const form = reactive<{
  id?: string
  version?: number
  storeName: string
  description: string
  website: string
  mailAddr: string
  headerMessage: string
  footerMessage: string
}>({
  storeName: '',
  description: '',
  website: '',
  mailAddr: '',
  headerMessage: '',
  footerMessage: '',
})

const fetchStores = async () => {
  isLoading.value = true
  pageError.value = null
  try {
    const res = await $fetch<{ stores: ApiStore[] }>('/api/stores')
    stores.value = res.stores
  } catch (err: any) {
    if (err?.statusCode === 401) {
      await navigateTo('/login?redirect=/stores')
      return
    }
    pageError.value = err?.data?.error?.message || err?.message || 'サークル一覧の取得に失敗しました。'
  } finally {
    isLoading.value = false
  }
}

onMounted(() => {
  fetchStores()
})

const openCreate = () => {
  form.id = undefined
  form.version = undefined
  form.storeName = ''
  form.description = ''
  form.website = ''
  form.mailAddr = ''
  form.headerMessage = ''
  form.footerMessage = ''
  selectedLogoFile.value = null
  logoPreviewUrl.value = null
  removeExistingLogo.value = false
  formError.value = null
  showModal.value = true
}

const openEdit = (store: ApiStore) => {
  form.id = store.id
  form.version = store.version
  form.storeName = store.storeName
  form.description = store.description ?? ''
  form.website = store.website ?? ''
  form.mailAddr = store.mailAddr ?? ''
  form.headerMessage = store.headerMessage ?? ''
  form.footerMessage = store.footerMessage ?? ''
  selectedLogoFile.value = null
  removeExistingLogo.value = false
  logoPreviewUrl.value = store.receiptImageSha256
    ? `/api/stores/${store.id}/receipt-image?v=${store.receiptImageSha256}`
    : null
  formError.value = null
  showModal.value = true
}

const onLogoFileChange = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    formError.value = 'PNG / JPEG / WebP 形式の画像を選択してください。'
    return
  }
  selectedLogoFile.value = file
  removeExistingLogo.value = false
  formError.value = null
  logoPreviewUrl.value = URL.createObjectURL(file)
}

const clearLogo = () => {
  selectedLogoFile.value = null
  logoPreviewUrl.value = null
  removeExistingLogo.value = true
}

const submit = async () => {
  if (!form.storeName.trim()) {
    formError.value = 'サークル / 店舗名を入力してください。'
    return
  }

  isSaving.value = true
  formError.value = null
  try {
    let savedStore: ApiStore
    if (form.id) {
      const res = await $fetch<{ store: ApiStore }>(`/api/stores/${form.id}`, {
        method: 'PATCH',
        body: {
          storeName: form.storeName.trim(),
          description: form.description.trim() || null,
          website: form.website.trim() || null,
          mailAddr: form.mailAddr.trim() || null,
          headerMessage: form.headerMessage.trim() || null,
          footerMessage: form.footerMessage.trim() || null,
          expectedVersion: form.version,
        },
      })
      savedStore = res.store
    } else {
      const res = await $fetch<{ store: ApiStore }>('/api/stores', {
        method: 'POST',
        body: {
          storeName: form.storeName.trim(),
          description: form.description.trim() || null,
          website: form.website.trim() || null,
          mailAddr: form.mailAddr.trim() || null,
          headerMessage: form.headerMessage.trim() || null,
          footerMessage: form.footerMessage.trim() || null,
        },
      })
      savedStore = res.store
    }

    if (selectedLogoFile.value) {
      const fd = new FormData()
      fd.append('file', selectedLogoFile.value)
      await $fetch(`/api/stores/${savedStore.id}/receipt-image`, {
        method: 'POST',
        body: fd,
      })
    } else if (removeExistingLogo.value && form.id) {
      await $fetch(`/api/stores/${savedStore.id}/receipt-image`, {
        method: 'DELETE',
      })
    }

    showModal.value = false
    await fetchStores()
    await refreshLiveStores()
    savedNotice.value = `「${savedStore.storeName}」の店舗設定を保存しました。`
    setTimeout(() => {
      savedNotice.value = null
    }, 4000)
  } catch (err: any) {
    formError.value = err?.data?.error?.message || err?.message || '保存に失敗しました。'
  } finally {
    isSaving.value = false
  }
}

const handleDelete = async (store: ApiStore) => {
  if (!confirm(`「${store.storeName}」を削除しますか？`)) return
  try {
    await $fetch(`/api/stores/${store.id}`, { method: 'DELETE' })
    await fetchStores()
    await refreshLiveStores()
  } catch (err: any) {
    pageError.value = err?.data?.error?.message || err?.message || '削除に失敗しました。'
  }
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">サークル・店舗設定</h1>
        <p class="mt-1 text-sm text-slate-500">
          アカウント内のサークル作成および taruPOS 店舗設定（店舗名・レシートロゴ・ヘッダ/フッタ等）を管理します。
        </p>
      </div>
      <button
        type="button"
        class="inline-flex items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800"
        @click="openCreate"
      >
        + サークルを追加
      </button>
    </div>

    <div
      v-if="pageError"
      class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {{ pageError }}
    </div>

    <div
      v-if="savedNotice"
      class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
    >
      {{ savedNotice }}
    </div>

    <div v-if="isLoading" class="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
      読み込み中...
    </div>

    <div
      v-else-if="stores.length === 0"
      class="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500"
    >
      まだサークルが登録されていません。「+ サークルを追加」から作成してください。
    </div>

    <div v-else class="grid gap-4 md:grid-cols-2">
      <div
        v-for="store in stores"
        :key="store.id"
        class="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div class="space-y-4">
          <div>
            <h2 class="text-lg font-semibold text-slate-900">{{ store.storeName }}</h2>
            <p v-if="store.description" class="mt-0.5 text-xs text-slate-500">
              {{ store.description }}
            </p>
          </div>

          <div class="flex items-center gap-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-3">
            <div class="flex h-14 w-28 shrink-0 items-center justify-center overflow-hidden rounded bg-white ring-1 ring-slate-200">
              <img
                v-if="store.receiptImageSha256"
                :src="`/api/stores/${store.id}/receipt-image?v=${store.receiptImageSha256}`"
                alt="レシートロゴ"
                class="max-h-12 max-w-full object-contain"
              >
              <span v-else class="text-[11px] text-slate-400">ロゴ未設定</span>
            </div>
            <div class="min-w-0 text-xs text-slate-600">
              <p class="font-medium text-slate-800">レシートロゴ画像</p>
              <p class="mt-0.5 text-[11px] text-slate-500">
                登録した画像は POS 端末のレシート印刷に反映されます。
              </p>
            </div>
          </div>

          <dl class="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt class="text-slate-400">Webサイト</dt>
              <dd class="truncate font-medium text-slate-700">{{ store.website || '—' }}</dd>
            </div>
            <div>
              <dt class="text-slate-400">メールアドレス</dt>
              <dd class="truncate font-medium text-slate-700">{{ store.mailAddr || '—' }}</dd>
            </div>
            <div class="sm:col-span-2">
              <dt class="text-slate-400">レシートヘッダメッセージ</dt>
              <dd class="whitespace-pre-line rounded bg-slate-50 px-2.5 py-1.5 text-slate-700">
                {{ store.headerMessage || '（未設定）' }}
              </dd>
            </div>
            <div class="sm:col-span-2">
              <dt class="text-slate-400">レシートフッタメッセージ</dt>
              <dd class="whitespace-pre-line rounded bg-slate-50 px-2.5 py-1.5 text-slate-700">
                {{ store.footerMessage || '（未設定）' }}
              </dd>
            </div>
          </dl>
        </div>

        <div class="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            class="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            @click="openEdit(store)"
          >
            店舗設定を編集
          </button>
          <button
            type="button"
            class="rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
            @click="handleDelete(store)"
          >
            削除
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="showModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div class="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div class="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 class="text-lg font-semibold text-slate-900">
            {{ form.id ? 'サークル・店舗設定を編集' : '新規サークルを作成' }}
          </h2>
          <button
            type="button"
            class="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            @click="showModal = false"
          >
            ✕
          </button>
        </div>

        <form class="mt-4 space-y-4" @submit.prevent="submit">
          <div
            v-if="formError"
            class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {{ formError }}
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700">店舗名 / サークル名 <span class="text-red-500">*</span></label>
            <input
              v-model="form.storeName"
              type="text"
              placeholder="例：TechlaBeyond"
              class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            >
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700">説明（管理用メモ・任意）</label>
            <input
              v-model="form.description"
              type="text"
              placeholder="例：技術書・電子工作系サークル"
              class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            >
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700">レシートロゴ画像</label>
            <div class="flex items-center gap-3">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                class="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-800 hover:file:bg-slate-200"
                @change="onLogoFileChange"
              >
              <button
                v-if="logoPreviewUrl"
                type="button"
                class="shrink-0 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                @click="clearLogo"
              >
                クリア
              </button>
            </div>
            <div
              v-if="logoPreviewUrl"
              class="mt-2 flex h-20 items-center justify-center rounded-md border border-slate-200 bg-slate-50 p-2"
            >
              <img :src="logoPreviewUrl" alt="プレビュー" class="max-h-16 object-contain">
            </div>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-slate-700">Webサイト URL</label>
              <input
                v-model="form.website"
                type="url"
                placeholder="https://example.com"
                class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              >
            </div>
            <div class="space-y-1.5">
              <label class="text-xs font-medium text-slate-700">メールアドレス</label>
              <input
                v-model="form.mailAddr"
                type="email"
                placeholder="info@example.com"
                class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              >
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700">レシートヘッダメッセージ</label>
            <textarea
              v-model="form.headerMessage"
              rows="2"
              placeholder="お買い上げありがとうございます"
              class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div class="space-y-1.5">
            <label class="text-xs font-medium text-slate-700">レシートフッタメッセージ</label>
            <textarea
              v-model="form.footerMessage"
              rows="2"
              placeholder="またのご来場をお待ちしております"
              class="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div class="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              class="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              @click="showModal = false"
            >
              キャンセル
            </button>
            <button
              type="submit"
              :disabled="isSaving"
              class="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {{ isSaving ? '保存中...' : '保存する' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
