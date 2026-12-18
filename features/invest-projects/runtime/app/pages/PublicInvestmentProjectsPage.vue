<script setup lang="ts">
import type { InvestmentProjectProgress } from '@dosvit/contracts/invest-projects'
import { ukrainianPlural } from '@dosvit/localization'
import DateRangeField from '@dosvit/ui/filters/DateRangeField'
import FacetTagSelect from '@dosvit/ui/filters/FacetTagSelect'
import NumberRangeField from '@dosvit/ui/filters/NumberRangeField'
import {
  useAsyncData,
  useHead,
  useRoute,
  useRouter,
  useRuntimeConfig,
} from 'nuxt/app'
import { computed, ref, watch } from 'vue'

import { isMappableInvestmentProjectCoordinate } from '../../investment-projects-form'
import { useInvestmentProjectsClient } from '../../use-investment-projects-client'
import InvestmentProjectsMap from '../components/InvestmentProjectsMap.client.vue'

const client = useInvestmentProjectsClient()
const catalogProjectForms = {
  one: 'проєкт у каталозі',
  few: 'проєкти у каталозі',
  many: 'проєктів у каталозі',
} as const
const route = useRoute()
const router = useRouter()
const textQuery = (value: unknown): string =>
  typeof value === 'string' ? value : ''
const listQuery = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value])
    .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
    .map((item) => item.trim())
    .filter(Boolean)
const q = ref(textQuery(route.query.q))
const categoryIds = ref(listQuery(route.query.categories))
const fundingSourceIds = ref(listQuery(route.query.fundings))
const territorialUnitIds = ref(listQuery(route.query.settlements))
const tagIds = ref(listQuery(route.query.tags))
const progress = ref<InvestmentProjectProgress[]>(
  listQuery(route.query.statuses).filter(
    (value): value is InvestmentProjectProgress =>
      value === 'not_started' ||
      value === 'implementing' ||
      value === 'completed',
  ),
)
const budgetMin = ref(textQuery(route.query.budgetMin))
const budgetMax = ref(textQuery(route.query.budgetMax))
const creationFrom = ref(textQuery(route.query.creationFrom))
const creationTo = ref(textQuery(route.query.creationTo))
const implementationFrom = ref(textQuery(route.query.implementationFrom))
const implementationTo = ref(textQuery(route.query.implementationTo))
const completionFrom = ref(textQuery(route.query.completionFrom))
const completionTo = ref(textQuery(route.query.completionTo))
const view = ref(route.query.view === 'map' ? 'map' : 'grid')

/*
 * The query parameters stay flat (`budgetMin`, `creationFrom`, …); the range
 * controls take a single object each, so they are bridged with computed
 * accessors rather than changing the request shape.
 */
const budgetRange = computed({
  get: () => ({ min: budgetMin.value, max: budgetMax.value }),
  set: (next: { min: string; max: string }) => {
    budgetMin.value = next.min
    budgetMax.value = next.max
  },
})
const creationRange = computed({
  get: () => ({ from: creationFrom.value, to: creationTo.value }),
  set: (next: { from: string; to: string }) => {
    creationFrom.value = next.from
    creationTo.value = next.to
  },
})
const implementationRange = computed({
  get: () => ({ from: implementationFrom.value, to: implementationTo.value }),
  set: (next: { from: string; to: string }) => {
    implementationFrom.value = next.from
    implementationTo.value = next.to
  },
})
const completionRange = computed({
  get: () => ({ from: completionFrom.value, to: completionTo.value }),
  set: (next: { from: string; to: string }) => {
    completionFrom.value = next.from
    completionTo.value = next.to
  },
})
const progressOptions = [
  { value: 'not_started', label: 'Ще не розпочато' },
  { value: 'implementing', label: 'Реалізується' },
  { value: 'completed', label: 'Завершено' },
] as const
const facetOptions = (
  items: readonly { id: string; label: string; count: number }[] | undefined,
) =>
  (items ?? []).map((item) => ({
    value: item.id,
    label: item.label,
    count: item.count,
  }))

const page = ref(Math.max(1, Number(route.query.page) || 1))
const selectedMarkerKey = ref<string | null>(null)
const mapTiles = useRuntimeConfig().public.dosvitMapTiles

const requestInput = () => ({
  page: page.value,
  perPage: 50,
  ...(q.value.trim() ? { q: q.value.trim() } : {}),
  ...(budgetMin.value || budgetMax.value
    ? {
        budget: {
          ...(budgetMin.value ? { min: budgetMin.value } : {}),
          ...(budgetMax.value ? { max: budgetMax.value } : {}),
        },
      }
    : {}),
  categoryIds: categoryIds.value,
  territorialUnitIds: territorialUnitIds.value,
  fundingSourceIds: fundingSourceIds.value,
  progress: progress.value,
  tagIds: tagIds.value,
  ...(creationFrom.value || creationTo.value
    ? {
        creation: {
          ...(creationFrom.value ? { from: creationFrom.value } : {}),
          ...(creationTo.value ? { to: creationTo.value } : {}),
        },
      }
    : {}),
  ...(implementationFrom.value || implementationTo.value
    ? {
        implementation: {
          ...(implementationFrom.value
            ? { from: implementationFrom.value }
            : {}),
          ...(implementationTo.value ? { to: implementationTo.value } : {}),
        },
      }
    : {}),
  ...(completionFrom.value || completionTo.value
    ? {
        completion: {
          ...(completionFrom.value ? { from: completionFrom.value } : {}),
          ...(completionTo.value ? { to: completionTo.value } : {}),
        },
      }
    : {}),
})

const { data, error, pending, refresh } = await useAsyncData(
  'investment-projects-public-list',
  async () => {
    const input = requestInput()
    const { page: _page, perPage: _perPage, ...filters } = input
    const [projects, facets] = await Promise.all([
      client.list(input),
      client.facets(filters),
    ])
    return { projects, facets }
  },
)

const mapEntries = computed(() =>
  (data.value?.projects.items ?? []).flatMap((project) =>
    project.markers
      .filter((marker) =>
        isMappableInvestmentProjectCoordinate(
          marker.latitude,
          marker.longitude,
        ),
      )
      .map((marker) => ({
        key: `${project.id}:${marker.addressId}`,
        project,
        marker,
      })),
  ),
)
const mapMarkers = computed(() =>
  mapEntries.value.map((entry) => ({
    key: entry.key,
    title: entry.project.title,
    detail: entry.marker.city ?? 'Місце проєкту',
    latitude: entry.marker.latitude,
    longitude: entry.marker.longitude,
    color: entry.project.category.color ?? 'var(--dv-accent)',
    href: `/invest-projects/${entry.project.slug}`,
    linkLabel: 'Відкрити проєкт',
  })),
)
const activeMarker = computed(
  () =>
    mapEntries.value.find((entry) => entry.key === selectedMarkerKey.value) ??
    mapEntries.value[0] ??
    null,
)
watch(
  mapEntries,
  (entries) => {
    if (!entries.some((entry) => entry.key === selectedMarkerKey.value)) {
      selectedMarkerKey.value = entries[0]?.key ?? null
    }
  },
  { immediate: true },
)
const progressLabels: Record<InvestmentProjectProgress, string> = {
  not_started: 'Ще не розпочато',
  implementing: 'Реалізується',
  completed: 'Завершено',
}
const money = new Intl.NumberFormat('uk-UA')

const formatBudget = (value: string): string =>
  `${money.format(BigInt(value))} ₴`

async function applyFilters(): Promise<void> {
  page.value = 1
  await router.replace({
    query: {
      ...(q.value.trim() ? { q: q.value.trim() } : {}),
      ...(categoryIds.value.length
        ? { categories: categoryIds.value.join(',') }
        : {}),
      ...(fundingSourceIds.value.length
        ? { fundings: fundingSourceIds.value.join(',') }
        : {}),
      ...(territorialUnitIds.value.length
        ? { settlements: territorialUnitIds.value.join(',') }
        : {}),
      ...(tagIds.value.length ? { tags: tagIds.value.join(',') } : {}),
      ...(progress.value.length ? { statuses: progress.value.join(',') } : {}),
      ...(budgetMin.value ? { budgetMin: budgetMin.value } : {}),
      ...(budgetMax.value ? { budgetMax: budgetMax.value } : {}),
      ...(creationFrom.value ? { creationFrom: creationFrom.value } : {}),
      ...(creationTo.value ? { creationTo: creationTo.value } : {}),
      ...(implementationFrom.value
        ? { implementationFrom: implementationFrom.value }
        : {}),
      ...(implementationTo.value
        ? { implementationTo: implementationTo.value }
        : {}),
      ...(completionFrom.value ? { completionFrom: completionFrom.value } : {}),
      ...(completionTo.value ? { completionTo: completionTo.value } : {}),
      ...(view.value === 'map' ? { view: 'map' } : {}),
    },
  })
  await refresh()
}

async function resetFilters(): Promise<void> {
  q.value = ''
  categoryIds.value = []
  fundingSourceIds.value = []
  territorialUnitIds.value = []
  tagIds.value = []
  progress.value = []
  budgetMin.value = ''
  budgetMax.value = ''
  creationFrom.value = ''
  creationTo.value = ''
  implementationFrom.value = ''
  implementationTo.value = ''
  completionFrom.value = ''
  completionTo.value = ''
  await applyFilters()
}

async function changePage(nextPage: number): Promise<void> {
  page.value = nextPage
  await router.replace({ query: { ...route.query, page: String(nextPage) } })
  await refresh()
}

async function changeView(next: 'grid' | 'map'): Promise<void> {
  view.value = next
  await applyFilters()
}

useHead({
  title: 'Інвестиційні проєкти · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Каталог інвестиційних можливостей та проєктів громади.',
    },
  ],
})
</script>

<template>
  <main class="invest-catalogue">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Можливості громади</p>
        <h1 class="dv-page-header__title">Інвестиційні проєкти</h1>
      </div>
      <aside class="dv-page-header__aside dv-figure">
        <strong>{{ data?.projects.total ?? '—' }}</strong>
        <span>
          {{
            ukrainianPlural(
              data?.projects.total ?? 0,
              catalogProjectForms,
            )
          }}
        </span>
      </aside>
    </header>

    <form class="dv-filter-bar invest-filters" @submit.prevent="applyFilters">
      <label class="dv-field dv-filter-bar__search">
        <span class="dv-label">Пошук за назвою або номером</span>
        <input
          v-model="q"
          class="dv-input"
          type="search"
          maxlength="200"
          placeholder="Наприклад, енергія"
        />
      </label>

      <div class="dv-field">
        <span class="dv-label">Бюджет, ₴</span>
        <NumberRangeField v-model="budgetRange" unit="₴" />
      </div>

      <div class="dv-field">
        <span class="dv-label">Категорії</span>
        <FacetTagSelect
          aria-label="Категорії"
          v-model="categoryIds"
          :options="facetOptions(data?.facets.categories)"
          placeholder="Усі категорії"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Фінансування</span>
        <FacetTagSelect
          aria-label="Фінансування"
          v-model="fundingSourceIds"
          :options="facetOptions(data?.facets.fundingSources)"
          placeholder="Будь-яке"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Стан реалізації</span>
        <FacetTagSelect
          aria-label="Стан реалізації"
          v-model="progress"
          :options="progressOptions"
          placeholder="Будь-який"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Населені пункти</span>
        <FacetTagSelect
          aria-label="Населені пункти"
          v-model="territorialUnitIds"
          :options="facetOptions(data?.facets.territorialUnits)"
          placeholder="Усі"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Позначки</span>
        <FacetTagSelect
          aria-label="Позначки"
          v-model="tagIds"
          :options="facetOptions(data?.facets.tags)"
          placeholder="Будь-які"
        />
      </div>

      <div class="dv-field">
        <span class="dv-label">Створено</span>
        <DateRangeField v-model="creationRange" aria-label="Період створення" />
      </div>
      <div class="dv-field">
        <span class="dv-label">Реалізація</span>
        <DateRangeField
          v-model="implementationRange"
          aria-label="Період реалізації"
        />
      </div>
      <div class="dv-field">
        <span class="dv-label">Завершення</span>
        <DateRangeField
          v-model="completionRange"
          aria-label="Період завершення"
        />
      </div>

      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Застосувати</button>
        <button class="dv-btn" type="button" @click="resetFilters">Скинути</button>
      </div>
    </form>

    <div class="dv-toolbar">
      <p aria-live="polite">{{ pending ? 'Оновлюємо…' : `Знайдено: ${data?.projects.total ?? 0}` }}</p>
      <div class="dv-segmented" role="group" aria-label="Вигляд каталогу">
        <button class="dv-btn" type="button" :aria-pressed="view === 'grid'" @click="changeView('grid')">Картки</button>
        <button class="dv-btn" type="button" :aria-pressed="view === 'map'" @click="changeView('map')">Мапа</button>
      </div>
    </div>

    <section v-if="error" class="dv-empty">
      <h2 class="dv-empty__title">Каталог тимчасово недоступний</h2>
      <p class="dv-empty__text">Спробуйте оновити сторінку пізніше.</p>
    </section>
    <section v-else-if="!pending && !data?.projects.items.length" class="dv-empty">
      <h2 class="dv-empty__title">За цими умовами проєктів немає</h2>
      <button class="dv-btn" type="button" @click="resetFilters">Очистити фільтри</button>
    </section>

    <section v-else-if="view === 'map'" class="invest-map-layout">
      <div class="invest-map-layout__list">
        <button
          v-for="entry in mapEntries"
          :key="entry.key"
          type="button"
          :class="{ active: entry.key === activeMarker?.key }"
          @click="selectedMarkerKey = entry.key"
        >
          <b>{{ entry.project.title }}</b>
          <span>{{ entry.marker.city ?? 'Місце проєкту' }}</span>
        </button>
        <p v-if="mapEntries.length === 0">У вибраних проєктів немає координат. Усі вони доступні у вигляді карток.</p>
      </div>
      <div class="invest-map-layout__map">
        <ClientOnly v-if="mapMarkers.length">
          <InvestmentProjectsMap
            :markers="mapMarkers"
            :active-key="activeMarker?.key ?? null"
            :min-height="560"
            :tile-url="mapTiles.urlTemplate"
            :provider-attribution="mapTiles.providerAttribution"
            @select="selectedMarkerKey = $event"
          />
          <template #fallback>
            <div class="dv-state" role="status"><p>Завантажуємо інтерактивну мапу…</p></div>
          </template>
        </ClientOnly>
        <div v-else class="dv-state"><p>Координати відсутні.</p></div>
        <NuxtLink v-if="activeMarker" :to="`/invest-projects/${activeMarker.project.slug}`">
          Відкрити {{ activeMarker.project.title }}
          <Icon name="lucide:arrow-right" aria-hidden="true" />
        </NuxtLink>
      </div>
    </section>

    <section v-else class="invest-grid" aria-label="Інвестиційні проєкти">
      <NuxtLink v-for="project in data?.projects.items ?? []" :key="project.id" class="dv-card dv-card-link invest-card" :to="`/invest-projects/${project.slug}`">
        <div class="invest-card__image">
          <img v-if="project.cover?.imageUrl" :src="project.cover.imageUrl" :alt="project.title" />
          <span v-else class="invest-card__placeholder" aria-hidden="true"><Icon name="lucide:image-off" /></span>
          <i :style="{ background: project.category.color ?? 'var(--dv-accent)' }" />
        </div>
        <div class="invest-card__body">
          <div class="dv-meta invest-card__meta">
            <span>{{ project.category.name }}</span>
            <span>{{ progressLabels[project.progress] }}</span>
          </div>
          <h2>{{ project.title }}</h2>
          <p v-if="project.introduction">{{ project.introduction }}</p>
          <footer><strong>{{ formatBudget(project.budgetAmount) }}</strong><span>Докладніше <Icon name="lucide:arrow-up-right" aria-hidden="true" /></span></footer>
        </div>
      </NuxtLink>
    </section>

    <nav v-if="data && data.projects.pageCount > 1" class="dv-pagination" aria-label="Сторінки каталогу">
      <button class="dv-btn" type="button" :disabled="page <= 1" @click="changePage(page - 1)"><Icon name="lucide:arrow-left" aria-hidden="true" /> Попередня</button>
      <span>{{ page }} / {{ data.projects.pageCount }}</span>
      <button class="dv-btn" type="button" :disabled="page >= data.projects.pageCount" @click="changePage(page + 1)">Наступна <Icon name="lucide:arrow-right" aria-hidden="true" /></button>
    </nav>
  </main>
</template>

<style scoped>
.invest-catalogue{width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));margin: auto;padding: clamp(48px,8vw,92px) 0 96px;color:var(--dv-text)}
.invest-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap: var(--dv-space-5)}.invest-card{display:grid;overflow:hidden}.invest-card__image{position:relative;aspect-ratio:16/9;background: var(--dv-surface-sunken);display:grid;place-items:center;overflow:hidden}.invest-card__image img{width:100%;height:100%;object-fit:cover}.invest-card__placeholder{color: var(--dv-text-muted);font-size: var(--dv-text-2xl);opacity:.65}.invest-card__image i{position:absolute;left: 0;bottom: 0;width:48px;height:6px}.invest-card__body{display:grid;gap: var(--dv-space-3);padding: var(--dv-space-5)}.invest-card__meta,.invest-card footer{display:flex;justify-content:space-between;gap: var(--dv-space-3)}.invest-card__meta{font-size: var(--dv-text-xs);text-transform:uppercase;letter-spacing: var(--dv-tracking-wide);color: var(--dv-text-muted)}.invest-card h2{margin: 0;font-size: var(--dv-title-card);line-height: var(--dv-leading-snug)}.invest-card p{margin: 0;color: var(--dv-text-muted)}.invest-card footer{align-items:end;border-top: var(--dv-border-width) solid var(--dv-border);padding-top: var(--dv-space-4)}.invest-card footer span{color:var(--dv-accent);font-weight: var(--dv-weight-bold)}
.invest-map-layout{display:grid;grid-template-columns:330px 1fr;min-height:610px;border: var(--dv-border-width) solid var(--dv-border)}.invest-map-layout__list{overflow:auto;padding: var(--dv-space-2);background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }.invest-map-layout__list button{display:grid;width:100%;gap: var(--dv-space-1);text-align:left;border:0;border-bottom: var(--dv-border-width) solid var(--dv-border);background:transparent;padding: var(--dv-space-4)}.invest-map-layout__list button.active{background: var(--dv-surface);box-shadow:inset 4px 0 var(--dv-accent)}.invest-map-layout__list span{color: var(--dv-text-muted)}.invest-map-layout__map{display:grid;grid-template-rows:1fr auto;min-width:0}.invest-map-layout__map>a{padding: var(--dv-space-4);color: var(--dv-text-inverse);background: var(--dv-surface-inverse);text-decoration:none;font-weight: var(--dv-weight-bold)}
@media(max-width:850px){.invest-catalogue__hero{grid-template-columns:1fr}.invest-catalogue__summary{max-width:190px}.invest-grid{grid-template-columns:1fr 1fr}.invest-map-layout{grid-template-columns:1fr}.invest-map-layout__list{max-height:240px}}
@media(max-width:560px){.invest-catalogue{width:min(100% - 24px,1120px)}.invest-grid{grid-template-columns:1fr}.invest-catalogue__hero h1{font-size:3.2rem}}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
