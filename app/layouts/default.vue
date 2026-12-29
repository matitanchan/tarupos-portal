<script setup lang="ts">
import { formatYen } from '~/utils/analytics'
import type { Sale } from '~/types/portal'

const {
  circles,
  allEvents,
  allProducts,
  selectedCircleId,
  saleModalOpen,
  toastMessage,
  addSale,
  getProductName,
} = useCircleContext()

const handleSaleSubmit = (payload: Omit<Sale, 'id'>) => {
  const created = addSale(payload)
  saleModalOpen.value = false
  toastMessage.value = `${getProductName(created.productId)} × ${created.quantity}（${formatYen(created.quantity * created.unitPrice)}）を登録しました。`
  setTimeout(() => {
    if (toastMessage.value?.includes(getProductName(created.productId))) {
      toastMessage.value = null
    }
  }, 5000)
}
</script>

<template>
  <div class="flex min-h-screen bg-slate-50 text-slate-900">
    <AppSidebar />
    <div class="flex min-w-0 flex-1 flex-col">
      <AppHeader />
      <main class="flex-1 px-4 py-6 lg:px-8">
        <div class="mx-auto max-w-6xl">
          <div
            v-if="toastMessage"
            role="status"
            class="mb-4 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
          >
            <span>{{ toastMessage }}</span>
            <button type="button" class="ml-4 font-semibold" @click="toastMessage = null">
              閉じる
            </button>
          </div>
          <slot />
        </div>
      </main>
    </div>

    <SaleCreateModal
      :open="saleModalOpen"
      :circles="circles"
      :events="allEvents"
      :products="allProducts"
      :default-circle-id="selectedCircleId"
      @close="saleModalOpen = false"
      @submit="handleSaleSubmit"
    />
  </div>
</template>
