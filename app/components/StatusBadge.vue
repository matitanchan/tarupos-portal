<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    label: string
    variant?: 'default' | 'success' | 'warning' | 'danger' | 'info'
  }>(),
  {
    variant: 'default',
  },
)

const classes = computed(() => {
  switch (props.variant) {
    case 'success':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700'
    case 'warning':
      return 'border-amber-200 bg-amber-50 text-amber-800'
    case 'danger':
      return 'border-red-200 bg-red-50 text-red-700'
    case 'info':
      return 'border-sky-200 bg-sky-50 text-sky-700'
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700'
  }
})
</script>

<template>
  <span
    class="inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap"
    :class="classes"
  >
    {{ label }}
  </span>
</template>
