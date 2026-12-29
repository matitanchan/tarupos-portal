<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const { selectedCircleId, circles, mobileMenuOpen } = useCircleContext()
const {
  mockMode,
  currentUser,
  liveStores,
  selectedStoreId,
  initMockModeFromStorage,
  fetchCurrentUser,
  logout,
} = usePortalSession()

const activeHeaderCircleId = computed({
  get: () => (mockMode.value ? selectedCircleId.value : selectedStoreId.value),
  set: (val: string) => {
    if (mockMode.value) {
      selectedCircleId.value = val
    } else {
      selectedStoreId.value = val
    }
  },
})

const userMenuOpen = ref(false)
const userMenuRef = ref<HTMLElement | null>(null)

const handleOutsideClick = (event: MouseEvent) => {
  if (!userMenuOpen.value) return
  if (userMenuRef.value && !userMenuRef.value.contains(event.target as Node)) {
    userMenuOpen.value = false
  }
}

onMounted(() => {
  initMockModeFromStorage()
  fetchCurrentUser()
  document.addEventListener('click', handleOutsideClick)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleOutsideClick)
})

const headerCircles = computed(() => {
  if (mockMode.value) return circles.value
  return liveStores.value.map(s => ({
    id: s.id,
    name: s.storeName,
    description: '',
    registerId: '',
  }))
})

const userInitial = computed(() => {
  const name = currentUser.value?.name || currentUser.value?.email || '?'
  return name.slice(0, 1).toUpperCase()
})

const goToAccount = async () => {
  userMenuOpen.value = false
  await navigateTo('/account')
}

const handleLogout = async () => {
  userMenuOpen.value = false
  await logout()
}
</script>

<template>
  <header class="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:px-6">
    <div class="flex items-center gap-3">
      <button
        type="button"
        class="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
        aria-label="メニューを開く"
        @click="mobileMenuOpen = true"
      >
        <NavIcon name="menu" />
      </button>
      <ContextSwitcher
        v-if="headerCircles.length > 0"
        v-model="activeHeaderCircleId"
        :circles="headerCircles"
        :show-all-option="true"
      />
    </div>

    <div class="flex items-center gap-3">
      <span
        v-if="mockMode"
        class="hidden items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 sm:inline-flex"
      >
        <span class="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Mock モード有効
      </span>

      <div v-if="currentUser" ref="userMenuRef" class="relative">
        <button
          type="button"
          class="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          @click.stop="userMenuOpen = !userMenuOpen"
        >
          <span class="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
            {{ userInitial }}
          </span>
          <span class="hidden sm:inline">{{ currentUser.name }}</span>
          <span class="text-[10px] text-slate-400">▾</span>
        </button>

        <div
          v-if="userMenuOpen"
          class="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
        >
          <div class="border-b border-slate-100 px-3 py-2.5">
            <p class="text-xs font-semibold text-slate-900">{{ currentUser.name }}さん</p>
            <p class="mt-0.5 truncate text-[11px] text-slate-500">{{ currentUser.email }}</p>
          </div>
          <div class="mt-1 space-y-0.5">
            <button
              type="button"
              class="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
              @click="goToAccount"
            >
              アカウント情報
            </button>
            <button
              type="button"
              class="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
              @click="handleLogout"
            >
              ログアウト
            </button>
          </div>
        </div>
      </div>

      <NuxtLink
        v-else
        to="/login"
        class="flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800"
      >
        ログイン
      </NuxtLink>
    </div>
  </header>
</template>
