<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import DateRangeField from '@dosvit/ui/filters/DateRangeField'
import NumberRangeField from '@dosvit/ui/filters/NumberRangeField'
import { useAsyncData, useHead, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'

import {
  createEDataSpendingContractListInput,
  eDataSpendingFreshnessLabel,
  formatEDataSpendingDate,
  formatEDataSpendingDateTime,
  formatEDataSpendingMoney,
  parseEDataSpendingOwnerIds,
} from '../../e-data-spending-view'
import { useEDataSpendingClient } from '../../use-e-data-spending-client'
import EDataSpendingPublicNav from '../components/EDataSpendingPublicNav.vue'

const route = useRoute()
const contractForms = {
  one: 'договір',
  few: 'договори',
  many: 'договорів',
} as const
const router = useRouter()
const client = useEDataSpendingClient()
const queryText = (value: unknown): string =>
  typeof value === 'string' ? value : ''
const queryPage = (value: unknown): number => {
  const parsed = Number.parseInt(queryText(value), 10)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1
}
const parsedAmount = (() => {
  try {
    const value: unknown = JSON.parse(queryText(route.query.amount) || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
})()

const search = ref(queryText(route.query.q))
const ownerId = ref(parseEDataSpendingOwnerIds(route.query.owners)[0] ?? '')
const dateFrom = ref(queryText(route.query.dateFrom))
const dateTo = ref(queryText(route.query.dateTo))
const amountFrom = ref(
  typeof parsedAmount[0] === 'string' ? parsedAmount[0] : '',
)
const amountTo = ref(typeof parsedAmount[1] === 'string' ? parsedAmount[1] : '')
const currency = ref(queryText(route.query.currency))
const page = ref(queryPage(route.query.page))

/* A listbox item cannot carry an empty value, so "all institutions" and "any
   currency" travel as sentinels and are unwrapped again for the request. */
const ownerChoice = computed({
  get: () => ownerId.value || 'any',
  set: (next: string) => {
    ownerId.value = next === 'any' ? '' : next
  },
})
const currencyChoice = computed({
  get: () => currency.value || 'any',
  set: (next: string) => {
    currency.value = next === 'any' ? '' : next
  },
})

const input = () =>
  createEDataSpendingContractListInput({
    search: search.value,
    ownerIds: ownerId.value ? [ownerId.value] : [],
    dateFrom: dateFrom.value,
    dateTo: dateTo.value,
    amountFrom: amountFrom.value,
    amountTo: amountTo.value,
    currency: currency.value,
    page: page.value,
  })
const { data: facets } = await useAsyncData(
  'e-data-spending-contract-facets',
  () => client.public.contractFacets({}),
)
const { data, error, pending, refresh } = await useAsyncData(
  'e-data-spending-contracts',
  () => client.public.listContracts(input()),
)

const syncQuery = async (): Promise<void> => {
  const amounts =
    amountFrom.value || amountTo.value
      ? JSON.stringify([amountFrom.value, amountTo.value])
      : undefined
  await router.replace({
    query: {
      ...(search.value.trim() ? { q: search.value.trim() } : {}),
      ...(ownerId.value ? { owners: JSON.stringify([ownerId.value]) } : {}),
      ...(dateFrom.value ? { dateFrom: dateFrom.value } : {}),
      ...(dateTo.value ? { dateTo: dateTo.value } : {}),
      ...(amounts ? { amount: amounts } : {}),
      ...(currency.value ? { currency: currency.value } : {}),
      ...(page.value > 1 ? { page: String(page.value) } : {}),
    },
  })
}
const apply = async (): Promise<void> => {
  page.value = 1
  await syncQuery()
  await refresh()
}
const reset = async (): Promise<void> => {
  search.value = ''
  ownerId.value = ''
  dateFrom.value = ''
  dateTo.value = ''
  amountFrom.value = ''
  amountTo.value = ''
  currency.value = ''
  await apply()
}
const movePage = async (next: number): Promise<void> => {
  page.value = next
  await syncQuery()
  await refresh()
}

const signedRange = computed({
  get: () => ({ from: dateFrom.value, to: dateTo.value }),
  set: (next: { from: string; to: string }) => {
    dateFrom.value = next.from
    dateTo.value = next.to
  },
})
const amountRange = computed({
  get: () => ({ min: amountFrom.value, max: amountTo.value }),
  set: (next: { min: string; max: string }) => {
    amountFrom.value = next.min
    amountTo.value = next.max
  },
})

useHead({ title: 'Договори публічних коштів · DOSVIT' })
</script>

<template>
  <main class="contracts-page">
    <EDataSpendingPublicNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Прозорі фінанси</p><h1 class="dv-page-header__title">Договори</h1><p class="dv-page-header__lead">Оприлюднені договори розпорядників коштів громади.</p></div></header>
    <form class="dv-filter-bar filters" role="search" @submit.prevent="apply">
      <label class="dv-field dv-filter-bar__search"><span class="dv-label">Пошук за предметом, підставою або номером</span><input class="dv-input" v-model="search" type="search" maxlength="300" /></label>
      <div class="dv-field">
        <span class="dv-label">Установа громади</span>
        <Select v-model="ownerChoice">
          <SelectTrigger class="w-full" aria-label="Установа громади">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Усі установи</SelectItem>
            <SelectItem v-for="item in facets?.owners ?? []" :key="`${item.owner.kind}:${item.owner.id}`" :value="item.owner.id">
              {{ item.owner.title }} ({{ item.count }})
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-field"><span class="dv-label">Дата підписання</span><DateRangeField v-model="signedRange" aria-label="Період підписання" /></div>
      <div class="dv-field"><span class="dv-label">Сума</span><NumberRangeField v-model="amountRange" unit="₴" /></div>
      <div class="dv-field">
        <span class="dv-label">Валюта</span>
        <Select v-model="currencyChoice">
          <SelectTrigger class="w-full" aria-label="Валюта">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Усі валюти</SelectItem>
            <SelectItem v-for="item in facets?.currencies ?? []" :key="item.currency" :value="item.currency">
              {{ item.currency }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-filter-bar__actions"><button class="dv-btn is-primary" type="submit">Застосувати</button><button type="button" class="dv-btn" @click="reset">Очистити</button></div>
    </form>
    <p v-if="pending" class="state">Завантажуємо договори…</p><section v-else-if="error" class="state" role="alert"><h2>Договори не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section>
    <template v-else-if="data">
      <div class="result"><strong>{{ data.total }} {{ ukrainianPlural(data.total, contractForms) }}</strong><span>{{ eDataSpendingFreshnessLabel(data.freshness) }} · {{ formatEDataSpendingDateTime(data.freshness.lastSuccessfulImportAt) }}</span></div>
      <section v-if="data.items.length" class="cards" aria-label="Перелік договорів">
        <article v-for="contract in data.items" :key="contract.id" class="dv-card card">
          <header><div><p>№ {{ contract.documentNumber }} · {{ formatEDataSpendingDate(contract.documentDate) }}</p><h2>{{ contract.subject }}</h2></div><strong>{{ formatEDataSpendingMoney(contract.amount.amount, contract.amount.currency) }}</strong></header>
          <p v-if="contract.reason" class="reason">{{ contract.reason }}</p><p v-else class="reason">Закупівля</p>
          <dl><div><dt>Підписано</dt><dd>{{ formatEDataSpendingDate(contract.signedDate) }}</dd></div><div><dt>Контрагенти</dt><dd>{{ contract.contractors.map(({ displayName }) => displayName).join(', ') || 'Не вказано' }}</dd></div></dl>
          <footer><span v-for="owner in contract.owners" :key="`${owner.kind}:${owner.id}`">{{ owner.title }}</span><a v-if="contract.externalUrl" :href="contract.externalUrl" target="_blank" rel="noopener noreferrer">Офіційний запис <Icon name="lucide:arrow-up-right" aria-hidden="true" /></a></footer>
        </article>
      </section><section v-else class="state"><h2>Нічого не знайдено</h2><p>Змініть або очистьте фільтри.</p></section>
      <nav class="pager" aria-label="Сторінки договорів"><button type="button" :disabled="data.page <= 1" @click="movePage(data.page - 1)"><Icon name="lucide:arrow-left" aria-hidden="true" /> Назад</button><button type="button" :disabled="data.page * data.pageSize >= data.total" @click="movePage(data.page + 1)">Далі <Icon name="lucide:arrow-right" aria-hidden="true" /></button></nav>
    </template>
  </main>
</template>

<style scoped>
.contracts-page { display: grid; gap: var(--dv-space-6); width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-space-5) 0 var(--dv-space-20); color: var(--dv-text); }
.card header p { margin: 0; color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }.result { color: var(--dv-text-muted); }.state button, .pager button { min-height: 2.7rem; padding: var(--dv-space-2) var(--dv-space-3); border: 0; color: var(--dv-text-inverse); background: var(--dv-surface-inverse); font: inherit; font-weight: var(--dv-weight-bold); cursor: pointer; }.result, .pager { display: flex; justify-content: space-between; gap: var(--dv-space-4); }.result strong { color: var(--dv-text); }.cards { display: grid; gap: var(--dv-space-3); }.card { display: grid; gap: var(--dv-space-4); padding: var(--dv-space-5); }.card header { display: flex; justify-content: space-between; gap: var(--dv-space-4); }.card h2 { max-width: 48rem; margin: var(--dv-space-1) 0 0; font-size: 1.35rem; }.card header > strong { white-space: nowrap; }.reason { margin: 0; color: var(--dv-text-subtle); }.card dl { display: grid; grid-template-columns: .35fr 1fr; gap: var(--dv-space-3); margin: 0; }.card dd { margin: var(--dv-space-1) 0 0; }.card footer { display: flex; flex-wrap: wrap; gap: var(--dv-space-2); align-items: center; }.card footer span { padding: .35rem var(--dv-space-2); background: var(--dv-surface-sunken); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); border-radius: var(--dv-radius-sm); }.card footer a { margin-left: auto; color: var(--dv-text); font-weight: var(--dv-weight-bold); }.state { padding: var(--dv-space-16) var(--dv-space-8); border: 1px dashed var(--dv-border-strong); text-align: center; }.pager { justify-content: flex-end; }.pager button:disabled { color: var(--dv-text-muted); background: var(--dv-surface-sunken); cursor: not-allowed; }
@media (max-width: 48rem) { .result, .card header { flex-direction: column; }.card dl { grid-template-columns: 1fr; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
