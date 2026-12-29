<script setup lang="ts">
defineProps<{
  isAuthenticated: boolean
  displayName: string
  email?: string | null
  isLoading: boolean
  error: string | null
}>()

const emit = defineEmits<{
  login: []
  logout: []
}>()
</script>

<template>
  <div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
    <div class="mb-6">
      <p class="text-xs font-semibold uppercase tracking-wider text-slate-500">
        TechlaBeyond Portal
      </p>
      <h1
        v-if="isAuthenticated"
        class="mt-2 text-2xl font-bold tracking-tight text-slate-900"
      >
        Hello, {{ displayName }}
      </h1>
      <h1
        v-else
        class="mt-2 text-2xl font-bold tracking-tight text-slate-900"
      >
        サインイン
      </h1>
      <p
        v-if="isAuthenticated && email"
        class="mt-1 text-sm text-slate-500"
      >
        {{ email }}
      </p>
      <p
        v-else-if="!isAuthenticated"
        class="mt-2 text-sm text-slate-600"
      >
        Google アカウントでログインしてください。
      </p>
    </div>

    <div
      v-if="error"
      data-testid="error-message"
      role="alert"
      class="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {{ error }}
    </div>

    <template v-if="isAuthenticated">
      <button
        type="button"
        data-testid="logout-button"
        class="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        @click="emit('logout')"
      >
        ログアウト
      </button>
    </template>

    <template v-else>
      <button
        type="button"
        data-testid="login-button"
        :disabled="isLoading"
        class="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        @click="emit('login')"
      >
        <span v-if="isLoading">ログイン中...</span>
        <span v-else>Googleでログイン</span>
      </button>
    </template>
  </div>
</template>
