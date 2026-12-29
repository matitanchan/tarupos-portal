<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { createPortalAuthClient } from '~/utils/authClient'
import { formatJstDateTime } from '~/utils/dateTime'

interface ApiTerminal {
  id: string
  deviceUid: string
  registerId: number
  terminalName: string | null
  currentStoreId: string | null
  currentEventId: string | null
  lastSyncedAt: string | null
}

interface ApiPasskey {
  passkeyId: string
  role: 'admin' | 'pos_terminal'
  label: string
  createdAt: string
}

interface ApiStore {
  id: string
  storeName: string
}

interface ApiEvent {
  id: string
  eventName: string
}

const terminals = ref<ApiTerminal[]>([])
const passkeys = ref<ApiPasskey[]>([])
const stores = ref<ApiStore[]>([])
const events = ref<ApiEvent[]>([])
const isLoading = ref(true)
const isRegisteringPasskey = ref(false)
const passkeyLabel = ref('')
const passkeyAttachment = ref<'cross-platform' | 'platform'>('cross-platform')
const notice = ref<string | null>(null)
const pageError = ref<string | null>(null)

const storeNameMap = computed(() => {
  const map = new Map<string, string>()
  for (const s of stores.value) map.set(s.id, s.storeName)
  return map
})

const eventNameMap = computed(() => {
  const map = new Map<string, string>()
  for (const e of events.value) map.set(e.id, e.eventName)
  return map
})

const fetchAll = async () => {
  isLoading.value = true
  pageError.value = null
  try {
    const [termRes, pkRes, storeRes] = await Promise.all([
      $fetch<{ terminals: ApiTerminal[] }>('/api/terminals'),
      $fetch<{ passkeys: ApiPasskey[] }>('/api/passkeys'),
      $fetch<{ stores: ApiStore[] }>('/api/stores'),
    ])
    terminals.value = termRes.terminals
    passkeys.value = pkRes.passkeys
    stores.value = storeRes.stores

    const eventLists = await Promise.all(
      storeRes.stores.map(s =>
        $fetch<{ events: ApiEvent[] }>(`/api/stores/${s.id}/events`).then(r => r.events),
      ),
    )
    events.value = eventLists.flat()
  } catch (err: any) {
    if (err?.statusCode === 401) {
      await navigateTo('/login?redirect=/terminals')
      return
    }
    pageError.value = err?.data?.error?.message || err?.message || 'データの取得に失敗しました。'
  } finally {
    isLoading.value = false
  }
}

onMounted(() => {
  fetchAll()
})

const handleAddTerminalPasskey = async () => {
  const label = passkeyLabel.value.trim() || `子端末用パスキー #${passkeys.value.length + 1}`
  isRegisteringPasskey.value = true
  pageError.value = null
  try {
    const authClient = createPortalAuthClient()
    const result = await authClient.passkey.addPasskey({
      name: label,
      authenticatorAttachment: passkeyAttachment.value,
    })
    if (result?.error) {
      const msg = result.error.message || ''
      if (/previously registered|invalidstateerror/i.test(msg)) {
        throw new Error(
          'この認証器（端末／iCloud キーチェーン等）はすでにこのアカウントに登録済みです。別のスマートフォン・セキュリティキー等の認証器を選択してください。',
        )
      }
      throw new Error(msg || 'パスキー登録がキャンセルされました。')
    }
    if (result?.data?.id) {
      await $fetch('/api/passkeys/meta', {
        method: 'POST',
        body: {
          passkeyId: result.data.id,
          role: 'pos_terminal',
          label,
        },
      })
    }
    passkeyLabel.value = ''
    await fetchAll()
    notice.value = `子端末用パスキー「${label}」を登録しました（POS OIDC ログイン専用）。`
    setTimeout(() => {
      notice.value = null
    }, 4000)
  } catch (err: any) {
    pageError.value = err?.data?.error?.message || err?.message || '子端末用パスキーの登録に失敗しました。'
  } finally {
    isRegisteringPasskey.value = false
  }
}

const handleRevokePasskey = async (pk: ApiPasskey) => {
  if (!confirm(`子端末用パスキー「${pk.label}」を失効しますか？`)) return
  try {
    await $fetch(`/api/passkeys/${pk.passkeyId}`, { method: 'DELETE' })
    await fetchAll()
  } catch (err: any) {
    pageError.value = err?.data?.error?.message || err?.message || '失効に失敗しました。'
  }
}
</script>

<template>
  <div class="space-y-8">
    <div>
      <h1 class="text-2xl font-bold tracking-tight text-slate-900">POS 端末・子端末用パスキー管理</h1>
      <p class="mt-1 text-sm text-slate-500">
        アカウントに紐づく POS 端末（自動付番 <code>registerId</code>）および子端末用パスキーの登録・失効を管理します。
      </p>
    </div>

    <div v-if="pageError" class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {{ pageError }}
    </div>
    <div v-if="notice" class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
      {{ notice }}
    </div>

    <!-- POS 端末一覧 -->
    <section class="space-y-3">
      <h2 class="text-base font-semibold text-slate-900">登録済み POS 端末一覧</h2>
      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div v-if="isLoading" class="p-8 text-center text-sm text-slate-500">読み込み中...</div>
        <div v-else-if="terminals.length === 0" class="p-8 text-center text-sm text-slate-500">
          まだログイン済みの POS 端末はありません。taruPOS 側からログインすると自動で通番（#1, #2...）が付番されます。
        </div>
        <div v-else class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th class="px-5 py-3 font-medium">レジ番号 (registerId)</th>
                <th class="px-4 py-3 font-medium">端末名</th>
                <th class="px-4 py-3 font-medium">選択中サークル</th>
                <th class="px-4 py-3 font-medium">選択中イベント</th>
                <th class="px-4 py-3 font-medium">Device UID</th>
                <th class="px-5 py-3 font-medium text-right">最終同期</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="term in terminals" :key="term.id" class="hover:bg-slate-50/70">
                <td class="px-5 py-3">
                  <span class="inline-flex items-center rounded-md bg-slate-900 px-2.5 py-0.5 text-xs font-bold tabular-nums text-white">
                    #{{ term.registerId }}
                  </span>
                </td>
                <td class="px-4 py-3 font-medium text-slate-900">{{ term.terminalName || `レジ${term.registerId}` }}</td>
                <td class="px-4 py-3 text-xs text-slate-700">
                  {{ term.currentStoreId ? (storeNameMap.get(term.currentStoreId) || term.currentStoreId) : '未選択' }}
                </td>
                <td class="px-4 py-3 text-xs text-slate-600">
                  {{ term.currentEventId ? (eventNameMap.get(term.currentEventId) || term.currentEventId) : '未選択' }}
                </td>
                <td class="px-4 py-3 font-mono text-[11px] text-slate-500">{{ term.deviceUid }}</td>
                <td class="px-5 py-3 text-right text-xs tabular-nums text-slate-500">
                  {{ formatJstDateTime(term.lastSyncedAt) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- 子端末用パスキー直接登録・管理 -->
    <section class="space-y-3">
      <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 class="text-base font-semibold text-slate-900">パスキー管理（管理者 / 子端末用）</h2>
          <p class="text-xs text-slate-500">
            子端末用パスキーは POS OIDC ログイン専用です。スマホやセキュリティキーを連動登録して会場端末で利用できます。
          </p>
        </div>
        <form class="flex flex-wrap items-center gap-2" @submit.prevent="handleAddTerminalPasskey">
          <select
            v-model="passkeyAttachment"
            class="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700"
          >
            <option value="cross-platform">スマホ / セキュリティキー（推奨）</option>
            <option value="platform">この端末本体</option>
          </select>
          <input
            v-model="passkeyLabel"
            type="text"
            placeholder="ラベル（例：レジ1用スマホ）"
            class="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs focus:border-slate-900 focus:outline-none"
          >
          <button
            type="submit"
            :disabled="isRegisteringPasskey"
            class="shrink-0 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {{ isRegisteringPasskey ? '登録中...' : '+ 子端末用パスキーを登録' }}
          </button>
        </form>
      </div>

      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div v-if="isLoading" class="p-8 text-center text-sm text-slate-500">読み込み中...</div>
        <div v-else-if="passkeys.length === 0" class="p-8 text-center text-sm text-slate-500">
          パスキーが登録されていません。
        </div>
        <table v-else class="w-full text-left text-sm">
          <thead class="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th class="px-5 py-3 font-medium">ラベル</th>
              <th class="px-4 py-3 font-medium">権限ロール</th>
              <th class="px-4 py-3 font-medium">登録日時</th>
              <th class="px-5 py-3 font-medium text-right">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="pk in passkeys" :key="pk.passkeyId" class="hover:bg-slate-50/70">
              <td class="px-5 py-3 font-medium text-slate-900">{{ pk.label }}</td>
              <td class="px-4 py-3">
                <span
                  class="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                  :class="
                    pk.role === 'admin'
                      ? 'bg-slate-900 text-white'
                      : 'bg-blue-100 text-blue-800'
                  "
                >
                  {{ pk.role === 'admin' ? '管理者 (admin)' : '子端末専用 (pos_terminal)' }}
                </span>
              </td>
              <td class="px-4 py-3 text-xs tabular-nums text-slate-500">
                {{ formatJstDateTime(pk.createdAt) }}
              </td>
              <td class="px-5 py-3 text-right">
                <button
                  v-if="pk.role === 'pos_terminal'"
                  type="button"
                  class="rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                  @click="handleRevokePasskey(pk)"
                >
                  失効
                </button>
                <NuxtLink
                  v-else
                  to="/account"
                  class="text-xs text-slate-500 underline underline-offset-2 hover:text-slate-800"
                >
                  アカウント画面で管理
                </NuxtLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
