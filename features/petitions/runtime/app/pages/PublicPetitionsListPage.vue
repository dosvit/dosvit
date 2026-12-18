<script setup lang="ts">
import type { PetitionPublicLifecycle } from '@dosvit/contracts/petitions'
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
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionCard from '../components/PetitionCard.vue'
import PetitionsPublicNav from '../components/PetitionsPublicNav.vue'

const client = usePetitionsClient()
const route = useRoute()
const router = useRouter()
const strings = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value])
    .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
    .filter(Boolean)
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const lifecycles = ref<PetitionPublicLifecycle[]>(
  strings(route.query.status).filter(
    (value): value is PetitionPublicLifecycle =>
      value === 'collecting' ||
      value === 'insufficient-support' ||
      value === 'awaiting-response' ||
      value === 'answered',
  ),
)
const categoryIds = ref(strings(route.query.categories))
const signatureCountMin = ref(
  typeof route.query.signaturesFrom === 'string'
    ? route.query.signaturesFrom
    : '',
)
const signatureCountMax = ref(
  typeof route.query.signaturesTo === 'string' ? route.query.signaturesTo : '',
)
const createdFrom = ref(
  typeof route.query.from === 'string' ? route.query.from : '',
)
const createdTo = ref(typeof route.query.to === 'string' ? route.query.to : '')
const sort = ref<
  'published-desc' | 'published-asc' | 'signatures-desc' | 'deadline-asc'
>(
  route.query.sort === 'published-asc' ||
    route.query.sort === 'signatures-desc' ||
    route.query.sort === 'deadline-asc'
    ? route.query.sort
    : 'published-desc',
)
const view = ref<'grid' | 'list'>(route.query.view === 'list' ? 'list' : 'grid')
const page = ref(Math.max(1, Number(route.query.page) || 1))

const request = () => ({
  query: query.value.trim(),
  categoryIds: categoryIds.value,
  responsibleIds: [],
  lifecycles: lifecycles.value,
  signatureCountMin: signatureCountMin.value
    ? Math.max(0, Number(signatureCountMin.value))
    : null,
  signatureCountMax: signatureCountMax.value
    ? Math.max(0, Number(signatureCountMax.value))
    : null,
  createdFrom: createdFrom.value
    ? new Date(`${createdFrom.value}T00:00:00`).toISOString()
    : null,
  createdTo: createdTo.value
    ? new Date(`${createdTo.value}T23:59:59`).toISOString()
    : null,
  page: page.value,
  pageSize: 24,
  sort: sort.value,
})

const { data, error, pending, refresh } = await useAsyncData(
  'petitions-public-list',
  async () => {
    const list = await client.public.list(request())
    const categories = Array.from(
      new Map(
        list.items.map((item) => [item.category.id, item.category]),
      ).values(),
    )
    return { list, categories }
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
      ...(lifecycles.value.length
        ? { status: lifecycles.value.join(',') }
        : {}),
      ...(categoryIds.value.length
        ? { categories: categoryIds.value.join(',') }
        : {}),
      ...(signatureCountMin.value
        ? { signaturesFrom: signatureCountMin.value }
        : {}),
      ...(signatureCountMax.value
        ? { signaturesTo: signatureCountMax.value }
        : {}),
      ...(createdFrom.value ? { from: createdFrom.value } : {}),
      ...(createdTo.value ? { to: createdTo.value } : {}),
      ...(sort.value !== 'published-desc' ? { sort: sort.value } : {}),
      ...(view.value !== 'grid' ? { view: view.value } : {}),
    },
  })
  await refresh()
}

const reset = async (): Promise<void> => {
  query.value = ''
  lifecycles.value = []
  categoryIds.value = []
  signatureCountMin.value = ''
  signatureCountMax.value = ''
  createdFrom.value = ''
  createdTo.value = ''
  sort.value = 'published-desc'
  await apply()
}

const changePage = async (next: number): Promise<void> => {
  page.value = next
  await router.replace({ query: { ...route.query, page: String(next) } })
  await refresh()
  globalThis.scrollTo?.({ top: 0, behavior: 'smooth' })
}

const lifecycleOptions = [
  { value: 'collecting', label: 'Збір підписів' },
  { value: 'awaiting-response', label: 'Очікує відповіді' },
  { value: 'answered', label: 'Отримала відповідь' },
  { value: 'insufficient-support', label: 'Недостатньо підтримки' },
]
const categoryOptions = computed(() =>
  (data.value?.categories ?? []).map((category) => ({
    value: category.id,
    label: category.label,
  })),
)
const signatureRange = computed({
  get: () => ({ min: signatureCountMin.value, max: signatureCountMax.value }),
  set: (next: { min: string; max: string }) => {
    signatureCountMin.value = next.min
    signatureCountMax.value = next.max
  },
})
const createdRange = computed({
  get: () => ({ from: createdFrom.value, to: createdTo.value }),
  set: (next: { from: string; to: string }) => {
    createdFrom.value = next.from
    createdTo.value = next.to
  },
})

useHead({ title: 'Усі петиції · DOSVIT' })
</script>

<template>
  <main class="petitions-list">
    <PetitionsPublicNav />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Каталог ініціатив</p>
        <h1 class="dv-page-header__title">Усі петиції</h1>
      </div>
      <aside class="dv-page-header__aside dv-figure"><strong>{{ data?.list.total ?? '—' }}</strong><span>знайдено</span></aside>
    </header>

    <form class="dv-filter-bar petitions-list__filters" @submit.prevent="apply">
      <label class="dv-field dv-filter-bar__search">
        <span class="dv-label">Пошук</span>
        <input
          v-model="query"
          class="dv-input"
          type="search"
          maxlength="200"
          placeholder="Номер, тема або текст"
        />
      </label>
      <div class="dv-field">
        <span class="dv-label">Стан</span>
        <FacetTagSelect
          aria-label="Стан"
          v-model="lifecycles"
          :options="lifecycleOptions"
          placeholder="Будь-який"
        />
      </div>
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
        <span class="dv-label">Кількість підписів</span>
        <NumberRangeField v-model="signatureRange" />
      </div>
      <div class="dv-field">
        <span class="dv-label">Дата створення</span>
        <DateRangeField v-model="createdRange" aria-label="Дата створення" />
      </div>
      <div class="dv-field">
        <span class="dv-label">Порядок</span>
        <Select v-model="sort">
          <SelectTrigger class="w-full" aria-label="Порядок">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="published-desc">Нові спочатку</SelectItem>
            <SelectItem value="published-asc">Старі спочатку</SelectItem>
            <SelectItem value="signatures-desc">Найбільше підписів</SelectItem>
            <SelectItem value="deadline-asc">Скоро завершаться</SelectItem>
          </SelectContent>
        </Select>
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
    <section v-if="error" class="dv-empty" role="alert"><h2 class="dv-empty__title">Список не завантажено</h2><button class="dv-btn" type="button" @click="refresh()">Повторити</button></section>
    <section v-else-if="!pending && !data?.list.items.length" class="dv-empty"><h2 class="dv-empty__title">За цими умовами нічого немає</h2><button class="dv-btn" type="button" @click="reset">Очистити фільтри</button></section>
    <section v-else class="petitions-list__items" :class="`petitions-list__items--${view}`" aria-label="Результати пошуку"><PetitionCard v-for="petition in data?.list.items ?? []" :key="petition.id" :petition="petition" /></section>
    <nav v-if="pages > 1" class="dv-pagination" aria-label="Сторінки каталогу"><button class="dv-btn" type="button" :disabled="page <= 1" @click="changePage(page - 1)"><Icon name="lucide:arrow-left" aria-hidden="true" /> Назад</button><span>Сторінка {{ page }} з {{ pages }}</span><button class="dv-btn" type="button" :disabled="page >= pages" @click="changePage(page + 1)">Далі <Icon name="lucide:arrow-right" aria-hidden="true" /></button></nav>
  </main>
</template>

<style scoped>
.petitions-list { width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-section-gap) 0 6rem; color: var(--dv-text); }
.petitions-list__items { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr)); gap: var(--dv-space-4); }

.petitions-list__items--list :deep(.petition-card) { min-height: 0; }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
