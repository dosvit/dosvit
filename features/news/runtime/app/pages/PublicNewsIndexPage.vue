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

import { useNewsClient } from '../../use-news-client'

const client = useNewsClient()
const collectionMaterialForms = {
  one: 'матеріал у добірці',
  few: 'матеріали у добірці',
  many: 'матеріалів у добірці',
} as const
const filters = reactive({
  search: '',
  categoryId: 'all',
  tagId: 'all',
})
const applied = ref({ ...filters })
const page = ref(1)
const pageSize = 12

const { data, error, pending, refresh } = await useAsyncData(
  'news-public-index',
  async () => {
    const [articles, references] = await Promise.all([
      client.list({
        page: page.value,
        pageSize,
        ...(applied.value.search ? { search: applied.value.search } : {}),
        categoryIds:
          applied.value.categoryId === 'all' ? [] : [applied.value.categoryId],
        tagIds: applied.value.tagId === 'all' ? [] : [applied.value.tagId],
      }),
      client.references({}),
    ])
    return { articles, references }
  },
)

const pageCount = computed(() =>
  Math.max(1, Math.ceil((data.value?.articles.total ?? 0) / pageSize)),
)
const activeCategories = computed(
  () =>
    data.value?.references.categories.filter((category) => category.isActive) ??
    [],
)

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value))
}

function applyFilters(): void {
  applied.value = {
    search: filters.search.trim(),
    categoryId: filters.categoryId,
    tagId: filters.tagId,
  }
  page.value = 1
  void refresh()
}

function resetFilters(): void {
  Object.assign(filters, {
    search: '',
    categoryId: 'all',
    tagId: 'all',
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
  title: 'Новини громади · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Офіційні новини, оголошення та події громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Офіційно та по суті</p>
        <h1 class="dv-page-header__title">Новини громади</h1>
      </div>
      <aside class="dv-page-header__aside dv-figure">
        <strong>{{ data?.articles.total ?? '—' }}</strong>
        <span>
          {{
            ukrainianPlural(data?.articles.total ?? 0, collectionMaterialForms)
          }}
        </span>
      </aside>
    </header>

    <form class="dv-filter-bar" @submit.prevent="applyFilters">
      <label class="dv-field dv-filter-bar__search">
        <span class="dv-label">Пошук</span>
        <input
          v-model="filters.search"
          class="dv-input"
          type="search"
          maxlength="200"
          placeholder="Заголовок, текст або тег"
        />
      </label>
      <div class="dv-field">
        <span class="dv-label">Категорія</span>
        <Select v-model="filters.categoryId">
          <SelectTrigger class="w-full" aria-label="Категорія">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Усі категорії</SelectItem>
            <SelectItem
              v-for="category in activeCategories"
              :key="category.id"
              :value="category.id"
            >
              {{ category.label }}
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
              v-for="tag in data?.references.tags ?? []"
              :key="tag.id"
              :value="tag.id"
            >
              {{ tag.label }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Знайти</button>
      </div>
    </form>

    <p v-if="pending" class="dv-state" aria-live="polite">Оновлюємо стрічку…</p>
    <section v-else-if="error" class="dv-empty">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:triangle-alert" />
      </span>
      <h2 class="dv-empty__title">Новини тимчасово недоступні</h2>
      <p class="dv-empty__text">Спробуйте оновити сторінку трохи пізніше.</p>
    </section>
    <template v-else-if="data">
      <NuxtLink
        v-if="data.articles.pinned"
        class="dv-feature news-lead"
        :to="`/news/${data.articles.pinned.slug}`"
      >
        <img
          v-if="data.articles.pinned.cover?.imageUrl"
          class="dv-feature__media"
          :src="data.articles.pinned.cover.imageUrl"
          :alt="data.articles.pinned.title"
          width="1600"
          height="900"
          decoding="async"
        />
        <div class="dv-feature__body">
          <p class="dv-eyebrow news-lead__pin">Закріплена новина</p>
          <div class="dv-feature__meta">
            <span
              class="dv-chip is-tinted"
              :style="
                data.articles.pinned.category.color
                  ? { '--dv-chip-color': data.articles.pinned.category.color }
                  : undefined
              "
            >
              {{ data.articles.pinned.category.label }}
            </span>
            <time :datetime="data.articles.pinned.publishedAt">
              {{ formatDate(data.articles.pinned.publishedAt) }}
            </time>
          </div>
          <h2 class="dv-feature__title">{{ data.articles.pinned.title }}</h2>
          <p class="dv-feature__text">{{ data.articles.pinned.teaser }}</p>
          <span class="dv-action">
            Читати матеріал
            <Icon name="lucide:arrow-up-right" aria-hidden="true" />
          </span>
        </div>
      </NuxtLink>

      <section
        v-if="data.articles.items.length"
        class="dv-grid is-wide news-grid"
        aria-label="Стрічка новин"
      >
        <NuxtLink
          v-for="article in data.articles.items"
          :key="article.id"
          class="dv-card dv-card-link"
          :class="{ 'is-highlighted': article.isHighlighted }"
          :to="`/news/${article.slug}`"
        >
          <img
            v-if="article.cover?.imageUrl"
            class="dv-card__media"
            :src="article.cover.imageUrl"
            :alt="article.title"
            loading="lazy"
            decoding="async"
          />
          <div class="dv-card__body">
            <div class="dv-card__meta">
              <span
                class="dv-chip is-tinted"
                :style="
                  article.category.color
                    ? { '--dv-chip-color': article.category.color }
                    : undefined
                "
              >
                {{ article.category.label }}
              </span>
              <time :datetime="article.publishedAt">
                {{ formatDate(article.publishedAt) }}
              </time>
            </div>
            <strong class="dv-card__title">{{ article.title }}</strong>
            <p class="dv-card__text">{{ article.teaser }}</p>
            <div v-if="article.tags.length" class="dv-tag-list">
              <span
                v-for="tag in article.tags.slice(0, 3)"
                :key="tag.id"
                class="dv-tag"
              >
                #{{ tag.label }}
              </span>
            </div>
          </div>
          <div class="dv-card__footer">
            <span class="dv-action">
              {{ article.isHighlighted ? 'Важливе' : 'Докладніше' }}
              <Icon name="lucide:arrow-right" aria-hidden="true" />
            </span>
          </div>
        </NuxtLink>
      </section>
      <section v-else class="dv-empty">
        <span class="dv-empty__icon" aria-hidden="true">
          <Icon name="lucide:search-x" />
        </span>
        <h2 class="dv-empty__title">Матеріалів за цими умовами немає</h2>
        <p class="dv-empty__text">Змініть категорію, тег або пошуковий запит.</p>
        <button class="dv-btn" type="button" @click="resetFilters">
          Скинути фільтри
        </button>
      </section>

      <nav
        v-if="data.articles.total > 0"
        class="dv-pagination"
        aria-label="Сторінки новин"
      >
        <button
          class="dv-btn"
          type="button"
          :disabled="page <= 1"
          @click="changePage(page - 1)"
        >
          <Icon name="lucide:arrow-left" aria-hidden="true" />
          Новіші
        </button>
        <span class="dv-pagination__status">{{ page }} / {{ pageCount }}</span>
        <button
          class="dv-btn"
          type="button"
          :disabled="page >= pageCount"
          @click="changePage(page + 1)"
        >
          Старіші
          <Icon name="lucide:arrow-right" aria-hidden="true" />
        </button>
      </nav>
    </template>
  </main>
</template>

<style scoped>
/* Collection size, aligned to the page title as a single figure. */



.news-lead {
  margin-bottom: var(--dv-space-8);
}

/* The pinned label sits on the inverse panel, so it cannot use the accent
   ink the eyebrow normally carries. */
.news-lead__pin {
  color: var(--dv-text-inverse-muted);
}

.news-grid .is-highlighted {
  border-left: 3px solid var(--dv-warning-decorative);
  background: var(--dv-warning-soft);
}


</style>
