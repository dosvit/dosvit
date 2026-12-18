<script setup lang="ts">
import type { AppealType } from '@dosvit/contracts/appeals'
import { ukrainianPlural } from '@dosvit/localization'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { useAsyncData, useHead } from 'nuxt/app'
import { ref } from 'vue'

import {
  appealTypeLabels,
  createPublicAppealListInput,
} from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealCard from '../components/AppealCard.vue'
import AppealsPublicNav from '../components/AppealsPublicNav.vue'

const client = useAppealsClient()
const appealForms = {
  one: 'звернення',
  few: 'звернення',
  many: 'звернень',
} as const
const query = ref('')
const types = ref<AppealType[]>([])
const sort = ref<'created-desc' | 'created-asc' | 'updated-desc'>(
  'created-desc',
)
const mapOnly = ref(false)
const page = ref(1)

const { data, error, pending, refresh } = await useAsyncData(
  'appeals-public-list',
  () =>
    client.public.list(
      createPublicAppealListInput({
        query: query.value,
        types: types.value,
        page: page.value,
        sort: sort.value,
        hasMapPosition: mapOnly.value ? true : null,
      }),
    ),
)

const submitFilters = (): Promise<void> => {
  page.value = 1
  return refresh()
}

const movePage = (next: number): Promise<void> => {
  page.value = next
  return refresh()
}

useHead({ title: 'Відкриті звернення · DOSVIT' })
</script>

<template>
  <main class="dv-page dv-stack appeals-list">
    <AppealsPublicNav />
    <header class="appeals-list__heading">
      <p>Відкритий журнал</p>
      <h1>Публічні звернення</h1>
      <span>Приватні звернення ніколи не потрапляють до цього каталогу.</span>
    </header>

    <form class="dv-filter-bar appeals-list__filters" role="search" @submit.prevent="submitFilters">
      <label class="dv-field dv-filter-bar__search">
        <span class="dv-label">Пошук за номером або текстом</span>
        <input class="dv-input" v-model="query" type="search" maxlength="200" placeholder="Наприклад, освітлення" />
      </label>
      <fieldset class="dv-fieldset dv-filter-bar__wide">
        <legend class="dv-fieldset__legend">Тип звернення</legend>
        <label class="dv-check" v-for="(label, value) in appealTypeLabels" :key="value">
          <input v-model="types" type="checkbox" :value="value" />
          <span>{{ label }}</span>
        </label>
      </fieldset>
      <div class="dv-field">
        <span class="dv-label">Сортування</span>
        <Select v-model="sort">
          <SelectTrigger class="w-full" aria-label="Сортування">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="created-desc">Спочатку нові</SelectItem>
            <SelectItem value="created-asc">Спочатку старі</SelectItem>
            <SelectItem value="updated-desc">Нещодавно оновлені</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <label class="dv-check appeals-list__map">
        <input v-model="mapOnly" type="checkbox" />
        <span>Лише з позначкою на мапі</span>
      </label>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Застосувати</button>
      </div>
    </form>

    <p v-if="pending" class="dv-state" aria-live="polite">Шукаємо звернення…</p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Каталог не завантажено</h2>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
    </section>
    <template v-else-if="data">
      <div class="appeals-list__result-head">
        <strong>
          {{ data.total }} {{ ukrainianPlural(data.total, appealForms) }}
        </strong>
        <span>Сторінка {{ data.page }}</span>
      </div>
      <section v-if="data.items.length" class="dv-grid appeals-list__grid" aria-label="Результати пошуку">
        <AppealCard v-for="appeal in data.items" :key="appeal.id" :appeal="appeal" />
      </section>
      <section v-else class="dv-empty">
        <h2 class="dv-empty__title">Нічого не знайдено</h2>
        <p class="dv-empty__text">Змініть пошук або очистьте фільтри.</p>
      </section>
      <nav class="dv-pagination" aria-label="Сторінки каталогу">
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
.appeals-list {
  display: grid;
  gap: var(--dv-space-8);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-space-5) 0 var(--dv-space-20);
  color: var(--dv-text);
}

.appeals-list__heading {
  max-width: 58rem;
  padding: var(--dv-section-gap) 0 2rem;
}

.appeals-list__heading p {
  margin: 0;
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.appeals-list h1 {
  margin: var(--dv-space-3) 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.appeals-list__heading span {
  color: var(--dv-text-muted);
}
.appeals-list__result-head {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-4);
  color: var(--dv-text-muted);
}

.appeals-list__result-head strong {
  color: var(--dv-text);
}

.appeals-list__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

@media (max-width: 70rem) {
  .appeals-list__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 42rem) {
  .appeals-list__grid {
    grid-template-columns: 1fr;
  }


}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
