<script setup lang="ts">
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { useAsyncData, useHead, useRoute, useRouter } from 'nuxt/app'
import { ref } from 'vue'
import { formatDiscussionDate } from '../../public-discussions-view'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionsNav from '../components/PublicDiscussionsNav.vue'

const client = usePublicDiscussionsClient()
const route = useRoute()
const router = useRouter()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const timing = ref<'upcoming' | 'past' | 'all'>(
  route.query.timing === 'past' || route.query.timing === 'all'
    ? route.query.timing
    : 'upcoming',
)
const page = ref(Math.max(1, Number(route.query.page) || 1))
const { data, error, pending, refresh } = await useAsyncData(
  'public-discussions-consultations',
  () =>
    client.consultations.list({
      query: query.value.trim(),
      timing: timing.value,
      startsFrom: null,
      startsTo: null,
      page: page.value,
      pageSize: 50,
    }),
)

async function apply(): Promise<void> {
  page.value = 1
  await router.replace({
    query: {
      ...(query.value.trim() ? { q: query.value.trim() } : {}),
      ...(timing.value !== 'upcoming' ? { timing: timing.value } : {}),
    },
  })
  await refresh()
}

async function changePage(next: number): Promise<void> {
  page.value = next
  await router.replace({ query: { ...route.query, page: String(next) } })
  await refresh()
}

useHead({ title: 'Відкриті зустрічі · DOSVIT' })
</script>

<template>
  <main class="consultations-index">
    <header>
      <div>
        <p>Зустріньмося наживо</p>
        <h1>Відкриті зустрічі</h1>
      </div>
      <PublicDiscussionsNav />
    </header>

    <form class="dv-filter-bar consultations-index__filters" role="search" @submit.prevent="apply">
      <label class="dv-field">
        <span class="dv-label">Пошук зустрічі</span>
        <input class="dv-input" v-model="query" type="search" maxlength="200" placeholder="Назва або тема" />
      </label>
      <div class="dv-field">
        <span class="dv-label">Період</span>
        <Select v-model="timing">
          <SelectTrigger class="w-full" aria-label="Період">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="upcoming">Майбутні</SelectItem>
            <SelectItem value="past">Минулі</SelectItem>
            <SelectItem value="all">Усі</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Знайти</button>
      </div>
    </form>

    <p v-if="pending" class="dv-state">Завантажуємо зустрічі…</p>
    <p v-else-if="error" class="dv-state consultations-index__state--error" role="alert">
      Не вдалося завантажити зустрічі.
    </p>
    <p v-else-if="!data?.items.length" class="dv-state">
      За цими умовами зустрічей немає.
    </p>
    <section v-else class="consultations-index__list" aria-live="polite">
      <NuxtLink v-for="meeting in data.items" :key="meeting.id" :to="meeting.publicPath">
        <time :datetime="meeting.startsAt">
          <strong>{{ new Date(meeting.startsAt).toLocaleDateString('uk-UA', { day: '2-digit' }) }}</strong>
          <span>{{ new Date(meeting.startsAt).toLocaleDateString('uk-UA', { month: 'short' }) }}</span>
        </time>
        <div>
          <span>{{ meeting.timing === 'upcoming' ? 'Майбутня зустріч' : 'Зустріч відбулася' }}</span>
          <h2>{{ meeting.title }}</h2>
          <p>{{ meeting.addressLabel }}</p>
        </div>
        <aside>
          {{ formatDiscussionDate(meeting.startsAt) }}
          <b aria-hidden="true"><Icon name="lucide:arrow-up-right" /></b>
        </aside>
      </NuxtLink>
    </section>

    <nav v-if="data && data.total > data.pageSize" class="dv-pagination" aria-label="Сторінки зустрічей">
      <button class="dv-btn" type="button" :disabled="page <= 1" @click="changePage(page - 1)">
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        Назад
      </button>
      <span>{{ data.page }} / {{ Math.ceil(data.total / data.pageSize) }}</span>
      <button class="dv-btn" type="button" :disabled="page >= Math.ceil(data.total / data.pageSize)" @click="changePage(page + 1)">
        Далі
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </button>
    </nav>
  </main>
</template>

<style scoped>
.consultations-index {
  display: grid;
  gap: var(--dv-space-8);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin-inline: auto;
  padding-block: var(--dv-page-top) var(--dv-page-bottom);
  color: var(--dv-text);
}

.consultations-index > header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-8);
  padding-top: var(--dv-section-gap);
}

.consultations-index > header p {
  margin: 0;
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.consultations-index h1 {
  max-width: 50rem;
  margin: var(--dv-space-2) 0 0;
  color: var(--dv-text);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.consultations-index__list {
  display: grid;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.consultations-index__list > a {
  display: grid;
  grid-template-columns: 6rem minmax(0, 1fr) minmax(12rem, 0.4fr);
  gap: clamp(1rem, 4vw, 3rem);
  align-items: center;
  padding: var(--dv-space-6) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  color: var(--dv-text);
  text-decoration: none;
}

.consultations-index__list time {
  display: grid;
  justify-items: center;
  padding: var(--dv-space-3);
  border-radius: 0.8rem;
  color: var(--dv-text-inverse);
  background: var(--dv-accent);
}

.consultations-index__list time strong {
  font-size: 2rem;
}

.consultations-index__list > a > div > span {
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-transform: uppercase;
}

.consultations-index__list h2 {
  margin: var(--dv-space-2) 0;
  color: var(--dv-text);
}

.consultations-index__list p,
.consultations-index__list aside {
  margin: 0;
  color: var(--dv-text-muted);
}

.consultations-index__list aside {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-4);
  font-size: var(--dv-text-sm);
}

.consultations-index__list a:hover h2,
.consultations-index__list a:hover aside b {
  color: var(--dv-accent);
}

@media (max-width: 50rem) {
  .consultations-index > header {
    align-items: flex-start;
    flex-direction: column;
  }

  .consultations-index__list > a {
    grid-template-columns: 4.5rem minmax(0, 1fr);
  }

  .consultations-index__list aside {
    grid-column: 2;
  }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}


.consultations-index > *,
.consultations-index__filters > *,
.consultations-index > header > * {
  min-width: 0;
}
</style>
