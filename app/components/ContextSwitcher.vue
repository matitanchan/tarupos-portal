<script setup lang="ts">
import type { Circle, CircleContextId } from '~/types/portal'

withDefaults(
  defineProps<{
    modelValue: CircleContextId
    circles: Circle[]
    showAllOption?: boolean
  }>(),
  {
    showAllOption: true,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: CircleContextId]
}>()

const onChange = (event: Event) => {
  const target = event.target as HTMLSelectElement
  emit('update:modelValue', target.value)
}
</script>

<template>
  <div class="relative flex items-center">
    <label for="circle-context-select" class="sr-only">表示サークル切替</label>
    <select
      id="circle-context-select"
      :value="modelValue"
      class="h-9 w-full min-w-[190px] appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-sm font-medium text-slate-800 shadow-xs transition focus:border-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-200"
      @change="onChange"
    >
      <option v-if="showAllOption" value="all">すべてのサークル（合算）</option>
      <option v-for="circle in circles" :key="circle.id" :value="circle.id">
        {{ circle.name }}
      </option>
    </select>
    <svg
      class="pointer-events-none absolute right-2.5 h-4 w-4 text-slate-400"
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fill-rule="evenodd"
        d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
        clip-rule="evenodd"
      />
    </svg>
  </div>
</template>
