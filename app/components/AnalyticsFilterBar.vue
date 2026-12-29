<script setup lang="ts">
import { computed } from 'vue'
import type { EventItem } from '~/types/portal'

const props = defineProps<{
  events: EventItem[]
  eventId: string
  dateFrom: string
  dateTo: string
}>()

const emit = defineEmits<{
  'update:eventId': [value: string]
  'update:dateFrom': [value: string]
  'update:dateTo': [value: string]
  reset: []
}>()

const hasActiveFilters = computed(
  () => props.eventId !== 'all' || Boolean(props.dateFrom) || Boolean(props.dateTo),
)

const formatDate = (date: Date): string => {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const applyPreset = (preset: 'all' | 'thisMonth' | 'lastMonth' | 'last30' | 'thisYear') => {
  const now = new Date()
  if (preset === 'all') {
    emit('update:dateFrom', '')
    emit('update:dateTo', '')
    return
  }
  if (preset === 'thisMonth') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1)
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    emit('update:dateFrom', formatDate(start))
    emit('update:dateTo', formatDate(end))
    return
  }
  if (preset === 'lastMonth') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const end = new Date(now.getFullYear(), now.getMonth(), 0)
    emit('update:dateFrom', formatDate(start))
    emit('update:dateTo', formatDate(end))
    return
  }
  if (preset === 'last30') {
    const start = new Date(now)
    start.setDate(now.getDate() - 29)
    emit('update:dateFrom', formatDate(start))
    emit('update:dateTo', formatDate(now))
    return
  }
  if (preset === 'thisYear') {
    emit('update:dateFrom', `${now.getFullYear()}-01-01`)
    emit('update:dateTo', `${now.getFullYear()}-12-31`)
  }
}
</script>

<template>
  <div class="rounded-xl border border-slate-200 bg-white p-4">
    <div class="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div class="grid flex-1 gap-3 sm:grid-cols-3">
        <div>
          <label for="analytics-event-filter" class="mb-1 block text-[11px] font-medium text-slate-500">
            イベント指定
          </label>
          <select
            id="analytics-event-filter"
            data-testid="event-filter"
            :value="eventId"
            class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
            @change="emit('update:eventId', ($event.target as HTMLSelectElement).value)"
          >
            <option value="all">すべてのイベント</option>
            <option v-for="event in events" :key="event.id" :value="event.id">
              {{ event.name }}
            </option>
          </select>
        </div>

        <div>
          <label for="analytics-date-from" class="mb-1 block text-[11px] font-medium text-slate-500">
            期間（開始日）
          </label>
          <input
            id="analytics-date-from"
            data-testid="date-from"
            type="date"
            :value="dateFrom"
            class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
            @input="emit('update:dateFrom', ($event.target as HTMLInputElement).value)"
          />
        </div>

        <div>
          <label for="analytics-date-to" class="mb-1 block text-[11px] font-medium text-slate-500">
            期間（終了日）
          </label>
          <input
            id="analytics-date-to"
            data-testid="date-to"
            type="date"
            :value="dateTo"
            class="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
            @input="emit('update:dateTo', ($event.target as HTMLInputElement).value)"
          />
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
          @click="applyPreset('thisMonth')"
        >
          今月
        </button>
        <button
          type="button"
          class="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
          @click="applyPreset('lastMonth')"
        >
          先月
        </button>
        <button
          type="button"
          class="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
          @click="applyPreset('last30')"
        >
          直近30日
        </button>
        <button
          type="button"
          class="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
          @click="applyPreset('thisYear')"
        >
          今年
        </button>
        <button
          type="button"
          data-testid="filter-reset"
          :disabled="!hasActiveFilters"
          class="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          @click="emit('reset')"
        >
          条件クリア
        </button>
      </div>
    </div>
  </div>
</template>
