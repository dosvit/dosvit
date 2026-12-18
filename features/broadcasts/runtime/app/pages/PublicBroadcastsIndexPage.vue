<script setup lang="ts">
import {
  type BroadcastVideoKind,
  broadcastIdentifierSchema,
} from '@dosvit/contracts/broadcasts'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { navigateTo, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { useBroadcastsClient } from '../../use-broadcasts-client'

const route = useRoute()
const client = useBroadcastsClient()
const routeKind =
  route.query.kind === 'surveillance' ? 'surveillance' : 'board_meeting'
const queryIdentifier = (value: unknown): string =>
  typeof value === 'string' &&
  broadcastIdentifierSchema.safeParse(value).success
    ? value
    : 'all'
const querySearch =
  typeof route.query.search === 'string' &&
  route.query.search.trim().length > 0 &&
  route.query.search.trim().length <= 200
    ? route.query.search.trim()
    : ''
const kind = ref<BroadcastVideoKind>(routeKind)
const filters = reactive({
  search: querySearch,
  sessionId:
    routeKind === 'board_meeting'
      ? queryIdentifier(route.query.session)
      : 'all',
  convocationId:
    routeKind === 'board_meeting'
      ? queryIdentifier(route.query.convocation)
      : 'all',
})
const applied = ref({ ...filters })
const page = ref(
  typeof route.query.page === 'string' &&
    Number.isSafeInteger(Number(route.query.page)) &&
    Number(route.query.page) > 0
    ? Number(route.query.page)
    : 1,
)
const pageSize = 10

const { data, error, pending, refresh } = await useAsyncData(
  'broadcasts-public-index',
  async () => {
    const [videos, facets, about] = await Promise.all([
      client.list({
        kind: kind.value,
        page: page.value,
        pageSize,
        ...(applied.value.search ? { search: applied.value.search } : {}),
        sessionIds:
          kind.value !== 'board_meeting' || applied.value.sessionId === 'all'
            ? []
            : [applied.value.sessionId],
        convocationIds:
          kind.value !== 'board_meeting' ||
          applied.value.convocationId === 'all'
            ? []
            : [applied.value.convocationId],
      }),
      client.facets({ kind: kind.value }),
      client.about({ kind: kind.value }),
    ])
    return { videos, facets, about }
  },
)

const pageCount = computed(() =>
  Math.max(1, Math.ceil((data.value?.videos.total ?? 0) / pageSize)),
)

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value))
}

function syncQuery(): void {
  void navigateTo(
    {
      query: {
        ...(kind.value === 'surveillance' ? { kind: 'surveillance' } : {}),
        ...(applied.value.search ? { search: applied.value.search } : {}),
        ...(kind.value !== 'board_meeting' || applied.value.sessionId === 'all'
          ? {}
          : { session: applied.value.sessionId }),
        ...(kind.value !== 'board_meeting' ||
        applied.value.convocationId === 'all'
          ? {}
          : { convocation: applied.value.convocationId }),
        ...(page.value > 1 ? { page: String(page.value) } : {}),
      },
    },
    { replace: true },
  )
}

function selectKind(nextKind: BroadcastVideoKind): void {
  kind.value = nextKind
  Object.assign(filters, {
    search: '',
    sessionId: 'all',
    convocationId: 'all',
  })
  applied.value = { ...filters }
  page.value = 1
  syncQuery()
  void refresh()
}

function applyFilters(): void {
  applied.value = {
    search: filters.search.trim(),
    sessionId: filters.sessionId,
    convocationId: filters.convocationId,
  }
  page.value = 1
  syncQuery()
  void refresh()
}

function resetFilters(): void {
  Object.assign(filters, {
    search: '',
    sessionId: 'all',
    convocationId: 'all',
  })
  applied.value = { ...filters }
  page.value = 1
  syncQuery()
  void refresh()
}

function changePage(nextPage: number): void {
  page.value = nextPage
  syncQuery()
  void refresh()
}

useHead({
  title: 'Трансляції громади · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Записи засідань ради та публічні оглядові трансляції громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page dv-stack broadcasts-index">
    <header class="dv-page-header broadcasts-hero">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Відкрито для громади</p>
        <h1 class="dv-page-header__title">Трансляції</h1>
      </div>
      <nav
        class="dv-page-header__aside dv-segmented"
        aria-label="Види трансляцій"
      >
        <button
          type="button"
          :aria-pressed="kind === 'board_meeting'"
          @click="selectKind('board_meeting')"
        >
          Засідання ради
        </button>
        <button
          type="button"
          :aria-pressed="kind === 'surveillance'"
          @click="selectKind('surveillance')"
        >
          Оглядові камери
        </button>
      </nav>
    </header>

    <section v-if="data?.about.bodyHtml" class="broadcasts-about">
      <span>Про розділ</span>
      <!-- HTML is produced only by the shared server allow-list renderer. -->
      <div v-html="data.about.bodyHtml" />
    </section>

    <form class="dv-filter-bar broadcasts-filters" @submit.prevent="applyFilters">
      <label class="dv-field">
        <span class="dv-label">Пошук</span>
        <input class="dv-input"
          v-model="filters.search"
          type="search"
          maxlength="200"
          placeholder="Назва або опис"
        />
      </label>
      <template v-if="kind === 'board_meeting'">
        <div class="dv-field">
          <span class="dv-label">Сесія</span>
          <Select v-model="filters.sessionId">
            <SelectTrigger class="w-full" aria-label="Сесія">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Усі сесії</SelectItem>
              <SelectItem
                v-for="session in data?.facets.sessions ?? []"
                :key="session.id"
                :value="session.id"
              >
                {{ session.title }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="dv-field">
          <span class="dv-label">Скликання</span>
          <Select v-model="filters.convocationId">
            <SelectTrigger class="w-full" aria-label="Скликання">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Усі скликання</SelectItem>
              <SelectItem
                v-for="convocation in data?.facets.convocations ?? []"
                :key="convocation.id"
                :value="convocation.id"
              >
                {{ convocation.title }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </template>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Показати</button>
      </div>
    </form>

    <div class="dv-section-header broadcasts-result-heading">
      <h2 class="dv-section-header__title">
        {{
          kind === 'board_meeting'
            ? 'Записи засідань'
            : 'Публічні трансляції'
        }}
      </h2>
      <p aria-live="polite">Знайдено: {{ data?.videos.total ?? '—' }}</p>
    </div>

    <p v-if="pending" class="broadcasts-notice" aria-live="polite">
      Оновлюємо перелік…
    </p>
    <section v-else-if="error" class="dv-empty">
      <b aria-hidden="true"><Icon name="lucide:circle-alert" /></b>
      <div>
        <h2 class="dv-empty__title">Трансляції тимчасово недоступні</h2>
        <p class="dv-empty__text">Спробуйте оновити сторінку трохи пізніше.</p>
      </div>
    </section>
    <section
      v-else-if="data?.videos.items.length"
      class="broadcasts-grid"
      aria-label="Перелік трансляцій"
    >
      <NuxtLink
        v-for="video in data.videos.items"
        :key="video.id"
        class="dv-card dv-card-link broadcast-card"
        :to="`/broadcasts/${video.id}`"
      >
        <div class="broadcast-card__media">
          <img
            v-if="video.cover?.imageUrl"
            :src="video.cover.imageUrl"
            :alt="`Обкладинка трансляції «${video.title}»`"
            loading="lazy"
            decoding="async"
          />
          <span class="broadcast-card__play" aria-hidden="true"><Icon name="lucide:circle-play" /></span>
          <small>
            {{
              video.kind === 'board_meeting'
                ? 'Запис засідання'
                : 'Оглядова трансляція'
            }}
          </small>
        </div>
        <div class="broadcast-card__body">
          <time :datetime="video.eventAt">
            {{ formatDate(video.eventAt) }}
          </time>
          <h2>{{ video.title }}</h2>
          <p v-if="video.description">{{ video.description }}</p>
          <dl>
            <template v-if="video.session">
              <dt>Сесія</dt>
              <dd>{{ video.session.title }}</dd>
            </template>
            <template v-if="video.convocation">
              <dt>Скликання</dt>
              <dd>{{ video.convocation.title }}</dd>
            </template>
            <template v-if="video.durationLabel">
              <dt>Тривалість</dt>
              <dd>{{ video.durationLabel }}</dd>
            </template>
          </dl>
          <b>Переглянути <i aria-hidden="true"><Icon name="lucide:arrow-right" /></i></b>
        </div>
      </NuxtLink>
    </section>
    <section v-else class="dv-empty">
      <b aria-hidden="true"><Icon name="lucide:search" /></b>
      <div>
        <h2 class="dv-empty__title">Трансляцій за цими умовами немає</h2>
        <p class="dv-empty__text">Змініть фільтри або пошуковий запит.</p>
        <button class="dv-btn" type="button" @click="resetFilters">
          Скинути фільтри
        </button>
      </div>
    </section>

    <nav
      v-if="data && data.videos.total > 0"
      class="dv-pagination"
      aria-label="Сторінки трансляцій"
    >
      <button class="dv-btn"
        type="button"
        :disabled="page <= 1"
        @click="changePage(page - 1)"
      >
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        Новіші
      </button>
      <span>{{ page }} / {{ pageCount }}</span>
      <button class="dv-btn"
        type="button"
        :disabled="page >= pageCount"
        @click="changePage(page + 1)"
      >
        Старіші
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </button>
    </nav>
  </main>
</template>

<style scoped>
.broadcasts-index {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: clamp(48px, 8vw, 92px) 0 96px;
  color: var(--dv-text);
}

.broadcasts-about > span {
  margin: 0 0 var(--dv-space-3);
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}




.broadcasts-about {
  display: grid;
  grid-template-columns: 180px minmax(0, 720px);
  gap: var(--dv-space-10);
  padding: var(--dv-space-8) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.broadcasts-about > div {
  color: var(--dv-text-subtle);
  line-height: var(--dv-leading-relaxed);
}

.broadcasts-about :deep(p) {
  margin: 0 0 0.75em;
}

.broadcasts-about :deep(a) {
  color: var(--dv-link);
}


.broadcasts-result-heading p {
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.broadcasts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-5);
}

.broadcast-card {
  display: grid;
  grid-template-columns: minmax(150px, 0.42fr) minmax(0, 1fr);
  min-height: 280px;
  /* The media panel bleeds to the card edge, so the radius has to clip it. */
  overflow: hidden;
}

.broadcast-card__media {
  position: relative;
  display: flex;
  overflow: hidden;
  flex-direction: column;
  justify-content: space-between;
  padding: var(--dv-space-5);
  color: white;
  background:
    linear-gradient(145deg, color-mix(in oklab, var(--dv-neutral-950) 12%, transparent), transparent 62%),
    var(--dv-accent);
}

.broadcast-card__media::after {
  position: absolute;
  inset: 0;
  z-index: 1;
  background: linear-gradient(
    145deg,
    color-mix(in oklab, var(--dv-neutral-950) 20%, transparent),
    color-mix(in oklab, var(--dv-neutral-950) 4%, transparent) 48%,
    color-mix(in oklab, var(--dv-neutral-950) 72%, transparent)
  );
  content: '';
  pointer-events: none;
}

.broadcast-card__media img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.broadcast-card__play {
  position: relative;
  z-index: 2;
  display: grid;
  width: 58px;
  height: 58px;
  place-items: center;
  padding-left: var(--dv-space-1);
  font-size: var(--dv-text-xl);
  border: 2px solid white;
  border-radius: 50%;
}

.broadcast-card__media small {
  position: relative;
  z-index: 2;
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.broadcast-card__body {
  display: flex;
  flex-direction: column;
  padding: var(--dv-space-6);
}

.broadcast-card time {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

.broadcast-card h2 {
  margin: var(--dv-space-3) 0 var(--dv-space-2);
  font-size: var(--dv-title-section);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.broadcast-card p {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
  line-height: var(--dv-leading-normal);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.broadcast-card dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--dv-space-1) var(--dv-space-2);
  margin: var(--dv-space-4) 0;
  font-size: var(--dv-text-2xs);
}

.broadcast-card dt {
  color: var(--dv-text-muted);
}

.broadcast-card dd {
  margin: 0;
  font-weight: var(--dv-weight-bold);
}

.broadcast-card__body > b {
  margin-top: auto;
  color: var(--dv-link);
  font-size: var(--dv-text-xs);
}

.broadcast-card__body > b i {
  margin-left: var(--dv-space-2);
  font-style: normal;
}

.broadcasts-notice {
  min-height: 180px;
  padding-top: var(--dv-space-10);
  color: var(--dv-text-muted);
}

@media (max-width: 900px) {
  .broadcasts-grid {
    grid-template-columns: 1fr;
  }

  .broadcasts-filters {
    grid-template-columns: 1fr 1fr;
  }
}

@media (max-width: 640px) {
  .broadcasts-index {
    width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  }

  .broadcasts-hero {
    grid-template-columns: 1fr;
  }

  .broadcasts-about {
    grid-template-columns: 1fr;
    gap: var(--dv-space-2);
  }

  .broadcasts-filters {
    grid-template-columns: 1fr;
  }

  .broadcast-card {
    grid-template-columns: 1fr;
  }

  .broadcast-card__media {
    min-height: 150px;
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
