<script setup lang="ts">
import { openDownloadInNewTab } from '@dosvit/ui/lib/open-download'
import { createError, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { ref } from 'vue'

import { useDocumentsClient } from '../../use-documents-client'

const route = useRoute()
const documentId =
  typeof route.params.documentId === 'string' ? route.params.documentId : ''
const client = useDocumentsClient()
const downloadingFileId = ref<string | null>(null)
const downloadError = ref<string | null>(null)

const { data: document, error } = await useAsyncData(
  `documents-public-detail:${documentId}`,
  () => client.get({ id: documentId }),
)

if (error.value) {
  throw createError({
    statusCode: 404,
    message: 'Документ не знайдено',
  })
}

function formatDate(value: string | null): string {
  if (!value) {
    return 'Не вказано'
  }
  return new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(`${value}T12:00:00.000Z`))
}

function formatSize(value: number): string {
  return new Intl.NumberFormat('uk-UA', {
    style: 'unit',
    unit: value >= 1_048_576 ? 'megabyte' : 'kilobyte',
    maximumFractionDigits: 1,
  }).format(value / (value >= 1_048_576 ? 1_048_576 : 1_024))
}

async function downloadFile(relationId: string): Promise<void> {
  downloadingFileId.value = relationId
  downloadError.value = null
  try {
    await openDownloadInNewTab(async () => {
      const download = await client.files.download({
        source: 'document',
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
  title: `${document.value?.title ?? 'Документ'} · DOSVIT`,
}))
</script>

<template>
  <main v-if="document" class="dv-page">
    <nav class="dv-breadcrumbs" aria-label="Навігація">
      <NuxtLink to="/documents">
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        До всіх документів
      </NuxtLink>
    </nav>

    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">
          {{ document.number ? `№ ${document.number}` : 'Документ без номера' }}
        </p>
        <h1 class="dv-page-header__title">{{ document.title }}</h1>
      </div>
      <div class="dv-page-header__aside document-detail__index">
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
      </div>
    </header>

    <section class="dv-grid document-detail__grid">
      <div>
        <h2 class="dv-section-header__title document-detail__legend">
          Реквізити
        </h2>
        <dl class="dv-definition">
          <dt>Статус</dt>
          <dd>{{ document.businessStatus.title }}</dd>
          <template v-if="document.category">
            <dt>Категорія</dt>
            <dd>{{ document.category.title }}</dd>
          </template>
          <dt>Дата ухвалення</dt>
          <dd>{{ formatDate(document.acceptedOn) }}</dd>
          <dt>Чинний до</dt>
          <dd>{{ formatDate(document.expiresOn) }}</dd>
          <template v-if="document.session">
            <dt>Сесія</dt>
            <dd>{{ document.session.title }}</dd>
          </template>
          <template v-if="document.convocation">
            <dt>Скликання</dt>
            <dd>{{ document.convocation.title }}</dd>
          </template>
        </dl>
      </div>

      <div>
        <h2 class="dv-section-header__title document-detail__legend">
          Файли документа
        </h2>
        <ul class="dv-list">
          <li v-for="file in document.files" :key="file.id">
            <div class="dv-list__row">
              <span class="document-detail__file">
                <span class="dv-chip">
                  {{ file.role === 'main' ? 'Основний' : 'Додаток' }}
                </span>
                <strong>{{ file.title ?? file.object?.originalName }}</strong>
                <small v-if="file.object" class="dv-card__meta">
                  {{ file.object.mediaType }} ·
                  {{ formatSize(file.object.sizeBytes) }}
                </small>
              </span>
              <button
                class="dv-btn is-small"
                type="button"
                :aria-label="`Завантажити ${file.title ?? file.object?.originalName ?? 'файл'}`"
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
        </ul>
        <p class="dv-hint document-detail__hint">
          Посилання на файл захищене й створюється безпосередньо перед
          завантаженням.
        </p>
        <p v-if="downloadError" class="dv-error" role="alert">
          {{ downloadError }}
        </p>
      </div>
    </section>

    <section v-if="document.tags.length" class="dv-tag-list document-detail__tags">
      <div class="dv-tag-list">
        <span v-for="tag in document.tags" :key="tag.id" class="dv-tag">
          #{{ tag.title }}
        </span>
        <span
          v-for="keyword in document.keywords"
          :key="keyword.id"
          class="dv-tag"
        >
          {{ keyword.title }}
        </span>
      </div>
    </section>

    <section v-if="document.related.length">
      <h2 class="dv-section-header__title document-detail__legend">
        Пов’язані документи
      </h2>
      <ul class="dv-list">
        <li v-for="related in document.related" :key="related.id">
          <NuxtLink class="dv-list__row" :to="related.publicPath">
            <span class="document-detail__related">
              <small class="dv-card__meta">
                {{ related.number ? `№ ${related.number}` : 'Без номера' }}
              </small>
              <strong>{{ related.title }}</strong>
            </span>
            <Icon name="lucide:arrow-up-right" aria-hidden="true" />
          </NuxtLink>
        </li>
      </ul>
    </section>
  </main>
</template>

<style scoped>
.document-detail__index {
  display: grid;
  gap: var(--dv-space-2);
  justify-items: start;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.document-detail__grid {
  display: grid;
  gap: var(--dv-section-gap) var(--dv-space-12);
  align-items: start;
  grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
  margin-bottom: var(--dv-space-8);
}

.document-detail__legend {
  margin-bottom: var(--dv-space-4);
}

.document-detail__file {
  display: grid;
  gap: var(--dv-space-1);
  justify-items: start;
  min-width: 0;
  /* MIME types have no break opportunity of their own. */
  overflow-wrap: anywhere;
}

.document-detail__hint {
  margin-top: var(--dv-space-3);
}

/* Rules above and below turned the tag row into a fenced-off strip of its own;
   one rule reads as the end of the record instead. */
.document-detail__tags {
  padding-top: var(--dv-space-5);
  margin-bottom: var(--dv-space-8);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.document-detail__related {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

@media (max-width: 720px) {
  .document-detail__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
