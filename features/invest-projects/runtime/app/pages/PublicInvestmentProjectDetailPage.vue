<script setup lang="ts">
import type { InvestmentProjectProgress } from '@dosvit/contracts/invest-projects'
import {
  createError,
  useAsyncData,
  useHead,
  useRoute,
  useRuntimeConfig,
} from 'nuxt/app'
import { computed } from 'vue'

import {
  formatInvestmentProjectAddress,
  isMappableInvestmentProjectCoordinate,
} from '../../investment-projects-form'
import { useInvestmentProjectsClient } from '../../use-investment-projects-client'
import InvestmentProjectGallery from '../components/InvestmentProjectGallery.vue'
import InvestmentProjectsMap from '../components/InvestmentProjectsMap.client.vue'

const route = useRoute()
const client = useInvestmentProjectsClient()
const mapTiles = useRuntimeConfig().public.dosvitMapTiles
const slug = typeof route.params.slug === 'string' ? route.params.slug : ''
const { data: project, error } = await useAsyncData(
  `investment-project-public:${slug}`,
  () => client.getBySlug({ slug }),
)
if (error.value) {
  throw createError({ statusCode: 404, message: 'Проєкт не знайдено' })
}

const progressLabels: Record<InvestmentProjectProgress, string> = {
  not_started: 'Ще не розпочато',
  implementing: 'Реалізується',
  completed: 'Завершено',
}
const dateFormatter = new Intl.DateTimeFormat('uk-UA', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Europe/Kyiv',
})
const numberFormatter = new Intl.NumberFormat('uk-UA')
const formatDate = (value: string | null): string | null =>
  value ? dateFormatter.format(new Date(`${value}T12:00:00Z`)) : null
const formatObjectSize = (sizeBytes: number): string => {
  if (sizeBytes < 1_024) return `${sizeBytes} Б`
  if (sizeBytes < 1_048_576) return `${Math.ceil(sizeBytes / 1_024)} КБ`
  return `${(sizeBytes / 1_048_576).toFixed(1)} МБ`
}
const mapMarkers = computed(() =>
  (project.value?.markers ?? [])
    .filter((marker) =>
      isMappableInvestmentProjectCoordinate(marker.latitude, marker.longitude),
    )
    .map((marker) => {
      const address = project.value?.addresses.find(
        (candidate) => candidate.id === marker.addressId,
      )
      return {
        key: marker.addressId,
        title: project.value?.title ?? 'Інвестиційний проєкт',
        detail: address
          ? formatInvestmentProjectAddress(address)
          : (marker.city ?? 'Місце проєкту'),
        latitude: marker.latitude,
        longitude: marker.longitude,
        color: project.value?.category.color ?? 'var(--dv-accent)',
        href: null,
      }
    }),
)

useHead(() => ({
  title: `${project.value?.title ?? 'Інвестиційний проєкт'} · DOSVIT`,
  meta: [
    {
      name: 'description',
      content: project.value?.introduction ?? 'Інвестиційний проєкт громади.',
    },
    {
      property: 'og:title',
      content: project.value?.title ?? 'Інвестиційний проєкт громади',
    },
    {
      property: 'og:description',
      content: project.value?.introduction ?? 'Інвестиційний проєкт громади.',
    },
    ...(project.value?.cover?.imageUrl
      ? [{ property: 'og:image', content: project.value.cover.imageUrl }]
      : []),
  ],
}))
</script>

<template>
  <main v-if="project" class="dv-page dv-stack invest-detail">
    <NuxtLink class="invest-detail__back" to="/invest-projects"><Icon name="lucide:arrow-left" aria-hidden="true" /> До каталогу</NuxtLink>

    <header class="dv-masthead invest-detail__hero">
      <div class="dv-masthead__copy">
        <p class="dv-masthead__eyebrow">
          {{ project.category.name }}
          <span v-if="project.projectNumber">· {{ project.projectNumber }}</span>
        </p>
        <h1 class="dv-masthead__title">{{ project.title }}</h1>
        <div class="invest-detail__chips">
          <span class="dv-masthead__lead">{{ progressLabels[project.progress] }}</span>
          <span v-for="tag in project.tags" :key="tag.id"># {{ tag.name }}</span>
        </div>
      </div>
      <img
        v-if="project.cover?.imageUrl"
        :src="project.cover.imageUrl"
        :alt="project.title"
        fetchpriority="high"
      />
      <div v-else class="invest-detail__placeholder" aria-hidden="true"><Icon name="lucide:image-off" /></div>
    </header>

    <section class="invest-detail__facts" aria-label="Основні показники">
      <div>
        <span>Бюджет</span>
        <strong>{{ numberFormatter.format(BigInt(project.budgetAmount)) }} ₴</strong>
      </div>
      <div v-if="project.paybackMonths > 0">
        <span>Окупність</span>
        <strong>{{ project.paybackMonths }} міс.</strong>
      </div>
      <div v-if="project.profitabilityPercent > 0">
        <span>Прибутковість</span>
        <strong>{{ project.profitabilityPercent }}%</strong>
      </div>
      <div v-if="project.fundingSource">
        <span>Фінансування</span>
        <strong>{{ project.fundingSource.name }}</strong>
      </div>
    </section>

    <div class="dv-layout invest-detail__layout">
      <article>
        <p v-if="project.introduction" class="invest-detail__lead">
          {{ project.introduction }}
        </p>
        <section>
          <h2>Про проєкт</h2>
          <div class="invest-rich-text" v-html="project.descriptionHtml" />
        </section>
        <section v-if="project.keyStepsHtml">
          <h2>Ключові кроки</h2>
          <div class="invest-rich-text" v-html="project.keyStepsHtml" />
        </section>
        <InvestmentProjectGallery
          v-if="project.galleryItems.length"
          :items="project.galleryItems"
          :project-title="project.title"
        />
        <section v-if="project.documents.length">
          <h2>Документи</h2>
          <ul class="dv-file-list invest-detail__documents">
            <li v-for="item in project.documents" :key="item.id">
              <a v-if="item.object.downloadUrl" :href="item.object.downloadUrl">
                <span>
                  <b>{{ item.title }}</b>
                  <small>{{ item.object.originalName }} · {{ formatObjectSize(item.object.sizeBytes) }}</small>
                </span>
                <i aria-hidden="true"><Icon name="lucide:download" /></i>
              </a>
              <span v-else>
                <span>
                  <b>{{ item.title }}</b>
                  <small>Файл тимчасово недоступний</small>
                </span>
              </span>
            </li>
          </ul>
        </section>
      </article>

      <aside>
        <section>
          <h2>Терміни</h2>
          <dl>
            <template v-if="formatDate(project.creationOn)">
              <dt>Створено</dt>
              <dd>{{ formatDate(project.creationOn) }}</dd>
            </template>
            <template v-if="formatDate(project.implementationOn)">
              <dt>Початок реалізації</dt>
              <dd>{{ formatDate(project.implementationOn) }}</dd>
            </template>
            <template v-if="formatDate(project.completionOn)">
              <dt>Завершення</dt>
              <dd>{{ formatDate(project.completionOn) }}</dd>
            </template>
          </dl>
        </section>
        <section v-if="project.author">
          <h2>Автор</h2>
          <p>{{ project.author }}</p>
        </section>
        <section v-if="project.addresses.length">
          <h2>Розташування</h2>
          <address v-for="address in project.addresses" :key="address.id">
            {{ formatInvestmentProjectAddress(address) || 'Адресу не уточнено' }}
          </address>
        </section>
      </aside>
    </div>

    <section v-if="mapMarkers.length" class="invest-detail__map" aria-labelledby="invest-map-title">
      <header>
        <p>Географія проєкту</p>
        <h2 id="invest-map-title">На мапі</h2>
      </header>
      <ClientOnly>
        <InvestmentProjectsMap
          :markers="mapMarkers"
          :min-height="470"
          :tile-url="mapTiles.urlTemplate"
          :provider-attribution="mapTiles.providerAttribution"
          label="Розташування інвестиційного проєкту"
        />
        <template #fallback>
          <div class="invest-detail__map-fallback" role="status">
            Завантажуємо інтерактивну мапу…
          </div>
        </template>
      </ClientOnly>
    </section>
  </main>
</template>

<style scoped>
.invest-detail {
  color: var(--dv-text);
}

.invest-detail__back {
  display: inline-block;
  justify-self: start;
  color: var(--dv-text-muted);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.invest-detail__hero {
  display: grid;
  grid-template-columns: 1.15fr 0.85fr;
  gap: var(--dv-space-12);
  align-items: center;
}

.invest-detail__hero p,
.invest-detail__map header p {
  color: var(--dv-accent);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.invest-detail__hero h1 {
  margin: var(--dv-space-3) 0 var(--dv-space-6);
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
  letter-spacing: var(--dv-tracking-tight);
}

.invest-detail__hero > img,
.invest-detail__placeholder {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}

.invest-detail__placeholder {
  display: grid;
  place-items: center;
  color: var(--dv-text-muted);
  font-size: 6rem;
  font-weight: var(--dv-weight-bold);
}

.invest-detail__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
}

.invest-detail__chips span {
  padding: var(--dv-space-2) var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-border);
  font-size: var(--dv-text-xs);
}

.invest-detail__facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  border-block: var(--dv-border-width) solid var(--dv-border);
}

.invest-detail__facts div {
  padding: var(--dv-space-6);
  border-right: var(--dv-border-width) solid var(--dv-border);
}

.invest-detail__facts div:last-child {
  border: 0;
}

.invest-detail__facts span,
.invest-detail__facts strong {
  display: block;
}

.invest-detail__facts span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  text-transform: uppercase;
}

.invest-detail__facts strong {
  margin-top: var(--dv-space-2);
  /* A budget in the billions is one unbreakable run of digits and spaces. */
  overflow-wrap: anywhere;
  font-size: var(--dv-text-xl);
}



.invest-detail__layout article > section,
.invest-detail__layout article > :deep(.project-gallery) {
  padding: var(--dv-space-6) 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.invest-detail__layout h2,
.invest-detail__map h2 {
  margin: 0 0 var(--dv-space-4);
  font-size: 1.6rem;
}

.invest-detail__lead {
  margin: 0 0 var(--dv-space-10);
  font-size: var(--dv-text-2xl);
  line-height: var(--dv-leading-snug);
}

.invest-rich-text {
  line-height: var(--dv-leading-relaxed);
}

.invest-detail__documents {
  padding: 0;
  list-style: none;
}

.invest-detail__documents li {
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.invest-detail__documents a,
.invest-detail__documents li > span {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-5);
  padding: var(--dv-space-4) 0;
  color: inherit;
  text-decoration: none;
}

.invest-detail__documents a > span,
.invest-detail__documents li > span > span {
  display: grid;
  gap: var(--dv-space-1);
}

.invest-detail__documents small {
  color: var(--dv-text-muted);
}

.invest-detail__documents i {
  color: var(--dv-accent);
  font-size: 1.4rem;
  font-style: normal;
}

.invest-detail aside section {
  margin-bottom: var(--dv-space-4);
  padding: var(--dv-space-5);
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}

.invest-detail dl {
  display: grid;
  gap: var(--dv-space-1);
}

.invest-detail dt {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  text-transform: uppercase;
}

.invest-detail dd {
  margin: 0 0 var(--dv-space-3);
  font-weight: var(--dv-weight-bold);
}

.invest-detail address {
  margin-bottom: var(--dv-space-3);
  font-style: normal;
  line-height: var(--dv-leading-normal);
}

.invest-detail__map {
  display: grid;
  gap: var(--dv-space-5);
  padding-top: var(--dv-space-8);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.invest-detail__map header p,
.invest-detail__map header h2 {
  margin: 0;
}

.invest-detail__map-fallback {
  display: grid;
  min-height: 470px;
  place-items: center;
  background: var(--dv-surface-sunken);
  color: var(--dv-text-muted);
}

@media (max-width: 780px) {
  .invest-detail__hero,
  .invest-detail__layout {
    grid-template-columns: 1fr;
  }

  .invest-detail__hero > img,
  .invest-detail__placeholder {
    grid-row: 1;
  }

  .invest-detail__facts div:nth-child(2n) {
    border-right: 0;
  }
}

@media (max-width: 480px) {
  .invest-detail {
    width: calc(100% - 24px);
  }

  .invest-detail__facts {
    grid-template-columns: 1fr;
  }

  .invest-detail__facts div {
    border-right: 0;
    border-bottom: var(--dv-border-width) solid var(--dv-border);
  }

  .invest-detail__hero h1 {
    font-size: 2.75rem;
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
