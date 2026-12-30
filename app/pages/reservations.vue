<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { copyPickupBarcodeImage } from '~/utils/pickupBarcodeImage'

interface EventItem {
  id: string
  eventName: string
  eventDate: string | null
  status: string
}

interface ItemOption {
  id: string
  name: string
  price: number
}

interface ReservationItemDto {
  id: string
  itemId: string
  itemName: string
  quantity: number
  sortOrder: number
}

interface ReservationDto {
  id: string
  storeId: string
  eventId: string
  reservationCode: string
  pickupCode: string
  customerName: string
  status: 'pending' | 'fulfilled'
  fulfilledAt: string | null
  fulfilledTransactionId: string | null
  items: ReservationItemDto[]
  createdAt: string
  updatedAt: string
}

const MAX_QTY_PER_SKU = 99
const MAX_TOTAL_QTY = 999

const { selectedStoreId, liveStores } = usePortalSession()

const currentCircleName = computed(
  () => liveStores.value.find(s => s.id === selectedStoreId.value)?.storeName || 'サークル',
)

const events = ref<EventItem[]>([])
const items = ref<ItemOption[]>([])
const reservations = ref<ReservationDto[]>([])
const loading = ref(false)
const saving = ref(false)
const errorMessage = ref<string | null>(null)
const noticeMessage = ref<string | null>(null)

const filterEventId = ref('')
const filterStatus = ref<'all' | 'pending' | 'fulfilled'>('all')
const searchQuery = ref('')

const editingId = ref<string | null>(null)
const form = reactive({
  eventId: '',
  customerName: '',
  rows: [{ itemId: '', quantity: 1 }] as Array<{ itemId: string; quantity: number }>,
})

const eventNameMap = computed(() => new Map(events.value.map(e => [e.id, e.eventName])))

const totalQuantity = computed(() =>
  form.rows.reduce((sum, row) => sum + (Number.isFinite(Number(row.quantity)) ? Number(row.quantity) : 0), 0),
)

const isTotalOverLimit = computed(() => totalQuantity.value > MAX_TOTAL_QTY)

const filteredReservations = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return reservations.value.filter((r) => {
    if (filterEventId.value && r.eventId !== filterEventId.value) return false
    if (filterStatus.value !== 'all' && r.status !== filterStatus.value) return false
    if (q) {
      const hitName = r.customerName.toLowerCase().includes(q)
      const hitResCode = r.reservationCode.includes(q)
      const hitPickupCode = (r.pickupCode || '').includes(q)
      if (!hitName && !hitResCode && !hitPickupCode) return false
    }
    return true
  })
})

const hasSelectedStore = computed(() => Boolean(selectedStoreId.value && selectedStoreId.value !== 'all'))

const resetForm = () => {
  editingId.value = null
  form.eventId = events.value[0]?.id ?? ''
  form.customerName = ''
  form.rows = [{ itemId: '', quantity: 1 }]
}

const addRow = () => {
  form.rows.push({ itemId: '', quantity: 1 })
}

const removeRow = (index: number) => {
  if (form.rows.length <= 1) return
  form.rows.splice(index, 1)
}

const isItemSelectedElsewhere = (itemId: string, currentIndex: number) => {
  if (!itemId) return false
  return form.rows.some((r, idx) => idx !== currentIndex && r.itemId === itemId)
}

const loadAll = async () => {
  if (!hasSelectedStore.value) return
  loading.value = true
  errorMessage.value = null
  try {
    const storeId = selectedStoreId.value
    const [eventsRes, itemsRes, resvRes] = await Promise.all([
      $fetch<{ events: EventItem[] }>(`/api/stores/${storeId}/events`),
      $fetch<{ items: ItemOption[] }>('/api/items'),
      $fetch<{ reservations: ReservationDto[] }>(`/api/stores/${storeId}/reservations`),
    ])
    events.value = eventsRes.events
    items.value = itemsRes.items
    reservations.value = resvRes.reservations
    if (!form.eventId && events.value.length > 0) {
      form.eventId = events.value[0]!.id
    }
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '取り置きデータの取得に失敗しました。'
  } finally {
    loading.value = false
  }
}

const startEdit = (r: ReservationDto) => {
  editingId.value = r.id
  form.eventId = r.eventId
  form.customerName = r.customerName
  form.rows = r.items.map(i => ({ itemId: i.itemId, quantity: i.quantity }))
  errorMessage.value = null
  noticeMessage.value = null
}

const handleSubmit = async () => {
  errorMessage.value = null
  noticeMessage.value = null

  if (!hasSelectedStore.value) {
    errorMessage.value = '対象サークルを選択してください。'
    return
  }
  if (!form.eventId) {
    errorMessage.value = '受け取りイベントを選択してください。'
    return
  }
  const customerName = form.customerName.trim()
  if (!customerName) {
    errorMessage.value = '受け取り者名を入力してください。'
    return
  }

  const normalizedItems: Array<{ itemId: string; quantity: number }> = []
  const seen = new Set<string>()
  let total = 0

  for (const row of form.rows) {
    if (!row.itemId) {
      errorMessage.value = 'すべての行で取り置き商品を選択してください。'
      return
    }
    if (seen.has(row.itemId)) {
      errorMessage.value = '同じ商品が重複して選択されています。'
      return
    }
    const qty = Number(row.quantity)
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_SKU) {
      errorMessage.value = `1 SKU あたりの個数は 1〜${MAX_QTY_PER_SKU} の整数で入力してください。`
      return
    }
    seen.add(row.itemId)
    total += qty
    normalizedItems.push({ itemId: row.itemId, quantity: qty })
  }

  if (normalizedItems.length === 0) {
    errorMessage.value = '取り置き商品を 1 点以上追加してください。'
    return
  }
  if (total > MAX_TOTAL_QTY) {
    errorMessage.value = `取り置き商品の合計個数は ${MAX_TOTAL_QTY} 個以下にしてください（1,000 個以上は不可）。`
    return
  }

  saving.value = true
  try {
    const storeId = selectedStoreId.value
    if (editingId.value) {
      await $fetch(`/api/stores/${storeId}/reservations/${editingId.value}`, {
        method: 'PATCH',
        body: {
          eventId: form.eventId,
          customerName,
          items: normalizedItems,
        },
      })
      noticeMessage.value = '取り置き情報を更新しました。'
    } else {
      await $fetch(`/api/stores/${storeId}/reservations`, {
        method: 'POST',
        body: {
          eventId: form.eventId,
          customerName,
          items: normalizedItems,
        },
      })
      noticeMessage.value = '取り置き情報を登録しました（POS へ自動同期されます）。'
    }
    resetForm()
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '取り置き情報の保存に失敗しました。'
  } finally {
    saving.value = false
  }
}

const handleDelete = async (r: ReservationDto) => {
  if (!confirm(`「${r.customerName}」（${r.reservationCode}）の取り置きを削除しますか？`)) return
  errorMessage.value = null
  noticeMessage.value = null
  try {
    await $fetch(`/api/stores/${selectedStoreId.value}/reservations/${r.id}`, {
      method: 'DELETE',
    })
    noticeMessage.value = '取り置き情報を削除しました。'
    await loadAll()
  } catch (err: any) {
    errorMessage.value = err?.data?.error?.message || '削除に失敗しました。'
  }
}

const sumReservationQty = (r: ReservationDto) =>
  r.items.reduce((sum, item) => sum + item.quantity, 0)

const handleCopyPickupImage = async (r: ReservationDto) => {
  errorMessage.value = null
  noticeMessage.value = null
  try {
    const result = await copyPickupBarcodeImage({
      circleName: currentCircleName.value,
      pickupCode: r.pickupCode,
    })
    if (result === 'copied') {
      noticeMessage.value = `「${r.customerName}」の受け取り用バーコード画像をクリップボードにコピーしました。`
    } else {
      noticeMessage.value = `クリップボードへの画像コピーが利用できないため、「${r.customerName}」の受け取り用バーコード画像をダウンロードしました。`
    }
  } catch (err: any) {
    errorMessage.value = err?.message || '受け取り用バーコード画像のコピーに失敗しました。'
  }
}

onMounted(() => {
  loadAll()
})

watch(selectedStoreId, () => {
  resetForm()
  loadAll()
})
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold tracking-tight text-slate-900">取り置き管理</h1>
      <p class="mt-1 text-sm text-slate-500">
        受け取りイベント・受け取り者名・取り置き商品（1 SKU 1〜99 個、合計 999 個以下）を登録します。登録時に受け取り提示用（2998 始まり・セルフレジ不可）と POS 登録用（2999 始まり・セルフレジ可）の 2 つの 17 桁バーコードが独立採番されます。
      </p>
    </div>

    <div
      v-if="!hasSelectedStore"
      class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
    >
      上部のコンテキスト切替から対象のサークルを選択してください。
    </div>

    <template v-else>
      <div
        v-if="errorMessage"
        class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
      >
        {{ errorMessage }}
      </div>
      <div
        v-if="noticeMessage"
        class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
      >
        {{ noticeMessage }}
      </div>

      <!-- 登録・編集フォーム -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="text-base font-bold text-slate-900">
            {{ editingId ? '取り置き情報の編集' : '新規取り置き登録' }}
          </h2>
          <button
            v-if="editingId"
            type="button"
            class="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            @click="resetForm"
          >
            編集をキャンセル
          </button>
        </div>

        <form class="space-y-4" @submit.prevent="handleSubmit">
          <div class="grid gap-4 md:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs font-semibold text-slate-700">受け取りイベント</label>
              <select
                v-model="form.eventId"
                required
                class="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="" disabled>イベントを選択してください</option>
                <option v-for="ev in events" :key="ev.id" :value="ev.id">
                  {{ ev.eventName }}
                </option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs font-semibold text-slate-700">受け取り者名</label>
              <input
                v-model="form.customerName"
                type="text"
                maxlength="100"
                required
                placeholder="例: 山田太郎"
                class="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
              >
            </div>
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <label class="text-xs font-semibold text-slate-700">取り置き商品（1 SKU あたり 1〜99 個）</label>
              <span
                class="text-xs font-bold tabular-nums"
                :class="isTotalOverLimit ? 'text-red-600' : 'text-slate-600'"
              >
                合計: {{ totalQuantity }} / {{ MAX_TOTAL_QTY }} 個
              </span>
            </div>

            <div
              v-for="(row, idx) in form.rows"
              :key="idx"
              class="flex flex-wrap items-center gap-2"
            >
              <select
                v-model="row.itemId"
                required
                class="h-10 min-w-[240px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="" disabled>商品を選択してください</option>
                <option
                  v-for="item in items"
                  :key="item.id"
                  :value="item.id"
                  :disabled="isItemSelectedElsewhere(item.id, idx)"
                >
                  {{ item.name }}（¥{{ item.price.toLocaleString() }}）
                </option>
              </select>
              <input
                v-model.number="row.quantity"
                type="number"
                :min="1"
                :max="MAX_QTY_PER_SKU"
                required
                class="h-10 w-24 rounded-lg border border-slate-200 px-3 text-right text-sm tabular-nums"
              >
              <span class="text-xs text-slate-500">個</span>
              <button
                type="button"
                :disabled="form.rows.length <= 1"
                class="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
                @click="removeRow(idx)"
              >
                削除
              </button>
            </div>

            <div class="pt-1">
              <button
                type="button"
                class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                @click="addRow"
              >
                + 商品を追加
              </button>
            </div>
          </div>

          <p v-if="isTotalOverLimit" class="text-xs font-semibold text-red-600">
            合計個数が 1,000 個以上になるため登録できません（上限 999 個）。
          </p>

          <div class="flex items-center justify-end gap-2 border-t pt-3">
            <button
              type="submit"
              :disabled="saving || isTotalOverLimit"
              class="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {{ saving ? '保存中...' : (editingId ? '更新する' : '取り置きを登録') }}
            </button>
          </div>
        </form>
      </section>

      <!-- 一覧 -->
      <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-base font-bold text-slate-900">
            登録済み取り置き一覧（{{ filteredReservations.length }} 件）
          </h2>
          <div class="flex flex-wrap items-center gap-2">
            <select
              v-model="filterEventId"
              class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs"
            >
              <option value="">すべてのイベント</option>
              <option v-for="ev in events" :key="ev.id" :value="ev.id">
                {{ ev.eventName }}
              </option>
            </select>
            <select
              v-model="filterStatus"
              class="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs"
            >
              <option value="all">すべての状態</option>
              <option value="pending">未受け渡し</option>
              <option value="fulfilled">受け渡し済み</option>
            </select>
            <input
              v-model="searchQuery"
              type="text"
              placeholder="受け取り者名 / 予約番号で検索"
              class="h-9 w-56 rounded-lg border border-slate-200 px-3 text-xs"
            >
          </div>
        </div>

        <div v-if="loading" class="py-8 text-center text-sm text-slate-500">
          読み込み中...
        </div>
        <div
          v-else-if="filteredReservations.length === 0"
          class="py-8 text-center text-sm text-slate-500"
        >
          該当する取り置き情報はありません。
        </div>
        <div v-else class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b bg-slate-50 text-slate-600">
              <tr>
                <th class="px-3 py-2 font-semibold">状態</th>
                <th class="px-3 py-2 font-semibold">イベント名</th>
                <th class="px-3 py-2 font-semibold">受け取り者名</th>
                <th class="px-3 py-2 font-semibold">受取用コード (2998)</th>
                <th class="px-3 py-2 font-semibold">POS登録用コード (2999)</th>
                <th class="px-3 py-2 font-semibold">商品内訳</th>
                <th class="px-3 py-2 text-right font-semibold">合計</th>
                <th class="px-3 py-2 text-right font-semibold">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y">
              <tr v-for="r in filteredReservations" :key="r.id" class="hover:bg-slate-50 align-top">
                <td class="px-3 py-2 whitespace-nowrap">
                  <span
                    class="inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    :class="
                      r.status === 'fulfilled'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    "
                  >
                    {{ r.status === 'fulfilled' ? '受け渡し済み' : '未受け渡し' }}
                  </span>
                </td>
                <td class="px-3 py-2 whitespace-nowrap">
                  {{ eventNameMap.get(r.eventId) || '(不明)' }}
                </td>
                <td class="px-3 py-2 font-medium text-slate-900">
                  {{ r.customerName }}
                </td>
                <td class="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                  {{ r.pickupCode }}
                </td>
                <td class="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                  {{ r.reservationCode }}
                </td>
                <td class="px-3 py-2">
                  <table class="w-full min-w-[200px] border-collapse border border-slate-200 text-[11px]">
                    <thead class="bg-slate-50 text-slate-600">
                      <tr>
                        <th class="border border-slate-200 px-2 py-1 text-left font-semibold">商品名</th>
                        <th class="border border-slate-200 px-2 py-1 text-right font-semibold w-14">個数</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="item in r.items" :key="item.id">
                        <td class="border border-slate-200 px-2 py-1 text-slate-800">{{ item.itemName }}</td>
                        <td class="border border-slate-200 px-2 py-1 text-right tabular-nums text-slate-800">{{ item.quantity }}</td>
                      </tr>
                    </tbody>
                  </table>
                </td>
                <td class="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                  {{ sumReservationQty(r) }} 個
                </td>
                <td class="px-3 py-2 text-right whitespace-nowrap">
                  <div class="inline-flex gap-1.5">
                    <button
                      type="button"
                      class="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                      @click="handleCopyPickupImage(r)"
                    >
                      受取画像をコピー
                    </button>
                    <button
                      type="button"
                      class="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      @click="startEdit(r)"
                    >
                      編集
                    </button>
                    <button
                      type="button"
                      class="rounded border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50"
                      @click="handleDelete(r)"
                    >
                      削除
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>
