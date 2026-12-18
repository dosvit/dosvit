<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import DateRangeField from '@dosvit/ui/filters/DateRangeField'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'

import {
  formatProzorroDateTime,
  formatProzorroMoney,
  prozorroStatusGroupLabels,
  prozorroStatusLabel,
} from '../../prozorro-tenders-view'
import { useProzorroTendersClient } from '../../use-prozorro-tenders-client'
import ProzorroPublicNav from '../components/ProzorroPublicNav.vue'

const client = useProzorroTendersClient()
const procurementForms = {
  one: 'закупівля',
  few: 'закупівлі',
  many: 'закупівель',
} as const
const startsFrom = ref('')
const startsTo = ref('')

const request = () => ({
  ...(startsFrom.value
    ? { tenderStartsFrom: `${startsFrom.value}T00:00:00.000Z` }
    : {}),
  ...(startsTo.value
    ? { tenderStartsTo: `${startsTo.value}T23:59:59.999Z` }
    : {}),
})

const { data, error, pending, refresh } = await useAsyncData(
  'prozorro-tenders-statistics',
  () => client.public.statistics(request()),
)

const apply = (): Promise<void> => refresh()

const reset = (): Promise<void> => {
  startsFrom.value = ''
  startsTo.value = ''
  return refresh()
}

const startsRange = computed({
  get: () => ({ from: startsFrom.value, to: startsTo.value }),
  set: (next: { from: string; to: string }) => {
    startsFrom.value = next.from
    startsTo.value = next.to
  },
})

useHead({ title: 'Статистика Prozorro · DOSVIT' })
</script>

<template>
  <main class="prozorro-stats">
    <ProzorroPublicNav />
    <header><p>Аналітика</p><h1>Статистика закупівель</h1></header>
    <form class="dv-filter-bar prozorro-stats__filters" @submit.prevent="apply">
      <div class="dv-field"><span class="dv-label">Початок прийому</span><DateRangeField v-model="startsRange" aria-label="Період початку прийому" /></div>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Застосувати</button>
        <button class="dv-btn" type="button" @click="reset">Очистити</button>
      </div>
    </form>
    <p v-if="pending" class="state">Рахуємо статистику…</p>
    <section v-else-if="error" class="state" role="alert"><h2>Статистику не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section>
    <template v-else-if="data">
      <p class="prozorro-stats__freshness">{{ data.total }} {{ ukrainianPlural(data.total, procurementForms) }} · імпорт {{ formatProzorroDateTime(data.lastSuccessfulImportAt) }}</p>
      <section class="prozorro-stats__groups" aria-label="Закупівлі за станом">
        <article v-for="group in data.groups" :key="group.group">
          <span>{{ prozorroStatusGroupLabels[group.group] }}</span>
          <strong>{{ group.count }}</strong>
          <small v-for="money in group.valueByCurrency" :key="money.currency">{{ formatProzorroMoney(money.amount, money.currency) }}</small>
        </article>
      </section>
      <div class="prozorro-stats__tables">
        <section><h2>За статусом</h2><table><tbody><tr v-for="item in data.byStatus" :key="item.status"><th>{{ prozorroStatusLabel(item.status) }}</th><td>{{ item.count }}</td></tr></tbody></table></section>
        <section><h2>За кодом ЄДРПОУ</h2><table><thead><tr><th>ЄДРПОУ</th><th>Активні</th><th>Завершені</th></tr></thead><tbody><tr v-for="item in data.byEdrpou" :key="item.edrpou"><th>{{ item.edrpou }}</th><td>{{ item.active }}</td><td>{{ item.completed }}</td></tr></tbody></table></section>
      </div>
    </template>
  </main>
</template>

<style scoped>
.prozorro-stats { display: grid; gap: var(--dv-space-6); width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-space-5) 0 var(--dv-space-20); color: var(--dv-text); }
.prozorro-stats > header { padding: var(--dv-section-gap) 0 1rem; }
.prozorro-stats > header p { margin: 0; color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.prozorro-stats h1 { margin: var(--dv-space-2) 0 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.prozorro-stats__freshness { margin: 0; color: var(--dv-text-muted); }
.prozorro-stats__groups { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--dv-space-3); }
.prozorro-stats__groups article { display: grid; gap: var(--dv-space-1); min-height: 10rem; padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.prozorro-stats__groups span { color: var(--dv-text-muted); font-weight: var(--dv-weight-bold); }
.prozorro-stats__groups strong { align-self: end; font-size: 3.3rem; letter-spacing: var(--dv-tracking-tight); }
.prozorro-stats__groups small { color: var(--dv-text); font-weight: var(--dv-weight-bold); }
.prozorro-stats__tables { display: grid; grid-template-columns: 1fr 1fr; gap: var(--dv-space-6); }
.prozorro-stats__tables section { overflow-x: auto; }
.prozorro-stats__tables table { width: 100%; border-collapse: collapse; }
.prozorro-stats__tables th,
.prozorro-stats__tables td { padding: var(--dv-space-3); border-bottom: var(--dv-border-width) solid var(--dv-border); text-align: left; }
.prozorro-stats__tables td { text-align: right; font-weight: var(--dv-weight-bold); }
.state { padding: var(--dv-space-16) var(--dv-space-8); border: 1px dashed var(--dv-border-strong); text-align: center; }
@media (max-width: 62rem) { .prozorro-stats__groups { grid-template-columns: repeat(2, minmax(0, 1fr)); } .prozorro-stats__tables { grid-template-columns: 1fr; } }
@media (max-width: 36rem) { .prozorro-stats__groups { grid-template-columns: 1fr; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
