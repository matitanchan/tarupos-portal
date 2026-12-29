<script setup lang="ts">
import { reactive, ref } from 'vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createPortalAuthClient } from '~/utils/authClient'

definePageMeta({
  layout: false,
})

const step = ref<1 | 2>(1)
const isSubmitting = ref(false)
const errorMessage = ref<string | null>(null)
const createdUser = ref<{ id: string; email: string; name: string } | null>(null)
const pendingCircleName = ref('')

const form = reactive({
  circleName: '',
  email: '',
  adminName: '',
})

const handleStep1Submit = async () => {
  errorMessage.value = null
  if (!form.circleName.trim() || !form.email.trim() || !form.adminName.trim()) {
    errorMessage.value = 'サークル名・メールアドレス・管理者の名前をすべて入力してください。'
    return
  }

  isSubmitting.value = true
  try {
    const res = await $fetch<{
      status: string
      user: { id: string; email: string; name: string }
      pendingCircleName: string
    }>('/api/onboarding/register', {
      method: 'POST',
      body: {
        circleName: form.circleName.trim(),
        email: form.email.trim(),
        adminName: form.adminName.trim(),
      },
    })
    createdUser.value = res.user
    pendingCircleName.value = res.pendingCircleName
    step.value = 2
  } catch (err: any) {
    errorMessage.value =
      err?.data?.error?.message || err?.message || '仮登録に失敗しました。'
  } finally {
    isSubmitting.value = false
  }
}

const handleRegisterAdminPasskey = async () => {
  errorMessage.value = null
  isSubmitting.value = true
  try {
    const authClient = createPortalAuthClient()
    const result = await authClient.passkey.addPasskey({
      name: `${form.adminName.trim() || '管理者'}のパスキー`,
    })
    if (result?.error) {
      throw new Error(result.error.message || 'パスキー登録がキャンセルされました。')
    }
    await $fetch('/api/onboarding/complete', {
      method: 'POST',
      body: {
        passkeyId: result?.data?.id,
      },
    })
    await navigateTo('/stores')
  } catch (err: any) {
    errorMessage.value =
      err?.data?.error?.message || err?.message || 'パスキー登録に失敗しました。'
  } finally {
    isSubmitting.value = false
  }
}

const handleCancelProvisional = async () => {
  await $fetch('/api/onboarding/cancel', { method: 'POST' }).catch(() => {})
  step.value = 1
  createdUser.value = null
  pendingCircleName.value = ''
  errorMessage.value = null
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
            <CardTitle class="text-lg">新規アカウント登録</CardTitle>
            <CardDescription class="text-xs">
              ステップ {{ step }} / 2：{{ step === 1 ? '仮登録（基本情報・サークル名入力）' : '本登録（管理者パスキーの登録）' }}
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent class="space-y-4">
        <Alert v-if="errorMessage" variant="destructive">
          <AlertDescription class="text-xs">{{ errorMessage }}</AlertDescription>
        </Alert>

        <form v-if="step === 1" class="space-y-4" @submit.prevent="handleStep1Submit">
          <div class="space-y-1.5">
            <Label for="circle-name">サークル名 <span class="text-destructive">*</span></Label>
            <Input
              id="circle-name"
              v-model="form.circleName"
              type="text"
              placeholder="例：TechlaBeyond"
            />
          </div>

          <div class="space-y-1.5">
            <Label for="admin-email">メールアドレス <span class="text-destructive">*</span></Label>
            <Input
              id="admin-email"
              v-model="form.email"
              type="email"
              autocomplete="email"
              placeholder="admin@example.com"
            />
          </div>

          <div class="space-y-1.5">
            <Label for="admin-name">管理者の名前 <span class="text-destructive">*</span></Label>
            <Input
              id="admin-name"
              v-model="form.adminName"
              type="text"
              placeholder="例：たるぽす管理者"
            />
          </div>

          <Button type="submit" class="w-full" :disabled="isSubmitting">
            {{ isSubmitting ? '仮登録中...' : '仮登録してパスキー設定へ' }}
          </Button>
        </form>

        <div v-else class="space-y-4">
          <Alert>
            <AlertTitle class="text-xs font-semibold">
              仮登録を受け付けました（まだ本登録は完了していません）
            </AlertTitle>
            <AlertDescription class="mt-1 text-xs text-muted-foreground">
              <p>サークル名: {{ pendingCircleName }} / 管理者: {{ createdUser?.name }} ({{ createdUser?.email }})</p>
              <p class="mt-2">
                下のボタンから管理者パスキーを登録すると、本登録および初期サークルの作成が完了します。
              </p>
            </AlertDescription>
          </Alert>

          <Button
            type="button"
            class="w-full"
            :disabled="isSubmitting"
            @click="handleRegisterAdminPasskey"
          >
            {{ isSubmitting ? 'パスキー登録中...' : '管理者パスキーを登録して本登録を完了する' }}
          </Button>

          <Button
            type="button"
            variant="outline"
            class="w-full"
            :disabled="isSubmitting"
            @click="handleCancelProvisional"
          >
            仮登録をキャンセルして入力に戻る
          </Button>
        </div>

        <div class="border-t pt-4 text-center">
          <NuxtLink to="/login" class="text-xs font-medium text-muted-foreground hover:text-foreground">
            ← ログイン画面に戻る
          </NuxtLink>
        </div>
      </CardContent>
    </Card>
  </main>
</template>
