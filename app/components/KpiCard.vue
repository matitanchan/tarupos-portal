<script setup lang="ts">
defineProps<{
  label: string
  value: string
  hint?: string
  tone?: 'default' | 'positive' | 'warning' | 'danger'
}>()
</script>

<template>
  <div class="rounded-xl border border-slate-200 bg-white p-5">
    <p class="text-xs font-medium text-slate-500">{{ label }}</p>
    <p
      class="mt-2 text-2xl font-semibold tracking-tight tabular-nums"
      :class="{
        'text-slate-900': !tone || tone === 'default',
        'text-emerald-700': tone === 'positive',
        'text-amber-700': tone === 'warning',
        'text-red-700': tone === 'danger',
      }"
    >
      {{ value }}
    </p>
    <p v-if="hint" class="mt-1.5 text-xs text-slate-500">{{ hint }}</p>
  </div>
</template>
