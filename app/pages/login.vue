<script setup lang="ts">
import { ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { createPortalAuthClient } from '~/utils/authClient'
import { resolveSafeRedirectTarget } from '~/utils/safeRedirect'

definePageMeta({
  layout: false,
})

const route = useRoute()
const isLoading = ref(false)
const errorMessage = ref<string | null>(
  route.query.error === 'admin_required'
    ? '子端末用パスキーでは管理画面へアクセスできません。管理者パスキーでログインしてください（POS 端末の連携認可は taruPOS アプリから開始してください）。'
    : null,
)

const redirectTarget = computed(() => resolveSafeRedirectTarget(route.query.redirect))

const handlePasskeyLogin = async () => {
  isLoading.value = true
  errorMessage.value = null
  try {
    const authClient = createPortalAuthClient()
    const result = await authClient.signIn.passkey()
    if (result?.error) {
      throw new Error(result.error.message || 'パスキー認証がキャンセルされました。')
    }
    if (redirectTarget.value.startsWith('/api/')) {
      window.location.href = redirectTarget.value
      return
    }
    // 子端末パスキーで管理画面へ直接ログインした場合は即座に権限不足を案内する
    if (!redirectTarget.value.startsWith('/oauth/consent')) {
      const me = await $fetch<{ passkeyRole?: string }>('/api/me').catch(() => null)
      if (me && me.passkeyRole !== 'admin') {
        errorMessage.value =
          '子端末用パスキーでは管理画面へログインできません。管理者パスキーでログインしてください。'
        return
      }
    }
    await navigateTo(redirectTarget.value)
  } catch (err) {
    errorMessage.value =
      err instanceof Error
        ? `パスキー認証に失敗しました: ${err.message}`
        : 'パスキー認証に失敗しました。'
  } finally {
    isLoading.value = false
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
            <CardTitle class="text-lg">taruPOS Portal</CardTitle>
            <CardDescription class="text-xs">
              パスキーでログイン（管理者 / 子端末用パスキー対応）
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent class="space-y-4">
        <Alert v-if="errorMessage" variant="destructive">
          <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
        </Alert>

        <Button
          type="button"
          class="w-full py-5"
          :disabled="isLoading"
          @click="handlePasskeyLogin"
        >
          {{ isLoading ? 'パスキーを確認中...' : 'パスキーでログイン' }}
        </Button>

        <div class="rounded-lg border bg-muted/50 p-3 text-xs text-muted-foreground">
          <p class="font-medium text-foreground">パスワード不要・パスキー専用認証</p>
          <p class="mt-1">
            管理画面へのログインには管理者パスキー、POS 端末の連携認可には管理者または子端末用パスキーを使用してください。
          </p>
        </div>

        <div class="border-t pt-4 text-center">
          <p class="text-xs text-muted-foreground">初めてご利用の方はこちら</p>
          <Button as-child variant="outline" class="mt-2 w-full">
            <NuxtLink to="/register">新規アカウント登録（パスキー設定）</NuxtLink>
          </Button>
        </div>
      </CardContent>
    </Card>
  </main>
</template>
