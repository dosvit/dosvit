<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'

import { formatDiscussionDate } from '../../public-discussions-view'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionsAdminNav from '../components/PublicDiscussionsAdminNav.vue'

const client = usePublicDiscussionsClient()
const query = ref('')
const moderation = ref<'all' | 'visible' | 'hidden'>('all')
const targetKind = ref<'all' | 'act' | 'section'>('all')
const page = ref(1)
const changingId = ref<string | null>(null)
const actionError = ref('')

const { data, error, pending, refresh } = await useAsyncData(
  'public-discussions-admin-moderation',
  () =>
    client.admin.comments.list({
      query: query.value.trim(),
      moderation: moderation.value === 'all' ? [] : [moderation.value],
      targetKinds: targetKind.value === 'all' ? [] : [targetKind.value],
      page: page.value,
      pageSize: 50,
    }),
)

const pageCount = computed(() =>
  data.value
    ? Math.max(1, Math.ceil(data.value.total / data.value.pageSize))
    : 1,
)

async function applyFilters(): Promise<void> {
  page.value = 1
  await refresh()
}

async function changePage(nextPage: number): Promise<void> {
  page.value = Math.max(1, Math.min(pageCount.value, nextPage))
  await refresh()
}

async function setModeration(
  commentId: string,
  expectedUpdatedAt: string,
  nextModeration: 'visible' | 'hidden',
): Promise<void> {
  changingId.value = commentId
  actionError.value = ''
  try {
    await client.admin.moderation({
      commentId,
      expectedUpdatedAt,
      moderation: nextModeration,
    })
    await refresh()
  } catch {
    actionError.value =
      'Стан коментаря не змінено. Оновіть список і повторіть дію.'
  } finally {
    changingId.value = null
  }
}

useHead({ title: 'Модерація обговорень · DOSVIT' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy moderation-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Громадські обговорення</p>
        <h1 class="dv-page-header__title">Модерація коментарів</h1>
      </div>
      <span class="dv-page-header__lead" v-if="data">{{ data.total }} у вибірці</span>
    </header>

    <PublicDiscussionsAdminNav />

    <form class="dv-filter-bar moderation-page__filters" @submit.prevent="applyFilters">
      <label class="wide">
        <span>Пошук</span>
        <input
          v-model="query"
          type="search"
          maxlength="200"
          placeholder="Текст, учасник або матеріал"
        />
      </label>
      <label>
        <span>Стан</span>
        <select v-model="moderation">
          <option value="all">Усі</option>
          <option value="visible">Видимі</option>
          <option value="hidden">Приховані</option>
        </select>
      </label>
      <label>
        <span>Місце коментаря</span>
        <select v-model="targetKind">
          <option value="all">Усі</option>
          <option value="act">Матеріал</option>
          <option value="section">Розділ матеріалу</option>
        </select>
      </label>
      <button type="submit">Застосувати</button>
    </form>

    <p v-if="actionError" class="dv-notice" role="alert">
      {{ actionError }}
    </p>
    <p v-if="pending" class="dv-state" role="status">
      Завантажуємо коментарі…
    </p>
    <p v-else-if="error" class="dv-notice" role="alert">
      Коментарі не завантажено. Перевірте право на модерацію.
    </p>

    <section v-else-if="data" class="moderation-page__results">
      <article v-for="comment in data.items" :key="comment.id">
        <header>
          <div>
            <strong>{{ comment.actor.displayName }}</strong>
            <span>{{ formatDiscussionDate(comment.createdAt) }}</span>
          </div>
          <span
            class="moderation-page__badge"
            :class="{ 'is-hidden': comment.moderation === 'hidden' }"
          >
            {{ comment.moderation === 'visible' ? 'Видимий' : 'Прихований' }}
          </span>
        </header>
        <p class="moderation-page__message">{{ comment.message }}</p>
        <footer>
          <NuxtLink :to="`/public-discussions/acts/${comment.actId}`">
            {{ comment.target.kind === 'section' ? 'Розділ' : 'Матеріал' }} ·
            {{ comment.targetLabel }}
          </NuxtLink>
          <button
            v-if="comment.moderation === 'visible'"
            type="button"
            :disabled="changingId === comment.id"
            @click="setModeration(comment.id, comment.updatedAt, 'hidden')"
          >
            Приховати
          </button>
          <button
            v-else
            type="button"
            :disabled="changingId === comment.id"
            @click="setModeration(comment.id, comment.updatedAt, 'visible')"
          >
            Відновити
          </button>
        </footer>
      </article>

      <p v-if="data.items.length === 0" class="dv-state">
        Коментарів за цими фільтрами немає.
      </p>

      <nav
        v-if="pageCount > 1"
        class="dv-pagination moderation-page__pagination"
        aria-label="Сторінки модерації"
      >
        <button
          type="button"
          :disabled="page <= 1"
          @click="changePage(page - 1)"
        >
          <UIcon name="i-lucide-arrow-left" aria-hidden="true" />
          Попередня
        </button>
        <span>Сторінка {{ page }} з {{ pageCount }}</span>
        <button
          type="button"
          :disabled="page >= pageCount"
          @click="changePage(page + 1)"
        >
          Наступна
          <UIcon name="i-lucide-arrow-right" aria-hidden="true" />
        </button>
      </nav>
    </section>
  </main>
</template>

<style scoped>

.moderation-page__heading,
.moderation-page article > header,
.moderation-page article > footer,
.moderation-page__pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dv-space-4);
}



.moderation-page h1 {
  margin: var(--dv-space-1) 0 0;
  color: var(--dv-text);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.moderation-page__filters {
  display: grid;
  grid-template-columns: minmax(14rem, 1fr) minmax(10rem, 0.35fr) minmax(12rem, 0.45fr) auto;
  gap: var(--dv-space-3);
  align-items: end;
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.8rem;
  background: var(--dv-surface-sunken);
}

.moderation-page__filters label {
  display: grid;
  gap: var(--dv-space-1);
}

.moderation-page__filters label > span {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.moderation-page__filters input,
.moderation-page__filters select,
.moderation-page button {
  min-height: 2.7rem;
  padding: var(--dv-space-3) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.55rem;
  color: inherit;
  background: var(--dv-surface);
  font: inherit;
}

.moderation-page button {
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.moderation-page button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.moderation-page__filters > button {
  border-color: var(--dv-text);
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
}

.moderation-page__results {
  display: grid;
  gap: var(--dv-space-3);
}

.moderation-page article {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-5);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.8rem;
  background: var(--dv-surface);
}

.moderation-page article header > div {
  display: grid;
  gap: var(--dv-space-1);
}

.moderation-page article header span,
.moderation-page__heading > span {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-xs);
}

.moderation-page__message {
  margin: 0;
  white-space: pre-wrap;
  line-height: var(--dv-leading-normal);
}

.moderation-page article footer a {
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.moderation-page__badge {
  padding: var(--dv-space-1) var(--dv-space-2);
  border-radius: 999px;
  color: var(--dv-text);
  background: var(--dv-success-soft);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.moderation-page article header .moderation-page__badge {
  color: var(--dv-text);
}

.moderation-page article header .moderation-page__badge.is-hidden {
  color: var(--dv-text-muted);
}

.moderation-page__badge.is-hidden {
  color: var(--dv-text-muted);
  background: var(--dv-info-soft);
}





.moderation-page__pagination {
  margin-top: var(--dv-space-2);
}

@media (max-width: 54rem) {
  .moderation-page__filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .moderation-page__filters .wide {
    grid-column: 1 / -1;
  }
}

@media (max-width: 38rem) {
  .moderation-page__heading,
  .moderation-page article > footer,
  .moderation-page__pagination {
    align-items: flex-start;
    flex-direction: column;
  }

  .moderation-page__filters {
    grid-template-columns: 1fr;
  }

  .moderation-page__filters .wide {
    grid-column: auto;
  }
}
</style>
