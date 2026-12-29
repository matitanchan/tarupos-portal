<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

definePageMeta({
  layout: false,
})

const route = useRoute()
const isSubmitting = ref(false)
const errorMessage = ref<string | null>(null)
const currentUser = ref<{ name: string; email: string } | null>(null)

const clientId = computed(() => String(route.query.client_id || 'tarupos-client'))
const redirectUri = computed(() => String(route.query.redirect_uri || ''))

const scopes = [
  { key: 'openid profile email', label: 'アカウント基本情報（メールアドレス・表示名）の参照' },
  { key: 'pos:stores:read', label: 'サークル（店舗）一覧および店舗設定・レシートロゴ画像の取得' },
  { key: 'pos:events:read', label: 'イベント一覧の取得および選択中イベントの切り替え' },
  { key: 'pos:terminals:register', label: 'POS 端末の登録およびレジ番号（registerId）の自動取得' },
]

onMounted(async () => {
  try {
    const me = await $fetch<{ name: string; email: string }>('/api/me')
    currentUser.value = me
  } catch {
    const returnTo = route.fullPath
    await navigateTo(`/login?redirect=${encodeURIComponent(returnTo)}`)
  }
})

const submitDecision = async (approved: boolean) => {
  const oauthQuery = window.location.search.replace(/^\?/, '')
  if (!oauthQuery) {
    errorMessage.value = '認可パラメータが不足しています。taruPOS 側から再度ログインを開始してください。'
    return
  }

  isSubmitting.value = true
  errorMessage.value = null
  try {
    const res = await $fetch<{ redirect_uri?: string; url?: string; redirectUrl?: string }>(
      '/api/auth/oauth2/consent',
      {
        method: 'POST',
        body: {
          accept: approved,
          oauth_query: oauthQuery,
        },
      },
    )
    const targetUrl = res.redirect_uri || res.url || res.redirectUrl
    if (!targetUrl) {
      throw new Error('リダイレクト先 URL が返却されませんでした。')
    }
    window.location.href = targetUrl
  } catch (err: any) {
    errorMessage.value =
      err?.data?.error_description ||
      err?.data?.error?.message ||
      err?.message ||
      '認可処理に失敗しました。'
    isSubmitting.value = false
  }
}
</script>

<template>
  <main class="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
    <Card class="w-full max-w-md">
      <CardHeader>
        <div class="flex items-center gap-3">
          <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
            TP
          </div>
          <div>
            <CardDescription class="text-xs">taruPOS Portal（POS 端末ログイン確認）</CardDescription>
            <CardTitle class="text-lg">taruPOS 端末へのアクセス許可</CardTitle>
          </div>
        </div>
      </CardHeader>

      <CardContent class="space-y-5">
        <Alert v-if="errorMessage" variant="destructive">
          <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
        </Alert>

        <div class="rounded-lg border bg-muted/50 p-3.5 text-xs text-muted-foreground">
          <div class="flex items-center justify-between gap-2">
            <p class="font-semibold text-foreground">taruPOS 端末</p>
            <Badge variant="outline" class="font-mono text-[10px]">{{ clientId }}</Badge>
          </div>
          <p v-if="currentUser" class="mt-1.5">
            ログイン中アカウント: <strong class="text-foreground">{{ currentUser.name }}</strong> ({{ currentUser.email }})
          </p>
          <p v-if="redirectUri" class="mt-2 font-mono text-[11px] break-all">
            Redirect: {{ redirectUri }}
          </p>
        </div>

        <div class="space-y-2">
          <p class="text-xs font-semibold text-foreground">付与される権限（OAuth 2.0 Scope）</p>
          <ul class="space-y-2">
            <li
              v-for="item in scopes"
              :key="item.key"
              class="flex items-start gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs"
            >
              <span class="mt-0.5 text-emerald-600">✓</span>
              <div>
                <p class="font-medium text-foreground">{{ item.label }}</p>
                <p class="font-mono text-[10px] text-muted-foreground">{{ item.key }}</p>
              </div>
            </li>
          </ul>
        </div>

        <div class="flex gap-2.5 pt-2">
          <Button
            type="button"
            variant="outline"
            class="flex-1"
            :disabled="isSubmitting"
            @click="submitDecision(false)"
          >
            拒否する
          </Button>
          <Button
            type="button"
            class="flex-1"
            :disabled="isSubmitting"
            @click="submitDecision(true)"
          >
            {{ isSubmitting ? '処理中...' : 'アクセスを許可' }}
          </Button>
        </div>
      </CardContent>
    </Card>
  </main>
</template>
