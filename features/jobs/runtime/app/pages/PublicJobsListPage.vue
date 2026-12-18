<script setup lang="ts">
import type { JobEmploymentType, JobVacancyState } from '@dosvit/contracts/jobs'
import { ukrainianPlural } from '@dosvit/localization'
import DateRangeField from '@dosvit/ui/filters/DateRangeField'
import FacetTagSelect from '@dosvit/ui/filters/FacetTagSelect'
import NumberRangeField from '@dosvit/ui/filters/NumberRangeField'
import { useAsyncData, useHead, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'
import { jobEmploymentTypeLabels, jobOrganizationLabel } from '../../jobs-view'
import { useJobsClient } from '../../use-jobs-client'
import JobsPublicNav from '../components/JobsPublicNav.vue'
import JobVacancyCard from '../components/JobVacancyCard.vue'

const client = useJobsClient()
const catalogOfferForms = {
  one: 'пропозиція у каталозі',
  few: 'пропозиції у каталозі',
  many: 'пропозицій у каталозі',
} as const
const route = useRoute()
const router = useRouter()
const strings = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value])
    .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
    .filter(Boolean)

const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const categoryIds = ref(strings(route.query.categories))
const employmentTypes = ref<JobEmploymentType[]>(
  strings(route.query.employment).filter(
    (value): value is JobEmploymentType =>
      value === 'full-time' ||
      value === 'part-time' ||
      value === 'internship' ||
      value === 'remote' ||
      value === 'project',
  ),
)
const territorialUnitIds = ref(strings(route.query.territories))
const ownerIds = ref(strings(route.query.owners))
const states = ref<JobVacancyState[]>(
  strings(route.query.state).filter(
    (value): value is JobVacancyState =>
      value === 'published' || value === 'archived',
  ),
)
const salaryMin = ref(
  typeof route.query.salaryFrom === 'string' ? route.query.salaryFrom : '',
)
const salaryMax = ref(
  typeof route.query.salaryTo === 'string' ? route.query.salaryTo : '',
)
const closeFrom = ref(
  typeof route.query.deadlineFrom === 'string' ? route.query.deadlineFrom : '',
)
const closeTo = ref(
  typeof route.query.deadlineTo === 'string' ? route.query.deadlineTo : '',
)
const view = ref<'grid' | 'list'>(route.query.view === 'list' ? 'list' : 'grid')
const page = ref(Math.max(1, Number(route.query.page) || 1))

const request = () => ({
  query: query.value.trim(),
  categoryIds: categoryIds.value,
  employmentTypes: employmentTypes.value,
  territorialUnitIds: territorialUnitIds.value,
  ownerIds: ownerIds.value,
  salaryMin: /^[1-9][0-9]*$/u.test(salaryMin.value) ? salaryMin.value : null,
  salaryMax: /^[1-9][0-9]*$/u.test(salaryMax.value) ? salaryMax.value : null,
  applicationsCloseFrom: closeFrom.value
    ? new Date(`${closeFrom.value}T00:00:00`).toISOString()
    : null,
  applicationsCloseTo: closeTo.value
    ? new Date(`${closeTo.value}T23:59:59`).toISOString()
    : null,
  states: states.value.filter(
    (state): state is 'published' | 'archived' => state !== 'draft',
  ),
  page: page.value,
  pageSize: 24,
  view: view.value,
})

const { data, error, pending, refresh } = await useAsyncData(
  'jobs-public-list',
  async () => {
    const [list, facets] = await Promise.all([
      client.vacancies.list(request()),
      client.vacancies.facets({}),
    ])
    return { list, facets }
  },
)

const pageCount = computed(() =>
  data.value
    ? Math.max(1, Math.ceil(data.value.list.total / data.value.list.pageSize))
    : 1,
)

const apply = async (): Promise<void> => {
  page.value = 1
  await router.replace({
    query: {
      ...(query.value.trim() ? { q: query.value.trim() } : {}),
      ...(categoryIds.value.length
        ? { categories: categoryIds.value.join(',') }
        : {}),
      ...(employmentTypes.value.length
        ? { employment: employmentTypes.value.join(',') }
        : {}),
      ...(territorialUnitIds.value.length
        ? { territories: territorialUnitIds.value.join(',') }
        : {}),
      ...(ownerIds.value.length ? { owners: ownerIds.value.join(',') } : {}),
      ...(states.value.length ? { state: states.value.join(',') } : {}),
      ...(salaryMin.value ? { salaryFrom: salaryMin.value } : {}),
      ...(salaryMax.value ? { salaryTo: salaryMax.value } : {}),
      ...(closeFrom.value ? { deadlineFrom: closeFrom.value } : {}),
      ...(closeTo.value ? { deadlineTo: closeTo.value } : {}),
      ...(view.value === 'list' ? { view: 'list' } : {}),
    },
  })
  await refresh()
}

const reset = async (): Promise<void> => {
  query.value = ''
  categoryIds.value = []
  employmentTypes.value = []
  territorialUnitIds.value = []
  ownerIds.value = []
  states.value = []
  salaryMin.value = ''
  salaryMax.value = ''
  closeFrom.value = ''
  closeTo.value = ''
  await apply()
}

const changePage = async (next: number): Promise<void> => {
  page.value = next
  await router.replace({ query: { ...route.query, page: String(next) } })
  await refresh()
  globalThis.scrollTo?.({ top: 0, behavior: 'smooth' })
}

/*
 * The query parameters stay flat; the range controls take one object each, so
 * they are bridged rather than reshaping the request.
 */
const categoryOptions = computed(() =>
  (data.value?.facets.categories ?? []).map((category) => ({
    value: category.id,
    label: category.name,
  })),
)
const employmentOptions = computed(() =>
  (data.value?.facets.employmentTypes ?? []).map((type) => ({
    value: type,
    label: jobEmploymentTypeLabels[type],
  })),
)
const territoryOptions = computed(() =>
  (data.value?.facets.territorialUnits ?? []).map((unit) => ({
    value: unit.id,
    label: unit.label,
  })),
)
const ownerOptions = computed(() =>
  (data.value?.facets.owners ?? []).map((owner) => ({
    value:
      owner.kind === 'community-structure-unit'
        ? owner.unit.id
        : owner.enterprise.id,
    label: jobOrganizationLabel(owner),
  })),
)
const stateOptions = [
  { value: 'published', label: 'Актуальні' },
  { value: 'archived', label: 'Архівні' },
]
const salaryRange = computed({
  get: () => ({ min: salaryMin.value, max: salaryMax.value }),
  set: (next: { min: string; max: string }) => {
    salaryMin.value = next.min
    salaryMax.value = next.max
  },
})
const closeRange = computed({
  get: () => ({ from: closeFrom.value, to: closeTo.value }),
  set: (next: { from: string; to: string }) => {
    closeFrom.value = next.from
    closeTo.value = next.to
  },
})

useHead({ title: 'Вакансії громади · DOSVIT' })
</script>

<template>
  <main class="jobs-list">
    <JobsPublicNav />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Робота у громаді</p>
        <h1 class="dv-page-header__title">Відкриті вакансії</h1>
      </div>
      <aside class="dv-page-header__aside dv-figure"><strong>{{ data?.list.total ?? '—' }}</strong><span>{{ ukrainianPlural(data?.list.total ?? 0, catalogOfferForms) }}</span></aside>
    </header>

    <form class="dv-filter-bar jobs-list__filters" @submit.prevent="apply">
      <label class="dv-field dv-filter-bar__search">
        <span class="dv-label">Пошук</span>
        <input
          v-model="query"
          class="dv-input"
          type="search"
          maxlength="200"
          placeholder="Посада, освіта або досвід"
        />
      </label>
      <div class="dv-field">
        <span class="dv-label">Категорія</span>
        <FacetTagSelect
          aria-label="Категорія"
          v-model="categoryIds"
          :options="categoryOptions"
          placeholder="Усі категорії"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Зайнятість</span>
        <FacetTagSelect
          aria-label="Зайнятість"
          v-model="employmentTypes"
          :options="employmentOptions"
          placeholder="Будь-яка"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Територія</span>
        <FacetTagSelect
          aria-label="Територія"
          v-model="territorialUnitIds"
          :options="territoryOptions"
          placeholder="Уся громада"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Організація</span>
        <FacetTagSelect
          aria-label="Організація"
          v-model="ownerIds"
          :options="ownerOptions"
          placeholder="Усі організації"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Стан</span>
        <FacetTagSelect
          aria-label="Стан"
          v-model="states"
          :options="stateOptions"
          placeholder="Будь-який"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Оплата, грн</span>
        <NumberRangeField v-model="salaryRange" unit="грн" />
      </div>
      <div class="dv-field">
        <span class="dv-label">Подати документи</span>
        <DateRangeField v-model="closeRange" aria-label="Строк подання документів" />
      </div>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Застосувати</button>
        <button class="dv-btn" type="button" @click="reset">Скинути</button>
      </div>
    </form>

    <div class="dv-toolbar">
      <span aria-live="polite">{{ pending ? 'Оновлюємо…' : `Знайдено: ${data?.list.total ?? 0}` }}</span>
      <div class="dv-segmented" role="group" aria-label="Вигляд каталогу"><button class="dv-btn" type="button" :aria-pressed="view === 'grid'" @click="view = 'grid'; apply()">Картки</button><button class="dv-btn" type="button" :aria-pressed="view === 'list'" @click="view = 'list'; apply()">Список</button></div>
    </div>
    <section v-if="error" class="dv-empty" role="alert"><h2 class="dv-empty__title">Вакансії не завантажено</h2><p class="dv-empty__text">Розділ може бути вимкнено або тимчасово недоступний.</p><button class="dv-btn" type="button" @click="refresh()">Повторити</button></section>
    <section v-else-if="!pending && !data?.list.items.length" class="dv-empty"><h2 class="dv-empty__title">За цими умовами вакансій немає</h2><button class="dv-btn" type="button" @click="reset">Очистити фільтри</button></section>
    <section v-else class="jobs-list__items" :class="`jobs-list__items--${view}`" aria-label="Результати пошуку"><JobVacancyCard v-for="vacancy in data?.list.items ?? []" :key="vacancy.id" :vacancy="vacancy" /></section>
    <nav v-if="pageCount > 1" class="dv-pagination" aria-label="Сторінки каталогу"><button class="dv-btn" type="button" :disabled="page <= 1" @click="changePage(page - 1)"><Icon name="lucide:arrow-left" aria-hidden="true" /> Назад</button><span>Сторінка {{ page }} з {{ pageCount }}</span><button class="dv-btn" type="button" :disabled="page >= pageCount" @click="changePage(page + 1)">Далі <Icon name="lucide:arrow-right" aria-hidden="true" /></button></nav>
  </main>
</template>

<style scoped>
.jobs-list { width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-section-gap) 0 6rem; color: var(--dv-text); }
.jobs-list__items { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr)); gap: var(--dv-space-4); }

.jobs-list__items--list :deep(.job-card) { min-height: 0; }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
