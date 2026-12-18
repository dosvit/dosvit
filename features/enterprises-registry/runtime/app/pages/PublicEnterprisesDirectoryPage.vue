<script setup lang="ts">
import type { EnterprisePropertyType } from '@dosvit/contracts/enterprises-registry'
import { ukrainianPlural } from '@dosvit/localization'
import { isMappableCoordinate } from '@dosvit/map-ui/model'
import DosvitMap from '@dosvit/map-ui/vue'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { useAsyncData, useHead, useRuntimeConfig } from 'nuxt/app'
import { computed, ref } from 'vue'

import { useEnterprisesRegistryClient } from '../../use-enterprises-registry-client'

const client = useEnterprisesRegistryClient()
const activeOrganizationForms = {
  one: 'активна організація',
  few: 'активні організації',
  many: 'активних організацій',
} as const
const searchDraft = ref('')
const search = ref('')
const sectorId = ref('all')
const ownershipTypeId = ref('all')
const page = ref(1)
const pageSize = 12
const view = ref<'grid' | 'map'>('grid')
const selectedMarkerKey = ref<string | null>(null)
const mapTiles = useRuntimeConfig().public.dosvitMapTiles

const { data, error, pending, refresh } = await useAsyncData(
  'enterprises-registry-public-directory',
  async () => {
    const [directory, facets] = await Promise.all([
      client.list({
        page: page.value,
        pageSize,
        ...(search.value ? { search: search.value } : {}),
        sectorIds: sectorId.value === 'all' ? [] : [sectorId.value],
        ownershipTypeIds:
          ownershipTypeId.value === 'all' ? [] : [ownershipTypeId.value],
        territorialUnitIds: [],
      }),
      client.facets({}),
    ])
    return { directory, facets }
  },
)

const pageCount = computed(() =>
  Math.max(1, Math.ceil((data.value?.directory.total ?? 0) / pageSize)),
)
const mapMarkers = computed(() =>
  (data.value?.directory.items ?? [])
    .filter((enterprise) =>
      isMappableCoordinate(enterprise.latitude, enterprise.longitude),
    )
    .map((enterprise) => ({
      key: enterprise.id,
      title: enterprise.title,
      detail: enterprise.locality,
      latitude: enterprise.latitude,
      longitude: enterprise.longitude,
      href: enterprise.publicPath,
      linkLabel: 'Відкрити підприємство',
    })),
)

const propertyTypeLabels: Record<EnterprisePropertyType, string> = {
  communal: 'Комунальне',
  municipal: 'Муніципальне',
  private: 'Приватне',
  cooperative: 'Кооперативне',
}

function applyFilters(): void {
  search.value = searchDraft.value.trim()
  page.value = 1
  void refresh()
}

function resetFilters(): void {
  searchDraft.value = ''
  search.value = ''
  sectorId.value = 'all'
  ownershipTypeId.value = 'all'
  page.value = 1
  void refresh()
}

function changePage(nextPage: number): void {
  page.value = nextPage
  void refresh()
}

useHead({
  title: 'Підприємства громади · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Публічний каталог підприємств, установ і послуг громади.',
    },
  ],
})
</script>

<template>
  <main class="enterprise-directory">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Економічний довідник</p>
        <h1 class="dv-page-header__title">Підприємства громади</h1>
      </div>
      <div class="dv-page-header__aside dv-figure">
        <strong>{{ data?.directory.total ?? '—' }}</strong>
        <span>
          {{
            ukrainianPlural(
              data?.directory.total ?? 0,
              activeOrganizationForms,
            )
          }}
        </span>
      </div>
    </header>

    <form class="dv-filter-bar enterprise-directory__filters" @submit.prevent="applyFilters">
      <label class="dv-field dv-filter-bar__search">
        <span class="dv-label">Пошук</span>
        <input class="dv-input"
          v-model="searchDraft"
          type="search"
          maxlength="200"
          placeholder="Назва або ЄДРПОУ"
        />
      </label>
      <div class="dv-field">
        <span class="dv-label">Галузь</span>
        <Select v-model="sectorId">
          <SelectTrigger class="w-full" aria-label="Галузь">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Усі галузі</SelectItem>
            <SelectItem
              v-for="sector in data?.facets.sectors ?? []"
              :key="sector.id"
              :value="sector.id"
            >
              {{ sector.label }} · {{ sector.count }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-field">
        <span class="dv-label">Форма власності</span>
        <Select v-model="ownershipTypeId">
          <SelectTrigger class="w-full" aria-label="Форма власності">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Усі форми</SelectItem>
            <SelectItem
              v-for="ownership in data?.facets.ownershipTypes ?? []"
              :key="ownership.id"
              :value="ownership.id"
            >
              {{ ownership.label }} · {{ ownership.count }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Застосувати</button>
      </div>
    </form>

    <div class="dv-segmented enterprise-directory__view" aria-label="Вигляд каталогу">
      <button class="dv-btn"
        type="button"
        :aria-pressed="view === 'grid'"
        @click="view = 'grid'"
      >
        Картки
      </button>
      <button class="dv-btn"
        type="button"
        :aria-pressed="view === 'map'"
        @click="view = 'map'"
      >
        Мапа
      </button>
    </div>

    <p v-if="pending" class="dv-notice" aria-live="polite">
      Оновлюємо каталог…
    </p>
    <section v-else-if="error" class="dv-empty">
      <span aria-hidden="true"><Icon name="lucide:circle-alert" /></span>
      <div>
        <h2 class="dv-empty__title">Каталог тимчасово недоступний</h2>
        <p class="dv-empty__text">Спробуйте оновити сторінку трохи пізніше.</p>
      </div>
    </section>
    <section
      v-else-if="data?.directory.items.length && view === 'map'"
      class="enterprise-directory__map"
      aria-label="Підприємства на мапі"
    >
      <ClientOnly v-if="mapMarkers.length">
        <DosvitMap
          :markers="mapMarkers"
          :active-key="selectedMarkerKey"
          label="Підприємства громади на мапі"
          :min-height="560"
          :tile-url="mapTiles.urlTemplate"
          :provider-attribution="mapTiles.providerAttribution"
          @select="selectedMarkerKey = $event"
        />
        <template #fallback>
          <p class="dv-notice">Готуємо мапу…</p>
        </template>
      </ClientOnly>
      <div v-else class="dv-empty">
        <div>
          <h2 class="dv-empty__title">Для цієї сторінки немає координат</h2>
          <p class="dv-empty__text">Усі підприємства залишаються доступними у вигляді карток.</p>
          <button class="dv-btn" type="button" @click="view = 'grid'">Показати картки</button>
        </div>
      </div>
    </section>
    <section
      v-else-if="data?.directory.items.length"
      class="dv-grid enterprise-directory__grid"
      aria-label="Каталог підприємств"
    >
      <NuxtLink
        v-for="(enterprise, index) in data.directory.items"
        :key="enterprise.id"
        class="dv-card dv-card-link enterprise-card"
        :class="{ 'enterprise-card--wide': index % 5 === 0 }"
        :to="enterprise.publicPath"
      >
        <img
          v-if="enterprise.mainImage?.object.imageUrl"
          class="enterprise-card__image"
          :src="enterprise.mainImage.object.imageUrl"
          :alt="enterprise.mainImage.caption ?? enterprise.title"
          loading="lazy"
        />
        <span
          v-else
          class="enterprise-card__mark"
          :style="{ '--sector-color': enterprise.sector.color ?? 'var(--dv-accent)' }"
          aria-hidden="true"
        >
          <Icon name="lucide:building-2" />
        </span>
        <div class="enterprise-card__body">
          <div class="dv-meta enterprise-card__meta">
            <span>{{ enterprise.sector.title }}</span>
            <span v-if="enterprise.edrpou">
              ЄДРПОУ {{ enterprise.edrpou }}
            </span>
          </div>
          <h2>{{ enterprise.title }}</h2>
          <p>
            {{ enterprise.locality }} ·
            {{ propertyTypeLabels[enterprise.propertyType] }}
          </p>
          <footer>
            <span>{{ enterprise.ownershipType.title }}</span>
            <b aria-hidden="true"><Icon name="lucide:arrow-up-right" /></b>
          </footer>
        </div>
      </NuxtLink>
    </section>
    <section v-else class="dv-empty">
      <span aria-hidden="true"><Icon name="lucide:search" /></span>
      <div>
        <h2 class="dv-empty__title">Підприємств за цими умовами немає</h2>
        <p class="dv-empty__text">Змініть галузь, форму власності або пошуковий запит.</p>
        <button class="dv-btn" type="button" @click="resetFilters">Скинути фільтри</button>
      </div>
    </section>

    <nav
      v-if="data && data.directory.total > 0"
      class="dv-pagination"
      aria-label="Сторінки каталогу"
    >
      <button class="dv-btn"
        type="button"
        :disabled="page <= 1"
        @click="changePage(page - 1)"
      >
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        Попередня
      </button>
      <span>{{ page }} / {{ pageCount }}</span>
      <button class="dv-btn"
        type="button"
        :disabled="page >= pageCount"
        @click="changePage(page + 1)"
      >
        Наступна
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </button>
    </nav>
  </main>
</template>

<style scoped>
.enterprise-directory {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: clamp(50px, 8vw, 96px) 0 92px;
  color: var(--dv-text);
}








.enterprise-directory__view {
  display: flex;
  justify-content: flex-end;
  gap: var(--dv-space-2);
  padding-top: var(--dv-space-4);
}



.enterprise-directory__map {
  margin-top: var(--dv-space-6);
}

.enterprise-directory__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
  margin-top: var(--dv-space-8);
}

.enterprise-card {
  display: grid;
  grid-template-columns: 78px minmax(0, 1fr);
  gap: var(--dv-space-6);
  min-height: 250px;
  padding: var(--dv-space-8);
}

.enterprise-card--wide {
  grid-column: 1 / -1;
  grid-template-columns: 118px minmax(0, 1fr);
}

.enterprise-card__mark {
  display: grid;
  width: 72px;
  height: 72px;
  color: var(--sector-color);
  font-size: var(--dv-text-2xl);
  font-weight: var(--dv-weight-bold);
  place-items: center;
  border: var(--dv-border-width) solid currentColor;
  border-radius: 50%;
}

.enterprise-card__image {
  width: 72px;
  height: 72px;
  object-fit: cover;
  border-radius: 50%;
}

.enterprise-card--wide .enterprise-card__mark {
  width: 108px;
  height: 108px;
  font-size: 2rem;
}

.enterprise-card--wide .enterprise-card__image {
  width: 108px;
  height: 108px;
}

.enterprise-card__body {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

.enterprise-card__meta {
  display: flex;
  gap: var(--dv-space-3);
  justify-content: space-between;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

.enterprise-card h2 {
  margin: var(--dv-space-5) 0 var(--dv-space-2);
  font-size: var(--dv-title-section);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.enterprise-card p,
.enterprise-card footer {
  color: var(--dv-text-muted);
}

.enterprise-card p {
  margin: 0;
}

.enterprise-card footer {
  display: flex;
  justify-content: space-between;
  margin-top: auto;
  padding-top: var(--dv-space-6);
  font-size: var(--dv-text-xs);
}

.enterprise-card footer b {
  color: var(--dv-accent);
  font-size: var(--dv-text-xl);
}



@media (max-width: 820px) {
  .enterprise-directory__grid {
    grid-template-columns: 1fr;
  }

  .enterprise-card--wide {
    grid-column: auto;
    grid-template-columns: 78px minmax(0, 1fr);
  }

  .enterprise-card--wide .enterprise-card__mark {
    width: 72px;
    height: 72px;
    font-size: var(--dv-text-2xl);
  }

  .enterprise-card--wide .enterprise-card__image {
    width: 72px;
    height: 72px;
  }
}

@media (max-width: 560px) {
  .enterprise-card,
  .enterprise-card--wide {
    display: block;
    min-height: 0;
  }

  .enterprise-card__body {
    margin-top: var(--dv-space-6);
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
