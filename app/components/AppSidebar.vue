<script setup lang="ts">
import { computed, onMounted } from 'vue'

const route = useRoute()
const { unresolvedConflictsCount, mobileMenuOpen } = useCircleContext()
const { mockMode, selectedStoreId, initMockModeFromStorage } = usePortalSession()

onMounted(() => {
  initMockModeFromStorage()
})

const navGroups = computed(() => {
  if (!mockMode.value) {
    return [
      {
        label: '概要',
        items: [
          { to: '/', label: 'ダッシュボード', icon: 'dashboard' as const },
        ],
      },
      {
        label: '店舗・イベント管理',
        items: [
          { to: '/stores', label: 'サークル・店舗設定', icon: 'masters' as const },
          { to: '/events', label: 'イベント管理', icon: 'masters' as const },
        ],
      },
      {
        label: 'アカウント共通マスタ',
        items: [
          { to: '/employees', label: '従業員管理', icon: 'settings' as const },
          { to: '/products', label: '商品・DEPT 管理', icon: 'products' as const },
          { to: '/payments', label: '決済方法管理', icon: 'expenses' as const },
        ],
      },
      ...(selectedStoreId.value && selectedStoreId.value !== 'all'
        ? [
            {
              label: 'サークル別マスタ',
              items: [
                { to: '/menu-keys', label: 'メニューキー配置', icon: 'inventory' as const },
                { to: '/discounts', label: '割引・キャッシュレス値引き', icon: 'tax' as const },
                { to: '/reservations', label: '取り置き管理', icon: 'masters' as const },
                { to: '/customer-display', label: 'カスタマーディスプレイ', icon: 'dashboard' as const },
              ],
            },
          ]
        : []),
      {
        label: '売上・分析',
        items: [
          { to: '/sales', label: 'ジャーナル確認', icon: 'sales' as const },
          { to: '/inspections', label: '点検・精算状況', icon: 'tax' as const },
          { to: '/analytics', label: '売上分析', icon: 'analytics' as const },
        ],
      },
      {
        label: '在庫・経理管理',
        items: [
          { to: '/inventory', label: '在庫・入荷管理', icon: 'inventory' as const },
          { to: '/expenses', label: '経費管理', icon: 'expenses' as const },
        ],
      },
      {
        label: 'システム',
        items: [
          { to: '/terminals', label: 'POS 端末・パスキー管理', icon: 'sync' as const },
          { to: '/settings', label: 'システム設定', icon: 'settings' as const },
        ],
      },
    ]
  }

  return [
    {
      label: '概要（Mock）',
      items: [
        { to: '/', label: 'ダッシュボード', icon: 'dashboard' as const },
      ],
    },
    {
      label: 'マスタ管理（Web → POS）',
      items: [
        { to: '/stores', label: 'サークル・店舗設定', icon: 'masters' as const },
        { to: '/events', label: 'イベント管理', icon: 'masters' as const },
        { to: '/products', label: '商品・部門・税率（Mock）', icon: 'products' as const },
        { to: '/menu-keys', label: 'メニューキー配置（Mock）', icon: 'inventory' as const },
        { to: '/payments', label: '決済方法設定（Mock）', icon: 'expenses' as const },
        { to: '/discounts', label: '割引・値引き設定（Mock）', icon: 'tax' as const },
        { to: '/employees', label: '従業員管理（Mock）', icon: 'settings' as const },
      ],
    },
    {
      label: '業務・分析（Mock）',
      items: [
        { to: '/sales', label: 'ジャーナル確認', icon: 'sales' as const },
        { to: '/inspections', label: '点検・精算状況', icon: 'tax' as const },
        { to: '/analytics', label: '売上分析', icon: 'analytics' as const },
      ],
    },
    {
      label: 'システム・配信',
      items: [
        { to: '/terminals', label: 'POS 端末・パスキー管理', icon: 'sync' as const },
        { to: '/sync', label: 'POS同期・競合（Mock）', icon: 'sync' as const, showConflictBadge: true },
        { to: '/settings', label: 'システム設定', icon: 'settings' as const },
      ],
    },
  ]
})

const isActive = (path: string) => {
  if (path === '/') return route.path === '/'
  return route.path.startsWith(path)
}

const closeMobile = () => {
  mobileMenuOpen.value = false
}
</script>

<template>
  <div>
    <div
      v-if="mobileMenuOpen"
      class="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
      @click="closeMobile"
    />

    <aside
      class="fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0"
      :class="mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'"
    >
      <div class="flex h-14 items-center justify-between border-b border-slate-200 px-4">
        <NuxtLink to="/stores" class="flex items-center gap-2.5" @click="closeMobile">
          <div class="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">
            TP
          </div>
          <div class="leading-tight">
            <p class="text-sm font-semibold text-slate-900">taruPOS Portal</p>
            <p class="text-[11px] text-slate-500">管理ポータル</p>
          </div>
        </NuxtLink>
        <button
          type="button"
          class="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="メニューを閉じる"
          @click="closeMobile"
        >
          <NavIcon name="close" />
        </button>
      </div>

      <nav class="flex-1 overflow-y-auto px-3 py-4">
        <div v-for="group in navGroups" :key="group.label" class="mb-5 last:mb-0">
          <p class="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {{ group.label }}
          </p>
          <ul class="space-y-0.5">
            <li v-for="item in group.items" :key="item.to">
              <NuxtLink
                :to="item.to"
                class="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium transition"
                :class="
                  isActive(item.to)
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                "
                @click="closeMobile"
              >
                <span class="flex items-center gap-2.5">
                  <NavIcon :name="item.icon" />
                  <span>{{ item.label }}</span>
                </span>
                <span
                  v-if="item.showConflictBadge && unresolvedConflictsCount > 0"
                  class="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums"
                  :class="
                    isActive(item.to)
                      ? 'bg-red-500 text-white'
                      : 'bg-red-100 text-red-700'
                  "
                >
                  {{ unresolvedConflictsCount }}
                </span>
              </NuxtLink>
            </li>
          </ul>
        </div>
      </nav>

      <div class="border-t border-slate-200 p-3">
        <p class="text-[11px] text-slate-400">
          {{ mockMode ? 'Mock モード有効' : 'taruPOS Portal' }}
        </p>
      </div>
    </aside>
  </div>
</template>
