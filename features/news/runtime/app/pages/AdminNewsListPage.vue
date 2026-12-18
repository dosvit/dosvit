<script setup lang="ts">
import {
  describeMutationFailure,
  type MutationFailureMessages,
} from '@dosvit/admin-forms/mutation-failure'
import type { NewsArticleState } from '@dosvit/contracts/news'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { newsFeatureDefinition } from '../../../definition'
import { useNewsClient } from '../../use-news-client'

type StateFilter = 'all' | NewsArticleState

const materialForms = {
  one: 'матеріал',
  few: 'матеріали',
  many: 'матеріалів',
} as const

const client = useNewsClient()
const filters = reactive<{
  search: string
  state: StateFilter
  categoryId: string
}>({
  search: '',
  state: 'all',
  categoryId: 'all',
})
const applied = ref({ ...filters })
const page = ref(1)
const pageSize = 20
const mutatingId = ref<string | null>(null)
const mutationError = ref('')

const { data, error, pending, refresh } = await useAsyncData(
  'news-admin-list',
  async () => {
    const [articles, references] = await Promise.all([
      client.admin.list({
        page: page.value,
        pageSize,
        ...(applied.value.search ? { search: applied.value.search } : {}),
        ...(applied.value.state === 'all'
          ? {}
          : { state: applied.value.state }),
        ...(applied.value.categoryId === 'all'
          ? {}
          : { categoryId: applied.value.categoryId }),
      }),
      client.admin.references({}),
    ])
    return { articles, references }
  },
)

const pageCount = computed(() =>
  Math.max(1, Math.ceil((data.value?.articles.total ?? 0) / pageSize)),
)
const stateOptions = [
  { label: 'Усі стани', value: 'all' },
  { label: 'Чернетки', value: 'draft' },
  { label: 'Опубліковані', value: 'published' },
  { label: 'Архів', value: 'archived' },
]
const categoryOptions = computed(() => [
  { label: 'Усі категорії', value: 'all' },
  ...(data.value?.references.categories ?? []).map((category) => ({
    label: category.isActive ? category.label : `${category.label} · неактивна`,
    value: category.id,
  })),
])

function stateLabel(state: NewsArticleState): string {
  if (state === 'published') {
    return 'Опубліковано'
  }
  return state === 'archived' ? 'Архів' : 'Чернетка'
}

function stateColor(
  state: NewsArticleState,
): 'success' | 'neutral' | 'warning' {
  if (state === 'published') {
    return 'success'
  }
  return state === 'archived' ? 'neutral' : 'warning'
}

function formatDate(value: string | null): string {
  if (!value) {
    return '—'
  }
  return new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value))
}

function applyFilters(): void {
  applied.value = {
    search: filters.search.trim(),
    state: filters.state,
    categoryId: filters.categoryId,
  }
  page.value = 1
  void refresh()
}

function changePage(nextPage: number): void {
  page.value = nextPage
  void refresh()
}

async function runMutation(
  id: string,
  operation: () => Promise<unknown>,
  messages: MutationFailureMessages,
): Promise<void> {
  mutatingId.value = id
  mutationError.value = ''
  try {
    await operation()
    await refresh()
  } catch (error) {
    mutationError.value = describeMutationFailure(error, messages)
  } finally {
    mutatingId.value = null
  }
}

async function publishNow(id: string): Promise<void> {
  await runMutation(id, () => client.admin.publish({ id, publishedAt: null }), {
    conflict:
      'Матеріал не можна опублікувати: перевірте, що категорія активна, зображення готові, а матеріал ще не опублікований.',
    fallback: 'Не вдалося опублікувати матеріал. Спробуйте ще раз.',
  })
}

async function schedule(id: string): Promise<void> {
  const raw = globalThis.prompt(
    'Вкажіть дату й час публікації у форматі 2026-12-31T09:00',
  )
  if (!raw) {
    return
  }
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) {
    mutationError.value = 'Дата публікації має некоректний формат.'
    return
  }
  await runMutation(
    id,
    () => client.admin.publish({ id, publishedAt: parsed.toISOString() }),
    {
      conflict:
        'Матеріал не можна запланувати: перевірте, що категорія активна, зображення готові, а матеріал ще не опублікований.',
      fallback: 'Не вдалося запланувати матеріал. Спробуйте ще раз.',
    },
  )
}

async function unpublish(id: string, title: string): Promise<void> {
  if (
    !globalThis.confirm(
      `Зняти «${title}» з публікації? Матеріал повернеться до чернеток.`,
    )
  ) {
    return
  }
  await runMutation(id, () => client.admin.unpublish({ id }), {
    conflict: 'Матеріал уже не опублікований. Оновіть сторінку.',
    fallback: 'Не вдалося зняти матеріал з публікації. Спробуйте ще раз.',
  })
}

async function archive(id: string, title: string): Promise<void> {
  if (!globalThis.confirm(`Архівувати «${title}»?`)) {
    return
  }
  await runMutation(id, () => client.admin.archive({ id }), {
    conflict: 'Цей матеріал зараз не можна архівувати. Оновіть сторінку.',
    fallback: 'Не вдалося архівувати матеріал. Спробуйте ще раз.',
  })
}

async function restore(id: string): Promise<void> {
  await runMutation(id, () => client.admin.restore({ id }), {
    conflict: 'Матеріал уже не в архіві. Оновіть сторінку.',
    fallback: 'Не вдалося відновити матеріал з архіву. Спробуйте ще раз.',
  })
}

async function remove(id: string, title: string): Promise<void> {
  if (
    !globalThis.confirm(
      `Безповоротно видалити «${title}»? Цю дію не можна скасувати.`,
    )
  ) {
    return
  }
  await runMutation(id, () => client.admin.remove({ id }), {
    conflict: 'Видалити можна лише архівний матеріал.',
    fallback: 'Не вдалося видалити архівний матеріал. Спробуйте ще раз.',
  })
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy news-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ newsFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Новини</h1>
        <span class="dv-page-header__lead">
          Чернетки, публікації та заплановані матеріали громади.
        </span>
      </div>
      <div class="dv-page-header__aside">
        <UButton to="/news/dictionaries" color="neutral" variant="soft">
          Категорії й теги
        </UButton>
        <UButton to="/news/new">Створити новину</UButton>
      </div>
    </header>

    <UCard class="dv-filter-bar news-admin__filters">
      <form @submit.prevent="applyFilters">
        <UFormField label="Пошук">
          <UInput
            v-model="filters.search"
            maxlength="200"
            placeholder="Заголовок, анонс або slug"
          />
        </UFormField>
        <UFormField label="Стан">
          <USelect
            v-model="filters.state"
            :items="stateOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Категорія">
          <USelect
            v-model="filters.categoryId"
            :items="categoryOptions"
            value-key="value"
          />
        </UFormField>
        <UButton type="submit" :loading="pending">Застосувати</UButton>
      </form>
    </UCard>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Список недоступний"
      description="Не вдалося завантажити новини. Перевірте доступ і повторіть."
    />
    <UAlert
      v-if="mutationError"
      color="error"
      variant="subtle"
      title="Дію не виконано"
      :description="mutationError"
    />

    <UCard v-if="!error" class="news-admin__table-card">
      <div v-if="pending && !data" class="dv-skeleton-stack">
        <USkeleton v-for="row in 5" :key="row" />
      </div>
      <div v-else-if="data?.articles.items.length" class="dv-table-scroll table-scroll">
        <table>
          <thead>
            <tr>
              <th>Матеріал</th>
              <th>Категорія</th>
              <th>Публікація</th>
              <th>Стан</th>
              <th><span class="sr-only">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="article in data.articles.items" :key="article.id">
              <td>
                <NuxtLink :to="`/news/${article.id}`">
                  {{ article.title }}
                </NuxtLink>
                <small>/{{ article.slug }}</small>
                <div class="news-admin__flags">
                  <UBadge
                    v-if="article.isPinned"
                    color="primary"
                    variant="subtle"
                  >
                    Закріплена
                  </UBadge>
                  <UBadge
                    v-if="article.isHighlighted"
                    color="warning"
                    variant="subtle"
                  >
                    Важлива
                  </UBadge>
                </div>
              </td>
              <td>
                <span class="news-admin__category">
                  <i
                    :style="{
                      background: article.category.color ?? '#9ca3af',
                    }"
                  />
                  {{ article.category.label }}
                </span>
                <small>{{ article.tags.map((tag) => tag.label).join(', ') }}</small>
              </td>
              <td>{{ formatDate(article.publishedAt) }}</td>
              <td>
                <UBadge
                  :color="stateColor(article.state)"
                  variant="subtle"
                >
                  {{ stateLabel(article.state) }}
                </UBadge>
              </td>
              <td>
                <div class="dv-actions news-admin__row-actions">
                  <UButton
                    :to="`/news/${article.id}`"
                    color="neutral"
                    variant="ghost"
                    size="sm"
                  >
                    {{
                      article.state === 'draft' ? 'Редагувати' : 'Переглянути'
                    }}
                  </UButton>
                  <template v-if="article.state === 'draft'">
                    <UButton
                      color="success"
                      variant="ghost"
                      size="sm"
                      :loading="mutatingId === article.id"
                      @click="publishNow(article.id)"
                    >
                      Опублікувати
                    </UButton>
                    <UButton
                      color="primary"
                      variant="ghost"
                      size="sm"
                      :loading="mutatingId === article.id"
                      @click="schedule(article.id)"
                    >
                      Запланувати
                    </UButton>
                  </template>
                  <UButton
                    v-if="article.state === 'published'"
                    color="warning"
                    variant="ghost"
                    size="sm"
                    :loading="mutatingId === article.id"
                    @click="unpublish(article.id, article.title)"
                  >
                    Зняти
                  </UButton>
                  <UButton
                    v-if="article.state !== 'archived'"
                    color="neutral"
                    variant="ghost"
                    size="sm"
                    :loading="mutatingId === article.id"
                    @click="archive(article.id, article.title)"
                  >
                    Архів
                  </UButton>
                  <template v-else>
                    <UButton
                      color="primary"
                      variant="ghost"
                      size="sm"
                      :loading="mutatingId === article.id"
                      @click="restore(article.id)"
                    >
                      Відновити
                    </UButton>
                    <UButton
                      color="error"
                      variant="ghost"
                      size="sm"
                      :loading="mutatingId === article.id"
                      @click="remove(article.id, article.title)"
                    >
                      Видалити
                    </UButton>
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="dv-empty">
        <span aria-hidden="true"><UIcon name="i-lucide-file-plus-2" /></span>
        <div>
          <h2>Матеріалів за цими умовами немає</h2>
          <p>Змініть фільтри або створіть першу новину.</p>
        </div>
        <UButton to="/news/new" variant="soft">Створити новину</UButton>
      </div>

      <template v-if="data && data.articles.total > 0" #footer>
        <div class="dv-pagination news-admin__pagination">
          <span>
            {{ data.articles.total }}
            {{ ukrainianPlural(data.articles.total, materialForms) }} · сторінка
            {{ page }} з
            {{ pageCount }}
          </span>
          <div>
            <UButton
              color="neutral"
              variant="ghost"
              :disabled="page <= 1"
              @click="changePage(page - 1)"
            >
              Назад
            </UButton>
            <UButton
              color="neutral"
              variant="ghost"
              :disabled="page >= pageCount"
              @click="changePage(page + 1)"
            >
              Далі
            </UButton>
          </div>
        </div>
      </template>
    </UCard>
  </main>
</template>

<style scoped>
.news-admin__filters {
  margin-bottom: var(--dv-space-5);
}

.news-admin__filters form {
  display: grid;
  grid-template-columns: minmax(220px, 1.4fr) 0.8fr 1fr auto;
  gap: var(--dv-space-3);
  align-items: end;
}


.table-scroll {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: var(--dv-space-4) var(--dv-space-3);
  text-align: left;
  vertical-align: top;
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

th {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

td:first-child {
  min-width: 290px;
}

td:last-child {
  min-width: 290px;
}

td a {
  color: var(--ui-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

td small {
  display: block;
  margin-top: var(--dv-space-1);
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.news-admin__flags,
.news-admin__row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
  margin-top: var(--dv-space-2);
}

.news-admin__category {
  display: inline-flex;
  gap: var(--dv-space-2);
  align-items: center;
}

.news-admin__category i {
  width: 8px;
  height: 8px;
}













.news-admin__pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.news-admin__pagination > span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

@media (max-width: 840px) {


  .news-admin__filters form {
    grid-template-columns: 1fr;
  }
}
</style>
