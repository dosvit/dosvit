<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { useDocumentsClient } from '../../use-documents-client'

const client = useDocumentsClient()
const collectionDocumentForms = {
  one: 'документ у добірці',
  few: 'документи у добірці',
  many: 'документів у добірці',
} as const
const fileForms = {
  one: 'файл',
  few: 'файли',
  many: 'файлів',
} as const
const filters = reactive({
  search: '',
  typeId: 'all',
  statusId: 'all',
  tagId: 'all',
  sessionId: 'all',
})
const applied = ref({ ...filters })
const page = ref(1)
const pageSize = 20

const { data, error, pending, refresh } = await useAsyncData(
  'documents-public-index',
  async () => {
    const [documents, facets, archives] = await Promise.all([
      client.list({
        page: page.value,
        pageSize,
        ...(applied.value.search ? { search: applied.value.search } : {}),
        typeIds: applied.value.typeId === 'all' ? [] : [applied.value.typeId],
        businessStatusIds:
          applied.value.statusId === 'all' ? [] : [applied.value.statusId],
        categoryIds: [],
        tagIds: applied.value.tagId === 'all' ? [] : [applied.value.tagId],
        sessionIds:
          applied.value.sessionId === 'all' ? [] : [applied.value.sessionId],
        convocationIds: [],
        order: 'publication-desc',
      }),
      client.facets({}),
      client.archives.list({}),
    ])
    return { documents, facets, archives }
  },
)

const pageCount = computed(() =>
  Math.max(1, Math.ceil((data.value?.documents.total ?? 0) / pageSize)),
)

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('uk-UA', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(`${value}T12:00:00.000Z`))
}

function applyFilters(): void {
  applied.value = {
    search: filters.search.trim(),
    typeId: filters.typeId,
    statusId: filters.statusId,
    tagId: filters.tagId,
    sessionId: filters.sessionId,
  }
  page.value = 1
  void refresh()
}

function resetFilters(): void {
  Object.assign(filters, {
    search: '',
    typeId: 'all',
    statusId: 'all',
    tagId: 'all',
    sessionId: 'all',
  })
  applied.value = { ...filters }
  page.value = 1
  void refresh()
}

function changePage(nextPage: number): void {
  page.value = nextPage
  void refresh()
}

useHead({
  title: 'Документи громади · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Офіційні рішення, розпорядження та архіви документів громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Офіційний фонд</p>
        <h1 class="dv-page-header__title">Документи громади</h1>
      </div>
      <aside class="dv-page-header__aside dv-figure">
        <strong>{{ data?.documents.total ?? '—' }}</strong>
        <span>
          {{
            ukrainianPlural(data?.documents.total ?? 0, collectionDocumentForms)
          }}
        </span>
      </aside>
    </header>

    <div class="dv-layout-rail">
      <aside class="dv-rail documents-archives">
        <div class="dv-rail__group">
          <p class="dv-rail__legend">Архівні фонди</p>
          <NuxtLink
            v-for="archive in data?.archives ?? []"
            :key="archive.id"
            class="documents-archives__item"
            :to="`/documents/archives/${archive.slug}`"
          >
            <span class="documents-archives__year">
              {{ archive.year ?? '—' }}
            </span>
            <span class="documents-archives__text">
              <strong>{{ archive.title }}</strong>
              <small>
                {{ archive.fileCount }}
                {{ ukrainianPlural(archive.fileCount, fileForms) }}
              </small>
            </span>
          </NuxtLink>
          <p v-if="data && data.archives.length === 0" class="dv-hint">
            Опублікованих архівів поки немає.
          </p>
        </div>
      </aside>

      <div>
        <form class="dv-filter-bar" @submit.prevent="applyFilters">
          <label class="dv-field dv-filter-bar__search">
            <span class="dv-label">Пошук у фонді</span>
            <input
              v-model="filters.search"
              class="dv-input"
              type="search"
              maxlength="200"
              placeholder="Номер, назва або ключове слово"
            />
          </label>
          <div class="dv-field">
            <span class="dv-label">Тип</span>
            <Select v-model="filters.typeId">
              <SelectTrigger class="w-full" aria-label="Тип">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Усі типи</SelectItem>
                <SelectItem
                  v-for="facet in data?.facets.types ?? []"
                  :key="facet.id"
                  :value="facet.id"
                >
                  {{ facet.label }} · {{ facet.count }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="dv-field">
            <span class="dv-label">Статус</span>
            <Select v-model="filters.statusId">
              <SelectTrigger class="w-full" aria-label="Статус">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Усі статуси</SelectItem>
                <SelectItem
                  v-for="facet in data?.facets.businessStatuses ?? []"
                  :key="facet.id"
                  :value="facet.id"
                >
                  {{ facet.label }} · {{ facet.count }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="dv-field">
            <span class="dv-label">Тег</span>
            <Select v-model="filters.tagId">
              <SelectTrigger class="w-full" aria-label="Тег">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Усі теги</SelectItem>
                <SelectItem
                  v-for="facet in data?.facets.tags ?? []"
                  :key="facet.id"
                  :value="facet.id"
                >
                  {{ facet.label }} · {{ facet.count }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="dv-field">
            <span class="dv-label">Сесія</span>
            <Select v-model="filters.sessionId">
              <SelectTrigger class="w-full" aria-label="Сесія">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Усі сесії</SelectItem>
                <SelectItem
                  v-for="facet in data?.facets.sessions ?? []"
                  :key="facet.id"
                  :value="facet.id"
                >
                  {{ facet.label }} · {{ facet.count }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="dv-filter-bar__actions">
            <button class="dv-btn is-primary" type="submit">Знайти</button>
          </div>
        </form>

        <p v-if="pending" class="dv-state" aria-live="polite">
          Переглядаємо фонд…
        </p>
        <section v-else-if="error" class="dv-empty">
          <span class="dv-empty__icon" aria-hidden="true">
            <Icon name="lucide:circle-alert" />
          </span>
          <h2 class="dv-empty__title">Документи тимчасово недоступні</h2>
          <p class="dv-empty__text">Спробуйте оновити сторінку трохи пізніше.</p>
        </section>
        <ol
          v-else-if="data?.documents.items.length"
          class="dv-list"
          aria-label="Документи"
        >
          <li v-for="document in data.documents.items" :key="document.id">
            <NuxtLink class="dv-list__row documents-row" :to="document.publicPath">
              <span class="documents-row__stamp">
                <span
                  class="dv-chip is-tinted"
                  :style="
                    document.type.color
                      ? { '--dv-chip-color': document.type.color }
                      : undefined
                  "
                >
                  {{ document.type.title }}
                </span>
                <time :datetime="document.publicationDate">
                  {{ formatDate(document.publicationDate) }}
                </time>
              </span>
              <span class="documents-row__body">
                <small class="documents-row__reference">
                  {{ document.number ? `№ ${document.number}` : 'Без номера' }}
                  ·
                  {{ document.businessStatus.title }}
                </small>
                <strong class="dv-card__title">{{ document.title }}</strong>
                <span class="dv-card__meta">
                  <span v-if="document.session">
                    Сесія {{ document.session.title }}
                  </span>
                  <span v-if="document.convocation">
                    {{ document.convocation.title }}
                  </span>
                  <span v-for="tag in document.tags.slice(0, 2)" :key="tag.id">
                    #{{ tag.title }}
                  </span>
                </span>
              </span>
              <Icon
                class="documents-row__arrow"
                name="lucide:arrow-up-right"
                aria-hidden="true"
              />
            </NuxtLink>
          </li>
        </ol>
        <section v-else class="dv-empty">
          <span class="dv-empty__icon" aria-hidden="true">
            <Icon name="lucide:search" />
          </span>
          <h2 class="dv-empty__title">За цими умовами документів немає</h2>
          <p class="dv-empty__text">Змініть пошук або один із фільтрів.</p>
          <button class="dv-btn" type="button" @click="resetFilters">
            Скинути фільтри
          </button>
        </section>

        <nav
          v-if="data && data.documents.total > 0"
          class="dv-pagination"
          aria-label="Сторінки документів"
        >
          <button
            class="dv-btn"
            type="button"
            :disabled="page <= 1"
            @click="changePage(page - 1)"
          >
            <Icon name="lucide:arrow-left" aria-hidden="true" />
            Попередня
          </button>
          <span class="dv-pagination__status">{{ page }} / {{ pageCount }}</span>
          <button
            class="dv-btn"
            type="button"
            :disabled="page >= pageCount"
            @click="changePage(page + 1)"
          >
            Наступна
            <Icon name="lucide:arrow-right" aria-hidden="true" />
          </button>
        </nav>
      </div>
    </div>
  </main>
</template>

<style scoped>



/* The archive rail follows a long result list, so it stays in view. */
.documents-archives {
  position: sticky;
  top: var(--dv-space-6);
}

.documents-archives__item {
  display: grid;
  gap: var(--dv-space-3);
  grid-template-columns: auto minmax(0, 1fr);
  padding-top: var(--dv-space-3);
  color: inherit;
  border-top: var(--dv-border-width) solid var(--dv-border-subtle);
  text-decoration: none;
}

.documents-archives__item:hover strong {
  color: var(--dv-accent);
}

.documents-archives__year {
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-variant-numeric: tabular-nums;
}

.documents-archives__text {
  display: grid;
  gap: 2px;
  min-width: 0;
  font-size: var(--dv-text-sm);
}

.documents-archives__text small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

/* Three-column record row: classification, subject, affordance. */
.documents-row {
  align-items: start;
  gap: var(--dv-space-6);
  display: grid;
  grid-template-columns: minmax(0, 10rem) minmax(0, 1fr) auto;
}

.documents-row__stamp {
  display: grid;
  gap: var(--dv-space-2);
  justify-items: start;
  min-width: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.documents-row__body {
  display: grid;
  gap: var(--dv-space-2);
  min-width: 0;
}

.documents-row__reference {
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-semibold);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

.documents-row__arrow {
  color: var(--dv-accent);
  font-size: var(--dv-text-lg);
}

@media (max-width: 620px) {
  .documents-row {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .documents-row__stamp {
    grid-column: 1 / -1;
    grid-auto-flow: column;
    justify-content: start;
    align-items: center;
    gap: var(--dv-space-3);
  }
}
</style>
