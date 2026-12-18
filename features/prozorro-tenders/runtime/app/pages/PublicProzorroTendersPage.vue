<script setup lang="ts">
import type { ProzorroTenderStatusGroup } from '@dosvit/contracts/prozorro-tenders'
import { ukrainianPlural } from '@dosvit/localization'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'
import type { Ref, WritableComputedRef } from 'vue'

import {
  createProzorroTenderListInput,
  formatProzorroDateTime,
  prozorroProcurementTypeLabel,
  prozorroStatusGroupLabels,
} from '../../prozorro-tenders-view'
import { useProzorroTendersClient } from '../../use-prozorro-tenders-client'
import ProzorroPublicNav from '../components/ProzorroPublicNav.vue'
import ProzorroTenderCard from '../components/ProzorroTenderCard.vue'

const client = useProzorroTendersClient()
const procurementForms = {
  one: 'закупівля',
  few: 'закупівлі',
  many: 'закупівель',
} as const
const query = ref('')
const ownerId = ref('')
const statusGroup = ref<ProzorroTenderStatusGroup | ''>('')
const procurementMethodType = ref('')
const page = ref(1)

/*
 * A listbox item cannot carry an empty value, so "no filter" travels through
 * the control as a sentinel and is unwrapped again for the request.
 */
const ANY = 'any'
const anyOr = <Value extends string>(
  source: Ref<Value | ''>,
): WritableComputedRef<string> =>
  computed({
    get: () => source.value || ANY,
    set: (next: string) => {
      source.value = (next === ANY ? '' : next) as Value | ''
    },
  })

const ownerChoice = anyOr(ownerId)
const statusGroupChoice = anyOr(statusGroup)
const procurementMethodTypeChoice = anyOr(procurementMethodType)

const { data: facets } = await useAsyncData('prozorro-tenders-facets', () =>
  client.public.facets({}),
)
const { data, error, pending, refresh } = await useAsyncData(
  'prozorro-tenders-list',
  () =>
    client.public.list(
      createProzorroTenderListInput({
        query: query.value,
        ownerId: ownerId.value,
        statusGroup: statusGroup.value,
        procurementMethodType: procurementMethodType.value,
        page: page.value,
      }),
    ),
)

const apply = (): Promise<void> => {
  page.value = 1
  return refresh()
}

const reset = (): Promise<void> => {
  query.value = ''
  ownerId.value = ''
  statusGroup.value = ''
  procurementMethodType.value = ''
  return apply()
}

const movePage = (next: number): Promise<void> => {
  page.value = next
  return refresh()
}

useHead({ title: 'Закупівлі Prozorro · DOSVIT' })
</script>

<template>
  <main class="dv-page dv-stack prozorro-page">
    <ProzorroPublicNav />
    <header class="dv-masthead prozorro-page__hero">
      <p class="dv-masthead__eyebrow">Відкриті дані</p>
      <h1 class="dv-masthead__title">Закупівлі Prozorro</h1>
      <span class="dv-masthead__lead">Перевіряйте закупівлі установ і підприємств громади.</span>
    </header>

    <form class="dv-filter-bar prozorro-page__filters" role="search" @submit.prevent="apply">
      <label class="dv-field dv-filter-bar__search">
        <span class="dv-label">Пошук за назвою, номером або ЄДРПОУ</span>
        <input class="dv-input" v-model="query" type="search" maxlength="200" placeholder="Наприклад, освітлення" />
      </label>
      <div class="dv-field">
        <span class="dv-label">Замовник</span>
        <Select v-model="ownerChoice">
          <SelectTrigger class="w-full" aria-label="Замовник">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Усі замовники</SelectItem>
            <SelectItem v-for="item in facets?.owners ?? []" :key="item.owner.id" :value="item.owner.id">
              {{ item.owner.title }} ({{ item.count }})
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-field">
        <span class="dv-label">Стан</span>
        <Select v-model="statusGroupChoice">
          <SelectTrigger class="w-full" aria-label="Стан">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Усі стани</SelectItem>
            <SelectItem v-for="(label, value) in prozorroStatusGroupLabels" :key="value" :value="value">{{ label }}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-field">
        <span class="dv-label">Тип процедури</span>
        <Select v-model="procurementMethodTypeChoice">
          <SelectTrigger class="w-full" aria-label="Тип процедури">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Усі типи</SelectItem>
            <SelectItem v-for="item in facets?.procurementMethodTypes ?? []" :key="item.value" :value="item.value">
              {{ prozorroProcurementTypeLabel(item.value) }} ({{ item.count }})
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Застосувати</button>
        <button class="dv-btn" type="button" @click="reset">Очистити</button>
      </div>
    </form>

    <p v-if="pending" class="dv-state" aria-live="polite">Завантажуємо закупівлі…</p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Закупівлі не завантажено</h2>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
    </section>
    <template v-else-if="data">
      <div class="prozorro-page__result">
        <strong>
          {{ data.total }} {{ ukrainianPlural(data.total, procurementForms) }}
        </strong>
        <span>Останній успішний імпорт: {{ formatProzorroDateTime(data.lastSuccessfulImportAt) }}</span>
      </div>
      <section v-if="data.items.length" class="dv-grid prozorro-page__grid" aria-label="Перелік закупівель">
        <ProzorroTenderCard v-for="tender in data.items" :key="tender.id" :tender="tender" />
      </section>
      <section v-else class="dv-empty">
        <h2 class="dv-empty__title">Нічого не знайдено</h2>
        <p class="dv-empty__text">Змініть пошук або очистьте фільтри.</p>
      </section>
      <nav class="dv-pagination" aria-label="Сторінки закупівель">
        <button class="dv-btn" type="button" :disabled="data.page <= 1" @click="movePage(data.page - 1)">
          <Icon name="lucide:arrow-left" aria-hidden="true" />
          Назад
        </button>
        <button class="dv-btn" type="button" :disabled="data.page * data.pageSize >= data.total" @click="movePage(data.page + 1)">
          Далі
          <Icon name="lucide:arrow-right" aria-hidden="true" />
        </button>
      </nav>
    </template>
  </main>
</template>

<style scoped>
.prozorro-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--dv-space-6);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-space-5) 0 var(--dv-space-20);
  color: var(--dv-text);
}

.prozorro-page__hero { max-width: 62rem; padding: var(--dv-section-gap) 0 1rem; }
.prozorro-page__hero p { margin: 0; color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.prozorro-page__hero h1 { margin: var(--dv-space-3) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.prozorro-page__hero span { color: var(--dv-text-muted); font-size: var(--dv-text-lg); }
.prozorro-page__result { display: flex; justify-content: space-between; gap: var(--dv-space-4); color: var(--dv-text-muted); }
.prozorro-page__result strong { color: var(--dv-text); }
.prozorro-page__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--dv-space-4); }

@media (max-width: 44rem) {
  .prozorro-page__filters,
  .prozorro-page__grid { grid-template-columns: 1fr; }
  .prozorro-page__result { flex-direction: column; }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
