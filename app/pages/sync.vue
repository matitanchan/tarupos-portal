<script setup lang="ts">
import { formatYen } from '~/utils/analytics'

const {
  syncDevices,
  conflicts,
  pendingStripeTransactions,
  unresolvedConflictsCount,
  resolveConflict,
} = useCircleContext()
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-slate-900">POS同期・競合解決</h1>
        <p class="mt-1 text-sm text-slate-500">端末ごとの同期ステータス、未同期キュー、マスタ競合の解決</p>
      </div>
      <StatusBadge
        v-if="unresolvedConflictsCount > 0"
        :label="`未解決の競合: ${unresolvedConflictsCount}件`"
        variant="danger"
      />
      <StatusBadge v-else label="すべての競合を解決済み" variant="success" />
    </div>

    <section class="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div class="border-b border-slate-200 px-5 py-3.5">
        <h2 class="text-sm font-semibold text-slate-900">連携 POS 端末</h2>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th class="px-5 py-3 font-medium">端末名</th>
              <th class="px-5 py-3 font-medium">サークル</th>
              <th class="px-5 py-3 font-medium">状態</th>
              <th class="px-5 py-3 font-medium">最終同期日時</th>
              <th class="px-5 py-3 font-medium text-right">未同期件数</th>
              <th class="px-5 py-3 font-medium">バージョン</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="device in syncDevices" :key="device.id" class="hover:bg-slate-50/70">
              <td class="px-5 py-3 font-medium text-slate-900">{{ device.name }}</td>
              <td class="px-5 py-3 text-slate-600">{{ device.circleName }}</td>
              <td class="px-5 py-3">
                <StatusBadge
                  :label="device.status"
                  :variant="device.status === 'オンライン' ? 'success' : device.status === '競合あり' ? 'danger' : 'warning'"
                />
              </td>
              <td class="px-5 py-3 tabular-nums text-xs text-slate-500">{{ device.lastSyncedAt }}</td>
              <td class="px-5 py-3 text-right font-semibold tabular-nums">{{ device.pendingCount }}</td>
              <td class="px-5 py-3 font-mono text-xs text-slate-500">{{ device.appVersion }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="rounded-xl border border-slate-200 bg-white">
      <div class="border-b border-slate-200 px-5 py-3.5">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-slate-900">保留中の Stripe 決済 (pending_stripe_transactions)</h2>
          <StatusBadge
            v-if="pendingStripeTransactions.length > 0"
            :label="`${pendingStripeTransactions.length}件 要確認`"
            variant="warning"
          />
          <StatusBadge v-else label="なし" variant="success" />
        </div>
      </div>
      <div class="divide-y divide-slate-100">
        <div
          v-for="pending in pendingStripeTransactions"
          :key="pending.id"
          class="flex flex-col justify-between gap-2 px-5 py-3.5 text-xs sm:flex-row sm:items-center"
        >
          <div>
            <p class="font-mono font-medium text-slate-800">{{ pending.paymentIntentId }}</p>
            <p class="mt-0.5 text-slate-500">
              リーダー: {{ pending.readerId }} / {{ pending.paymentMethodName }} / {{ pending.createdAt }}
            </p>
          </div>
          <span class="font-semibold tabular-nums text-slate-900">{{ formatYen(pending.amount) }}</span>
        </div>
      </div>
    </section>

    <section class="rounded-xl border border-slate-200 bg-white">
      <div class="border-b border-slate-200 px-5 py-3.5">
        <h2 class="text-sm font-semibold text-slate-900">マスタ競合リスト</h2>
      </div>
      <div class="divide-y divide-slate-100">
        <div
          v-for="conflict in conflicts"
          :key="conflict.id"
          class="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between"
        >
          <div class="space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <StatusBadge :label="conflict.entity" />
              <span class="text-sm font-semibold text-slate-900">{{ conflict.targetName }}</span>
              <span class="text-xs text-slate-500">{{ conflict.field }}</span>
              <StatusBadge v-if="conflict.resolved" :label="conflict.resolution === 'server' ? 'サーバー優先で解決' : 'ローカル優先で解決'" variant="success" />
            </div>
            <div class="grid gap-2 text-xs sm:grid-cols-2">
              <div class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <span class="block text-[10px] font-semibold uppercase text-slate-400">サーバー側 (SoT)</span>
                <span class="font-medium text-slate-800">{{ conflict.serverValue }}</span>
              </div>
              <div class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                <span class="block text-[10px] font-semibold uppercase text-amber-600">POS ローカル側</span>
                <span class="font-medium text-amber-900">{{ conflict.localValue }}</span>
              </div>
            </div>
          </div>

          <div v-if="!conflict.resolved" class="flex shrink-0 gap-2">
            <button
              type="button"
              class="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              @click="resolveConflict(conflict.id, 'server')"
            >
              サーバー優先
            </button>
            <button
              type="button"
              class="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
              @click="resolveConflict(conflict.id, 'local')"
            >
              ローカル優先
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
