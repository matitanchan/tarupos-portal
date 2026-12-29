<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { createPortalAuthClient } from '~/utils/authClient'
import { formatJstDateTime } from '~/utils/dateTime'

interface ApiPasskey {
  passkeyId: string
  role: 'admin' | 'pos_terminal'
  label: string
  createdAt: string
}

const { currentUser, fetchCurrentUser, logout } = usePortalSession()
const passkeys = ref<ApiPasskey[]>([])
const maxAdminPasskeys = ref(10)
const isLoading = ref(true)
const isRegisteringAdminPasskey = ref(false)
const revokingPasskeyId = ref<string | null>(null)
const adminPasskeyLabel = ref('')
const adminPasskeyAttachment = ref<'auto' | 'platform' | 'cross-platform'>('auto')
const notice = ref<string | null>(null)
const pageError = ref<string | null>(null)

const adminPasskeys = computed(() => passkeys.value.filter(pk => pk.role === 'admin'))
const canAddAdminPasskey = computed(
  () =>
    currentUser.value?.passkeyRole === 'admin' &&
    adminPasskeys.value.length < maxAdminPasskeys.value,
)

const fetchPasskeys = async () => {
  isLoading.value = true
  try {
    const res = await $fetch<{
      passkeys: ApiPasskey[]
      adminCount?: number
      maxAdminPasskeys?: number
    }>('/api/passkeys')
    passkeys.value = res.passkeys
    if (typeof res.maxAdminPasskeys === 'number') {
      maxAdminPasskeys.value = res.maxAdminPasskeys
    }
  } catch (err: any) {
    if (err?.statusCode === 401) {
      await navigateTo('/login?redirect=/account')
      return
    }
    passkeys.value = []
  } finally {
    isLoading.value = false
  }
}

onMounted(async () => {
  await fetchCurrentUser()
  if (!currentUser.value) {
    await navigateTo('/login?redirect=/account')
    return
  }
  await fetchPasskeys()
})

const handleAddAdminPasskey = async () => {
  if (!canAddAdminPasskey.value) return
  const label =
    adminPasskeyLabel.value.trim() || `管理者パスキー #${adminPasskeys.value.length + 1}`
  isRegisteringAdminPasskey.value = true
  pageError.value = null
  notice.value = null

  try {
    const authClient = createPortalAuthClient()
    const options: {
      name: string
      authenticatorAttachment?: 'platform' | 'cross-platform'
    } = { name: label }
    if (adminPasskeyAttachment.value !== 'auto') {
      options.authenticatorAttachment = adminPasskeyAttachment.value
    }

    const result = await authClient.passkey.addPasskey(options)
    if (result?.error) {
      const msg = result.error.message || ''
      if (/previously registered|invalidstateerror/i.test(msg)) {
        throw new Error(
          'この認証器（端末／iCloud キーチェーン等）はすでにこのアカウントに登録済みです。別の端末やセキュリティキーを選択してください。',
        )
      }
      throw new Error(msg || 'パスキー登録がキャンセルされました。')
    }

    if (result?.data?.id) {
      await $fetch('/api/passkeys/meta', {
        method: 'POST',
        body: {
          passkeyId: result.data.id,
          role: 'admin',
          label,
        },
      })
    }

    adminPasskeyLabel.value = ''
    await fetchPasskeys()
    notice.value = `管理者パスキー「${label}」を登録しました。`
    setTimeout(() => {
      notice.value = null
    }, 5000)
  } catch (err: any) {
    pageError.value =
      err?.data?.error?.message || err?.message || '管理者パスキーの登録に失敗しました。'
    await fetchPasskeys()
  } finally {
    isRegisteringAdminPasskey.value = false
  }
}

const handleRevokeAdminPasskey = async (pk: ApiPasskey) => {
  if (pk.role !== 'admin' || adminPasskeys.value.length <= 1) return
  const confirmed = confirm(
    `管理者パスキー「${pk.label}」を失効しますか？\nこのパスキーでログイン中のセッションは即時ログアウトされます（現在ログイン中のパスキーを削除した場合はこの画面からもログアウトされます）。`,
  )
  if (!confirmed) return

  revokingPasskeyId.value = pk.passkeyId
  pageError.value = null
  notice.value = null

  try {
    await $fetch(`/api/passkeys/${pk.passkeyId}`, { method: 'DELETE' })
    await fetchPasskeys()
    notice.value = `管理者パスキー「${pk.label}」を失効しました。`
    setTimeout(() => {
      notice.value = null
    }, 5000)
  } catch (err: any) {
    if (err?.statusCode === 401) {
      await navigateTo('/login')
      return
    }
    pageError.value =
      err?.data?.error?.message || err?.message || '管理者パスキーの失効に失敗しました。'
  } finally {
    revokingPasskeyId.value = null
  }
}
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold tracking-tight text-foreground">アカウント情報</h1>
      <p class="mt-1 text-sm text-muted-foreground">
        ログイン中のアカウントおよび管理者パスキー（最大 {{ maxAdminPasskeys }} 個）を管理できます。
      </p>
    </div>

    <div
      v-if="pageError"
      class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {{ pageError }}
    </div>
    <div
      v-if="notice"
      class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
    >
      {{ notice }}
    </div>

    <Card v-if="currentUser">
      <CardHeader>
        <CardTitle class="text-base">ログイン中アカウント</CardTitle>
        <CardDescription>現在のセッション情報と権限レベル</CardDescription>
      </CardHeader>
      <CardContent>
        <dl class="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt class="text-xs font-medium text-muted-foreground">名前</dt>
            <dd class="mt-1 font-semibold text-foreground">{{ currentUser.name }}さん</dd>
          </div>
          <div>
            <dt class="text-xs font-medium text-muted-foreground">メールアドレス</dt>
            <dd class="mt-1 font-medium text-foreground">{{ currentUser.email }}</dd>
          </div>
          <div>
            <dt class="text-xs font-medium text-muted-foreground">現在のセッション権限</dt>
            <dd class="mt-1">
              <Badge :variant="currentUser.passkeyRole === 'admin' ? 'default' : 'secondary'">
                {{ currentUser.passkeyRole === 'admin' ? '管理者' : '子端末専用' }}
              </Badge>
            </dd>
          </div>
        </dl>

        <div class="mt-6 flex items-center gap-3 border-t pt-4">
          <Button as-child variant="outline" size="sm">
            <NuxtLink to="/terminals">POS 端末・子端末用パスキー管理へ</NuxtLink>
          </Button>
          <Button type="button" variant="destructive" size="sm" @click="logout">
            ログアウト
          </Button>
        </div>
      </CardContent>
    </Card>

    <Card>
      <CardHeader class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle class="text-base">
            登録済みパスキー
            <span class="ml-2 text-xs font-normal text-muted-foreground">
              管理者 {{ adminPasskeys.length }} / {{ maxAdminPasskeys }} 個
            </span>
          </CardTitle>
          <CardDescription>
            バックアップ用の端末やセキュリティキーを管理者パスキーとして最大 {{ maxAdminPasskeys }} 個まで登録できます。
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent class="space-y-5">
        <div
          v-if="currentUser?.passkeyRole === 'admin'"
          class="rounded-lg border bg-muted/30 p-4"
        >
          <p class="mb-2 text-xs font-semibold text-foreground">管理者パスキーを追加</p>
          <form
            class="flex flex-wrap items-center gap-2"
            @submit.prevent="handleAddAdminPasskey"
          >
            <select
              v-model="adminPasskeyAttachment"
              :disabled="!canAddAdminPasskey || isRegisteringAdminPasskey"
              class="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700 disabled:opacity-50"
            >
              <option value="auto">指定なし（おすすめ）</option>
              <option value="platform">この端末本体</option>
              <option value="cross-platform">スマホ / セキュリティキー</option>
            </select>
            <input
              v-model="adminPasskeyLabel"
              type="text"
              maxlength="100"
              :disabled="!canAddAdminPasskey || isRegisteringAdminPasskey"
              placeholder="ラベル（例：予備 YubiKey / iPhone）"
              class="min-w-[200px] flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs focus:border-slate-900 focus:outline-none disabled:opacity-50"
            >
            <Button
              type="submit"
              size="sm"
              :disabled="!canAddAdminPasskey || isRegisteringAdminPasskey"
            >
              {{ isRegisteringAdminPasskey ? '登録中...' : '+ 管理者パスキーを登録' }}
            </Button>
          </form>
          <p
            v-if="adminPasskeys.length >= maxAdminPasskeys"
            class="mt-2 text-xs text-amber-700"
          >
            管理者パスキーの登録上限（{{ maxAdminPasskeys }} 個）に達しています。追加するには不要な管理者パスキーを失効してください。
          </p>
        </div>

        <div v-if="isLoading" class="text-xs text-muted-foreground">読み込み中...</div>
        <div v-else-if="passkeys.length === 0" class="text-xs text-muted-foreground">
          登録済みパスキー情報はありません。
        </div>
        <ul v-else class="divide-y">
          <li
            v-for="pk in passkeys"
            :key="pk.passkeyId"
            class="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
          >
            <div>
              <p class="font-medium text-foreground">{{ pk.label }}</p>
              <p class="text-xs text-muted-foreground">
                登録日時: {{ formatJstDateTime(pk.createdAt) }}
              </p>
            </div>
            <div class="flex items-center gap-2">
              <Badge :variant="pk.role === 'admin' ? 'default' : 'secondary'">
                {{ pk.role === 'admin' ? '管理者' : '子端末専用' }}
              </Badge>
              <template v-if="pk.role === 'admin' && currentUser?.passkeyRole === 'admin'">
                <Button
                  v-if="adminPasskeys.length > 1"
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-7 border-red-200 px-2.5 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                  :disabled="revokingPasskeyId === pk.passkeyId"
                  @click="handleRevokeAdminPasskey(pk)"
                >
                  {{ revokingPasskeyId === pk.passkeyId ? '失効中...' : '失効' }}
                </Button>
                <span v-else class="text-[11px] text-muted-foreground">
                  最後の1つは削除不可
                </span>
              </template>
            </div>
          </li>
        </ul>
      </CardContent>
    </Card>
  </div>
</template>
