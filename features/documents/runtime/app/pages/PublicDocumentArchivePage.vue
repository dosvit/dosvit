<script setup lang="ts">
import { openDownloadInNewTab } from '@dosvit/ui/lib/open-download'
import { ukrainianPlural } from '@dosvit/localization'
import { createError, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'

import { useDocumentsClient } from '../../use-documents-client'

const route = useRoute()
const readyFileForms = {
  one: 'готовий файл',
  few: 'готові файли',
  many: 'готових файлів',
} as const
const archiveSlug =
  typeof route.params.archiveSlug === 'string' ? route.params.archiveSlug : ''
const client = useDocumentsClient()
const searchDraft = ref('')
const search = ref('')
const page = ref(1)
const pageSize = 50
const downloadingFileId = ref<string | null>(null)
const downloadError = ref<string | null>(null)

const {
  data: archive,
  error,
  pending,
  refresh,
} = await useAsyncData(`documents-public-archive:${archiveSlug}`, () =>
  client.archives.get({
    slug: archiveSlug,
    page: page.value,
    pageSize,
    ...(search.value ? { search: search.value } : {}),
  }),
)

if (error.value) {
  throw createError({
    statusCode: 404,
    message: 'Архів не знайдено',
  })
}

const pageCount = computed(() =>
  Math.max(1, Math.ceil((archive.value?.total ?? 0) / pageSize)),
)

function applySearch(): void {
  search.value = searchDraft.value.trim()
  page.value = 1
  void refresh()
}

function changePage(nextPage: number): void {
  page.value = nextPage
  void refresh()
}

function directoryLabel(directoryId: string | null): string {
  if (!directoryId) {
    return 'Корінь архіву'
  }
  const index =
    archive.value?.directories.findIndex(
      (directory) => directory.id === directoryId,
    ) ?? -1
  return index >= 0 ? `Каталог ${index + 1}` : 'Збережений каталог'
}

async function downloadFile(relationId: string): Promise<void> {
  downloadingFileId.value = relationId
  downloadError.value = null
  try {
    await openDownloadInNewTab(async () => {
      const download = await client.files.download({
        source: 'archive',
        relationId,
      })
      return download.url
    })
  } catch {
    downloadError.value =
      'Файл зараз недоступний. Спробуйте завантажити його трохи пізніше.'
  } finally {
    downloadingFileId.value = null
  }
}

useHead(() => ({
  title: `${archive.value?.title ?? 'Архів документів'} · DOSVIT`,
}))
</script>

<template>
  <main v-if="archive" class="dv-page">
    <nav class="dv-breadcrumbs" aria-label="Навігація">
      <NuxtLink to="/documents">
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        До документів
      </NuxtLink>
    </nav>

    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">
          Архівний фонд {{ archive.year ?? '' }}
        </p>
        <h1 class="dv-page-header__title">{{ archive.title }}</h1>
      </div>
      <aside class="dv-page-header__aside dv-figure">
        <strong>{{ archive.total }}</strong>
        <span>{{ ukrainianPlural(archive.total, readyFileForms) }}</span>
      </aside>
    </header>

    <form class="dv-filter-bar" @submit.prevent="applySearch">
      <label class="dv-field dv-filter-bar__search">
        <span class="dv-label">Пошук за назвою файла</span>
        <input
          v-model="searchDraft"
          class="dv-input"
          type="search"
          maxlength="200"
          placeholder="Наприклад, рішення.pdf"
        />
      </label>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Знайти</button>
      </div>
    </form>

    <p v-if="pending" class="dv-state" aria-live="polite">
      Переглядаємо архів…
    </p>
    <ol v-else-if="archive.files.length" class="dv-list">
      <li v-for="file in archive.files" :key="file.id">
        <div class="dv-list__row">
          <span class="archive-file">
            <small class="dv-card__meta">
              {{ directoryLabel(file.directoryId) }}
            </small>
            <strong>{{ file.object?.originalName }}</strong>
            <small class="dv-card__meta">{{ file.object?.mediaType }}</small>
          </span>
          <button
            class="dv-btn is-small"
            type="button"
            :aria-label="`Завантажити ${file.object?.originalName ?? 'файл'}`"
            :disabled="downloadingFileId !== null"
            @click="downloadFile(file.id)"
          >
            <Icon
              :name="
                downloadingFileId === file.id
                  ? 'lucide:loader-circle'
                  : 'lucide:download'
              "
              aria-hidden="true"
            />
            Завантажити
          </button>
        </div>
      </li>
    </ol>
    <section v-else class="dv-empty">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:search-x" />
      </span>
      <h2 class="dv-empty__title">Файлів за цим запитом немає</h2>
      <p class="dv-empty__text">Спробуйте коротшу або іншу назву.</p>
    </section>
    <p v-if="downloadError" class="dv-error archive-error" role="alert">
      {{ downloadError }}
    </p>

    <nav v-if="archive.total > 0" class="dv-pagination" aria-label="Сторінки архіву">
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
  </main>
</template>

<style scoped>



.archive-file {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

.archive-error {
  margin-top: var(--dv-space-4);
}
</style>
