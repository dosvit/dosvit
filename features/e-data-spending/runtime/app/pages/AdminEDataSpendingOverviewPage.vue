<script setup lang="ts">
import type { EDataSpendingSourceKind } from '@dosvit/contracts/e-data-spending'
import { useAsyncData, useHead } from 'nuxt/app'
import { ref } from 'vue'

import {
  eDataSpendingFreshnessLabel,
  formatEDataSpendingDateTime,
  formatEDataSpendingMoney,
} from '../../e-data-spending-view'
import { useEDataSpendingClient } from '../../use-e-data-spending-client'
import EDataSpendingAdminNav from '../components/EDataSpendingAdminNav.vue'

const client = useEDataSpendingClient()
const synchronizing = ref<EDataSpendingSourceKind | null>(null)
const synchronizationMessage = ref('')
const { data, error, pending, refresh } = await useAsyncData(
  'e-data-spending-admin-overview',
  () => client.admin.overview({}),
)
const runState = (value: 'running' | 'succeeded' | 'failed'): string =>
  ({ running: 'Виконується', succeeded: 'Успішно', failed: 'Помилка' })[value]
const requestSync = async (
  sourceKind: EDataSpendingSourceKind,
): Promise<void> => {
  synchronizing.value = sourceKind
  synchronizationMessage.value = ''
  try {
    await client.admin.requestSync({ sourceKind })
    synchronizationMessage.value =
      sourceKind === 'transaction'
        ? 'Оновлення транзакцій поставлено в чергу.'
        : 'Оновлення договорів поставлено в чергу.'
  } catch {
    synchronizationMessage.value =
      'Не вдалося поставити оновлення в чергу. Спробуйте ще раз.'
  } finally {
    synchronizing.value = null
  }
}
useHead({ title: 'Використання публічних коштів · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy spending-admin">
    <header class="dv-page-header"><div class="dv-page-header__text"><div><p class="dv-page-header__eyebrow">Прозорі фінанси</p><h1 class="dv-page-header__title">Використання коштів</h1></div></div></header>
    <EDataSpendingAdminNav />
    <section class="synchronization" aria-labelledby="spending-sync-title">
      <div><p>Офіційне джерело</p><h2 id="spending-sync-title">Оновлення даних</h2><span>Планове оновлення виконується автоматично. За потреби запустіть окреме джерело зараз.</span></div>
      <div class="synchronization-actions"><button type="button" :disabled="synchronizing !== null" @click="requestSync('transaction')">{{ synchronizing === 'transaction' ? 'Ставимо в чергу…' : 'Оновити транзакції' }}</button><button type="button" :disabled="synchronizing !== null" @click="requestSync('contract')">{{ synchronizing === 'contract' ? 'Ставимо в чергу…' : 'Оновити договори' }}</button></div>
      <p aria-live="polite">{{ synchronizationMessage }}</p>
    </section>
    <p v-if="pending" class="state">Завантажуємо стан…</p><section v-else-if="error" class="state" role="alert"><h2>Стан не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section>
    <template v-else-if="data">
      <section class="metrics"><article><span>Актуальні транзакції</span><strong>{{ data.current.transactions }}</strong><small>В історії: {{ data.retained.transactions }}</small></article><article><span>Актуальні договори</span><strong>{{ data.current.contracts }}</strong><small>В історії: {{ data.retained.contracts }}</small></article><article><span>Контрольні точки</span><strong>{{ data.checkpoints.length }}</strong><small>Окремо за типом і ЄДРПОУ</small></article></section>
      <section class="freshness"><article v-for="kind in (['transaction', 'contract'] as const)" :key="kind"><header><div><p>{{ kind === 'transaction' ? 'Транзакції' : 'Договори' }}</p><h2>{{ eDataSpendingFreshnessLabel(data.freshness[kind]) }}</h2></div><span>{{ formatEDataSpendingDateTime(data.freshness[kind].lastSuccessfulImportAt) }}</span></header><dl v-if="data.lastRuns[kind]"><div><dt>Стан запуску</dt><dd>{{ runState(data.lastRuns[kind]!.state) }}</dd></div><div><dt>Отримано</dt><dd>{{ data.lastRuns[kind]!.fetched }}</dd></div><div><dt>Прийнято</dt><dd>{{ data.lastRuns[kind]!.accepted }}</dd></div><div><dt>Оновлено</dt><dd>{{ data.lastRuns[kind]!.updated }}</dd></div><div><dt>Без змін</dt><dd>{{ data.lastRuns[kind]!.unchanged }}</dd></div><div><dt>Відхилено</dt><dd>{{ data.lastRuns[kind]!.rejected }}</dd></div></dl><p v-else>Запусків ще не було.</p></article></section>
      <section class="amounts"><article><h2>Суми транзакцій</h2><ul><li v-for="item in data.transactionAmounts" :key="item.currency"><span>{{ item.currency }}</span><strong>{{ formatEDataSpendingMoney(item.amount, item.currency) }}</strong></li></ul></article><article><h2>Суми договорів</h2><ul><li v-for="item in data.contractAmounts" :key="item.currency"><span>{{ item.currency }}</span><strong>{{ formatEDataSpendingMoney(item.amount, item.currency) }}</strong></li></ul></article></section>
    </template>
  </main>
</template>

<style scoped>.spending-admin > header p, .freshness header p, .synchronization > div:first-child > p { margin: 0; color: var(--dv-text); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }.spending-admin h1 { margin: var(--dv-space-1) 0 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }.synchronization { display: grid; grid-template-columns: 1fr auto; gap: var(--dv-space-3) var(--dv-space-6); align-items: center; padding: var(--dv-space-4); border: var(--dv-border-width) solid var(--dv-border); }.synchronization h2 { margin: var(--dv-space-1) 0; }.synchronization span { color: var(--dv-text-muted); }.synchronization > p { grid-column: 1 / -1; min-height: 1.3em; margin: 0; }.synchronization-actions { display: flex; flex-wrap: wrap; gap: var(--dv-space-2); }.synchronization button { min-height: 2.7rem; padding: var(--dv-space-2) var(--dv-space-3); border: 0; color: var(--dv-accent-contrast); background: var(--dv-accent); font: inherit; font-weight: var(--dv-weight-bold); }.synchronization button:disabled { opacity: .55; }.metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-3); }.metrics article { display: grid; gap: var(--dv-space-1); min-height: 9rem; padding: var(--dv-space-4); background: var(--dv-surface-sunken); }.metrics span { color: var(--dv-text-muted); font-weight: var(--dv-weight-bold); }.metrics strong { align-self: end; font-size: 3rem; }.metrics small { color: var(--dv-text-muted); }.freshness, .amounts { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--dv-space-3); }.freshness article, .amounts article { padding: var(--dv-space-4); border: var(--dv-border-width) solid var(--dv-border); }.freshness header { display: flex; justify-content: space-between; gap: var(--dv-space-4); }.freshness h2 { margin: var(--dv-space-1) 0 0; font-size: 1.35rem; }.freshness dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-2); margin: var(--dv-space-4) 0 0; }.freshness dl div { padding: var(--dv-space-2); background: var(--dv-surface-sunken); }.freshness dt { color: var(--dv-text-muted); font-size: var(--dv-text-2xs); }.freshness dd { margin: var(--dv-space-1) 0 0; font-weight: var(--dv-weight-bold); }.amounts h2 { margin-top: 0; }.amounts ul { display: grid; gap: var(--dv-space-2); margin: 0; padding: 0; list-style: none; }.amounts li { display: flex; justify-content: space-between; gap: var(--dv-space-4); padding: var(--dv-space-3); background: var(--dv-surface-sunken); }.state { padding: var(--dv-space-16) var(--dv-space-8); border: 1px dashed var(--dv-border-strong); text-align: center; }.state button { padding: var(--dv-space-3) var(--dv-space-3); border: 0; color: var(--dv-accent-contrast); background: var(--dv-accent); font: inherit; font-weight: var(--dv-weight-bold); }
@media (max-width: 58rem) { .metrics, .freshness, .amounts, .synchronization { grid-template-columns: 1fr; } .synchronization > p { grid-column: auto; } } @media (max-width: 38rem) { .freshness dl { grid-template-columns: 1fr 1fr; } }
</style>
