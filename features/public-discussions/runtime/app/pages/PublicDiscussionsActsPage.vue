<script setup lang="ts">
import type { PublicDiscussionLifecycle } from '@dosvit/contracts/public-discussions'
import { ukrainianPlural } from '@dosvit/localization'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { useAsyncData, useHead, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionActCard from '../components/PublicDiscussionActCard.vue'
import PublicDiscussionsNav from '../components/PublicDiscussionsNav.vue'

const client = usePublicDiscussionsClient()
const foundMaterialForms = {
  one: 'матеріал знайдено',
  few: 'матеріали знайдено',
  many: 'матеріалів знайдено',
} as const
const route = useRoute()
const router = useRouter()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const lifecycle = ref<
  '' | Extract<PublicDiscussionLifecycle, 'open' | 'closed'>
>(
  route.query.status === 'closed'
    ? 'closed'
    : route.query.status === 'open'
      ? 'open'
      : '',
)
const page = ref(Math.max(1, Number(route.query.page) || 1))
const view = ref<'grid' | 'list'>(route.query.view === 'list' ? 'list' : 'grid')

/*
 * A listbox item cannot carry an empty value, so "any state" travels as a
 * sentinel and is mapped back to the empty filter the request expects.
 */
const lifecycleChoice = computed({
  get: () => lifecycle.value || 'any',
  set: (next: string) => {
    lifecycle.value =
      next === 'open' ? 'open' : next === 'closed' ? 'closed' : ''
  },
})

const request = () => ({
  query: query.value.trim(),
  typeIds: [],
  tagIds: [],
  lifecycle: lifecycle.value ? [lifecycle.value] : [],
  openedFrom: null,
  openedTo: null,
  page: page.value,
  pageSize: 24,
  view: view.value,
})

const { data, error, pending, refresh } = await useAsyncData(
  'public-discussions-acts',
  () => client.acts.list(request()),
)

async function apply(): Promise<void> {
  page.value = 1
  await router.replace({
    query: {
      ...(query.value.trim() ? { q: query.value.trim() } : {}),
      ...(lifecycle.value ? { status: lifecycle.value } : {}),
      ...(view.value === 'list' ? { view: 'list' } : {}),
    },
  })
  await refresh()
}

async function changePage(next: number): Promise<void> {
  page.value = next
  await router.replace({ query: { ...route.query, page: String(next) } })
  await refresh()
}

useHead({ title: 'Усі обговорення · DOSVIT' })
</script>

<template>
  <main class="acts-index">
    <header class="acts-index__heading">
      <div>
        <p>Відкритий порядок денний</p>
        <h1>Обговорення</h1>
      </div>
      <PublicDiscussionsNav />
    </header>

    <form class="dv-filter-bar acts-index__filters" role="search" @submit.prevent="apply">
      <label class="dv-field">
        <span class="dv-label">Пошук</span>
        <input class="dv-input"
          v-model="query"
          type="search"
          maxlength="200"
          placeholder="Назва або тема"
        />
      </label>
      <div class="dv-field">
        <span class="dv-label">Стан</span>
        <Select v-model="lifecycleChoice">
          <SelectTrigger class="w-full" aria-label="Стан">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Усі публічні</SelectItem>
            <SelectItem value="open">Тривають</SelectItem>
            <SelectItem value="closed">Завершені</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <fieldset class="dv-fieldset">
        <legend class="dv-fieldset__legend">Вигляд</legend>
        <button class="dv-btn"
          type="button"
          :aria-pressed="view === 'grid'"
          @click="view = 'grid'; apply()"
        >
          Картки
        </button>
        <button class="dv-btn"
          type="button"
          :aria-pressed="view === 'list'"
          @click="view = 'list'; apply()"
        >
          Список
        </button>
      </fieldset>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary acts-index__submit" type="submit">Застосувати</button>
      </div>
    </form>

    <div class="acts-index__summary" aria-live="polite">
      <strong>{{ data?.total ?? 0 }}</strong>
      <span>
        {{ ukrainianPlural(data?.total ?? 0, foundMaterialForms) }}
      </span>
    </div>

    <p v-if="pending" class="dv-state">Шукаємо обговорення…</p>
    <p v-else-if="error" class="dv-state acts-index__state--error" role="alert">
      Не вдалося завантажити перелік.
    </p>
    <p v-else-if="!data?.items.length" class="dv-state">
      За цими умовами обговорень немає. Змініть пошуковий запит або стан.
    </p>
    <section v-else class="acts-index__results" :class="`acts-index__results--${view}`">
      <PublicDiscussionActCard v-for="act in data.items" :key="act.id" :act="act" />
    </section>

    <nav v-if="data && data.total > data.pageSize" class="dv-pagination" aria-label="Сторінки результатів">
      <button class="dv-btn" type="button" :disabled="page <= 1" @click="changePage(page - 1)">
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        Назад
      </button>
      <span>Сторінка {{ data.page }} з {{ Math.ceil(data.total / data.pageSize) }}</span>
      <button class="dv-btn"
        type="button"
        :disabled="page >= Math.ceil(data.total / data.pageSize)"
        @click="changePage(page + 1)"
      >
        Далі
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </button>
    </nav>
  </main>
</template>

<style scoped>
.acts-index {
  display: grid;
  gap: var(--dv-space-8);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin-inline: auto;
  padding-block: var(--dv-page-top) var(--dv-page-bottom);
  color: var(--dv-text);
}

.acts-index__heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-8);
  padding: var(--dv-section-gap) 0 1rem;
}

.acts-index__heading p {
  margin: 0;
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.acts-index h1 {
  margin: var(--dv-space-2) 0 0;
  color: var(--dv-text);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.acts-index__summary {
  display: flex;
  align-items: baseline;
  gap: var(--dv-space-3);
}

.acts-index__summary strong {
  color: var(--dv-accent);
  font-size: 2rem;
}

.acts-index__results {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--dv-space-4);
}



@media (max-width: 64rem) {
  .acts-index__results {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }


}

@media (max-width: 42rem) {
  .acts-index__results {
    grid-template-columns: 1fr;
  }

  .acts-index__heading {
    align-items: flex-start;
    flex-direction: column;
  }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}


.acts-index > *,
.acts-index__filters > *,
.acts-index__heading > * {
  min-width: 0;
}
</style>
