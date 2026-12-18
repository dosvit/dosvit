<script setup lang="ts">
import type { SurveyPublicLifecycle } from '@dosvit/contracts/survey'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import DateRangeField from '@dosvit/ui/filters/DateRangeField'
import FacetTagSelect from '@dosvit/ui/filters/FacetTagSelect'
import NumberRangeField from '@dosvit/ui/filters/NumberRangeField'
import { useAsyncData, useHead, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'
import { useSurveyClient } from '../../use-survey-client'
import SurveyCard from '../components/SurveyCard.vue'
import SurveyPublicNav from '../components/SurveyPublicNav.vue'

const client = useSurveyClient()
const route = useRoute()
const router = useRouter()
const stringQuery = (value: unknown): string =>
  typeof value === 'string' ? value : ''
const listQuery = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value])
    .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
    .map((item) => item.trim())
    .filter(Boolean)

const query = ref(stringQuery(route.query.q))
const lifecycle = ref<SurveyPublicLifecycle[]>(
  listQuery(route.query.status).filter(
    (item): item is SurveyPublicLifecycle =>
      item === 'active' || item === 'finished',
  ),
)
const categoryIds = ref(
  listQuery(route.query.categories ?? route.query.category),
)
const startsFrom = ref(stringQuery(route.query.from))
const startsTo = ref(stringQuery(route.query.to))
const order = ref<'recent' | 'oldest' | 'closing-soon'>(
  route.query.order === 'oldest' || route.query.order === 'closing-soon'
    ? route.query.order
    : 'recent',
)
const view = ref<'grid' | 'list'>(route.query.view === 'list' ? 'list' : 'grid')
const page = ref(Math.max(1, Number(route.query.page) || 1))

const input = () => ({
  query: query.value.trim(),
  lifecycle: lifecycle.value,
  categoryIds: categoryIds.value,
  startsFrom: startsFrom.value
    ? new Date(`${startsFrom.value}T00:00:00`).toISOString()
    : null,
  startsTo: startsTo.value
    ? new Date(`${startsTo.value}T23:59:59`).toISOString()
    : null,
  page: page.value,
  pageSize: 24,
  view: view.value,
  order: order.value,
})

const { data, error, pending, refresh } = await useAsyncData(
  'survey-public-list',
  async () => {
    const [list, overview] = await Promise.all([
      client.public.surveys.list(input()),
      client.public.overview({}),
    ])
    return { list, categories: overview.categories }
  },
)

const pages = computed(() =>
  data.value
    ? Math.max(1, Math.ceil(data.value.list.total / data.value.list.pageSize))
    : 1,
)

const apply = async (): Promise<void> => {
  page.value = 1
  await router.replace({
    query: {
      ...(query.value.trim() ? { q: query.value.trim() } : {}),
      ...(lifecycle.value.length ? { status: lifecycle.value.join(',') } : {}),
      ...(categoryIds.value.length
        ? { categories: categoryIds.value.join(',') }
        : {}),
      ...(startsFrom.value ? { from: startsFrom.value } : {}),
      ...(startsTo.value ? { to: startsTo.value } : {}),
      ...(order.value !== 'recent' ? { order: order.value } : {}),
      ...(view.value !== 'grid' ? { view: view.value } : {}),
    },
  })
  await refresh()
}

const reset = async (): Promise<void> => {
  query.value = ''
  lifecycle.value = []
  categoryIds.value = []
  startsFrom.value = ''
  startsTo.value = ''
  order.value = 'recent'
  view.value = 'grid'
  await apply()
}

const changePage = async (next: number): Promise<void> => {
  page.value = next
  await router.replace({ query: { ...route.query, page: String(next) } })
  await refresh()
  globalThis.scrollTo?.({ top: 0, behavior: 'smooth' })
}

const lifecycleOptions = [
  { value: 'active', label: 'Триває' },
  { value: 'finished', label: 'Завершено' },
]
const categoryOptions = computed(() =>
  (data.value?.categories ?? []).map((category) => ({
    value: category.id,
    label: category.name,
  })),
)
const startsRange = computed({
  get: () => ({ from: startsFrom.value, to: startsTo.value }),
  set: (next: { from: string; to: string }) => {
    startsFrom.value = next.from
    startsTo.value = next.to
  },
})

useHead({
  title: 'Усі опитування · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Каталог активних і завершених опитувань громади.',
    },
  ],
})
</script>

<template>
  <main class="survey-catalog">
    <SurveyPublicNav />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Каталог участі</p>
        <h1 class="dv-page-header__title">Усі опитування</h1>
      </div>
      <aside class="dv-page-header__aside dv-figure">
        <strong>{{ data?.list.total ?? '—' }}</strong>
        <span>знайдено за вашими умовами</span>
      </aside>
    </header>

    <form class="dv-filter-bar survey-catalog__filters" @submit.prevent="apply">
      <label class="dv-field dv-filter-bar__search">
        <span class="dv-label">Пошук</span>
        <input
          v-model="query"
          class="dv-input"
          type="search"
          maxlength="200"
          placeholder="Тема або ключове слово"
        />
      </label>
      <div class="dv-field">
        <span class="dv-label">Стан</span>
        <FacetTagSelect
          aria-label="Стан"
          v-model="lifecycle"
          :options="lifecycleOptions"
          placeholder="Будь-який"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Категорії</span>
        <FacetTagSelect
          aria-label="Категорії"
          v-model="categoryIds"
          :options="categoryOptions"
          placeholder="Усі категорії"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Початок</span>
        <DateRangeField v-model="startsRange" aria-label="Період початку" />
      </div>
      <div class="dv-field">
        <span class="dv-label">Порядок</span>
        <Select v-model="order">
          <SelectTrigger class="w-full" aria-label="Порядок">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="recent">Найновіші</SelectItem>
            <SelectItem value="oldest">Найстаріші</SelectItem>
            <SelectItem value="closing-soon">Скоро завершаться</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Застосувати</button>
        <button class="dv-btn" type="button" @click="reset">Скинути</button>
      </div>
    </form>

    <div class="dv-toolbar">
      <p aria-live="polite">
        {{ pending ? 'Оновлюємо…' : `Знайдено: ${data?.list.total ?? 0}` }}
      </p>
      <div class="dv-segmented" role="group" aria-label="Вигляд каталогу">
        <button class="dv-btn" type="button" :aria-pressed="view === 'grid'" @click="view = 'grid'; apply()">
          Картки
        </button>
        <button class="dv-btn" type="button" :aria-pressed="view === 'list'" @click="view = 'list'; apply()">
          Список
        </button>
      </div>
    </div>

    <section v-if="error" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Каталог тимчасово недоступний</h2>
      <p class="dv-empty__text">Спробуйте повторити пошук пізніше.</p>
    </section>
    <section v-else-if="!pending && !data?.list.items.length" class="dv-empty">
      <h2 class="dv-empty__title">За цими умовами нічого немає</h2>
      <button class="dv-btn" type="button" @click="reset">Очистити фільтри</button>
    </section>
    <section
      v-else
      class="survey-catalog__items"
      :class="`survey-catalog__items--${view}`"
      aria-label="Результати пошуку"
    >
      <SurveyCard v-for="survey in data?.list.items ?? []" :key="survey.id" :survey="survey" />
    </section>

    <nav v-if="pages > 1" class="dv-pagination" aria-label="Сторінки каталогу">
      <button class="dv-btn" type="button" :disabled="page <= 1" @click="changePage(page - 1)">
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        Назад
      </button>
      <span>Сторінка {{ page }} з {{ pages }}</span>
      <button class="dv-btn" type="button" :disabled="page >= pages" @click="changePage(page + 1)">
        Далі
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </button>
    </nav>
  </main>
</template>

<style scoped>
.survey-catalog {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-section-gap) 0 6rem;
  color: var(--dv-text);
}




.survey-catalog__items {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--dv-space-4);
}



.survey-catalog__items--list :deep(.survey-card) {
  min-height: 250px;
}

.survey-catalog button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}


@media (max-width: 980px) {
  .survey-catalog__items {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 620px) {
  .survey-catalog__items {
    grid-template-columns: 1fr;
  }

  .survey-catalog {
    width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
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
