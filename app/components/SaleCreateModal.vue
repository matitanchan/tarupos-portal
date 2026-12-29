<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import NavIcon from '~/components/NavIcon.vue'
import { formatYen } from '~/utils/analytics'
import type { Circle, CircleContextId, EventItem, Product, Sale, SalesChannel } from '~/types/portal'

const props = defineProps<{
  open: boolean
  circles: Circle[]
  events: EventItem[]
  products: Product[]
  defaultCircleId?: CircleContextId
}>()

const emit = defineEmits<{
  close: []
  submit: [payload: Omit<Sale, 'id'>]
}>()

const getLocalDateTimeValue = () => {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  return `${y}-${m}-${d}T${hh}:${mm}`
}

const initialCircle = () => {
  if (props.defaultCircleId && props.defaultCircleId !== 'all') {
    return props.defaultCircleId
  }
  return props.circles[0]?.id ?? ''
}

const circleId = ref(initialCircle())
const eventId = ref('')
const productId = ref('')
const channel = ref<SalesChannel>('イベント会場')
const quantity = ref(1)
const unitPrice = ref(0)
const unitCost = ref(0)
const soldAt = ref(getLocalDateTimeValue())
const errorMessage = ref<string | null>(null)

const availableEvents = computed(() => props.events.filter(e => e.circleId === circleId.value))
const availableProducts = computed(() => props.products.filter(p => p.circleId === circleId.value))

const syncDependentSelections = () => {
  if (!availableEvents.value.some(e => e.id === eventId.value)) {
    const firstEvent = availableEvents.value[0]
    eventId.value = firstEvent?.id ?? ''
    if (firstEvent) {
      channel.value = firstEvent.channel
    }
  }
  if (!availableProducts.value.some(p => p.id === productId.value)) {
    const firstProduct = availableProducts.value[0]
    productId.value = firstProduct?.id ?? ''
    unitPrice.value = firstProduct?.price ?? 0
    unitCost.value = firstProduct?.cost ?? 0
  }
}

syncDependentSelections()

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      errorMessage.value = null
      circleId.value = initialCircle()
      soldAt.value = getLocalDateTimeValue()
      quantity.value = 1
      syncDependentSelections()
    }
  },
)

watch(circleId, () => {
  syncDependentSelections()
})

watch(productId, (id) => {
  const product = availableProducts.value.find(p => p.id === id)
  if (product) {
    unitPrice.value = product.price
    unitCost.value = product.cost
  }
})

watch(eventId, (id) => {
  const event = availableEvents.value.find(e => e.id === id)
  if (event) {
    channel.value = event.channel
  }
})

const subtotal = computed(() => {
  const qty = Number(quantity.value)
  const price = Number(unitPrice.value)
  if (Number.isNaN(qty) || Number.isNaN(price)) return 0
  return qty * price
})

const handleSubmit = () => {
  errorMessage.value = null

  if (!circleId.value || !eventId.value || !productId.value) {
    errorMessage.value = 'サークル・イベント・商品を選択してください。'
    return
  }

  const qty = Number(quantity.value)
  if (!Number.isInteger(qty) || qty < 1) {
    errorMessage.value = '数量は1以上の整数で入力してください。'
    return
  }

  const price = Number(unitPrice.value)
  if (Number.isNaN(price) || price < 0) {
    errorMessage.value = '単価は0以上の数値で入力してください。'
    return
  }

  if (!soldAt.value) {
    errorMessage.value = '売上日時を入力してください。'
    return
  }

  emit('submit', {
    circleId: circleId.value,
    eventId: eventId.value,
    productId: productId.value,
    channel: channel.value,
    quantity: qty,
    unitPrice: price,
    unitCost: unitCost.value,
    soldAt: `${soldAt.value}:00+09:00`,
  })
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="sale-modal-title"
  >
    <div class="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
      <div class="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div>
          <h2 id="sale-modal-title" class="text-base font-semibold text-slate-900">
            売上を登録（Web入力）
          </h2>
          <p class="mt-0.5 text-xs text-slate-500">
            ダミー状態に即時反映されます（DB未接続・リロードで初期化）
          </p>
        </div>
        <button
          type="button"
          class="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="閉じる"
          @click="emit('close')"
        >
          <NavIcon name="close" />
        </button>
      </div>

      <form class="space-y-4 px-6 py-5" @submit.prevent="handleSubmit">
        <div
          v-if="errorMessage"
          data-testid="sale-error"
          role="alert"
          class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          {{ errorMessage }}
        </div>

        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label for="sale-circle" class="mb-1 block text-xs font-medium text-slate-700">
              サークル
            </label>
            <select
              id="sale-circle"
              v-model="circleId"
              class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
            >
              <option v-for="circle in circles" :key="circle.id" :value="circle.id">
                {{ circle.name }}
              </option>
            </select>
          </div>

          <div>
            <label for="sale-event" class="mb-1 block text-xs font-medium text-slate-700">
              イベント
            </label>
            <select
              id="sale-event"
              v-model="eventId"
              class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
            >
              <option v-for="event in availableEvents" :key="event.id" :value="event.id">
                {{ event.name }}
              </option>
            </select>
          </div>
        </div>

        <div>
          <label for="sale-product" class="mb-1 block text-xs font-medium text-slate-700">
            商品
          </label>
          <select
            id="sale-product"
            v-model="productId"
            class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
          >
            <option v-for="product in availableProducts" :key="product.id" :value="product.id">
              {{ product.title }}（標準 {{ formatYen(product.price) }}）
            </option>
          </select>
        </div>

        <div class="grid gap-4 sm:grid-cols-3">
          <div>
            <label for="sale-channel" class="mb-1 block text-xs font-medium text-slate-700">
              チャネル
            </label>
            <select
              id="sale-channel"
              v-model="channel"
              class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
            >
              <option value="イベント会場">イベント会場</option>
              <option value="通販">通販</option>
              <option value="委託販売">委託販売</option>
            </select>
          </div>

          <div>
            <label for="sale-quantity" class="mb-1 block text-xs font-medium text-slate-700">
              数量
            </label>
            <input
              id="sale-quantity"
              v-model.number="quantity"
              data-testid="sale-quantity"
              type="number"
              min="1"
              step="1"
              class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
            />
          </div>

          <div>
            <label for="sale-unit-price" class="mb-1 block text-xs font-medium text-slate-700">
              単価（円）
            </label>
            <input
              id="sale-unit-price"
              v-model.number="unitPrice"
              data-testid="sale-unit-price"
              type="number"
              min="0"
              step="10"
              class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
            />
          </div>
        </div>

        <div>
          <label for="sale-sold-at" class="mb-1 block text-xs font-medium text-slate-700">
            売上日時
          </label>
          <input
            id="sale-sold-at"
            v-model="soldAt"
            type="datetime-local"
            class="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm tabular-nums focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
        </div>

        <div class="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <span class="text-xs font-medium text-slate-500">売上小計</span>
          <span
            data-testid="sale-subtotal"
            class="text-lg font-bold tabular-nums text-slate-900"
          >
            {{ formatYen(subtotal) }}
          </span>
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <button
            type="button"
            class="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            @click="emit('close')"
          >
            キャンセル
          </button>
          <button
            type="submit"
            class="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
          >
            売上を登録する
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
