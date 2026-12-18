<script setup lang="ts">
import { useAsyncData } from 'nuxt/app'

import { useDocumentsClient } from '../../use-documents-client'

defineProps<{ sectionKey?: string }>()

const client = useDocumentsClient()
const { data, error, pending } = await useAsyncData(
  'landing-documents-latest',
  () =>
    client.list({
      page: 1,
      pageSize: 4,
      typeIds: [],
      businessStatusIds: [],
      categoryIds: [],
      tagIds: [],
      sessionIds: [],
      convocationIds: [],
      order: 'publication-desc',
    }),
)

const formatDate = (value: string): string =>
  new Intl.DateTimeFormat('uk-UA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00.000Z`))
</script>

<template>
  <div class="dv-section">
    <header class="dv-section-header">
      <div>
        <p class="dv-eyebrow">Офіційний фонд</p>
        <h2 class="dv-section-header__title">Нові документи</h2>
      </div>
      <NuxtLink class="dv-section-header__action" to="/documents">
        Усі документи
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </NuxtLink>
    </header>
    <p v-if="pending" class="dv-state">
      Завантажуємо документи…
    </p>
    <p v-else-if="error" class="dv-state is-error" role="alert">
      Документи тимчасово недоступні.
    </p>
    <p v-else-if="data?.items.length === 0" class="dv-state">
      Опублікованих документів поки немає.
    </p>
    <div v-else class="dv-list">
      <NuxtLink
        v-for="document in data?.items ?? []"
        :key="document.id"
        class="dv-list__row landing-document"
        :to="document.publicPath"
      >
        <span class="landing-document__text">
          <small class="dv-card__meta">
            {{ formatDate(document.publicationDate) }}
            <span class="dv-chip">{{ document.type.title }}</span>
          </small>
          <strong class="dv-card__title">{{ document.title }}</strong>
        </span>
        <b class="landing-document__number">
          {{ document.number ?? 'Без номера' }}
        </b>
      </NuxtLink>
    </div>
  </div>
</template>

<style scoped>
.landing-document__text {
  display: grid;
  gap: var(--dv-space-2);
  min-width: 0;
}

.landing-document:hover .dv-card__title {
  color: var(--dv-accent);
}

/* Register numbers are compared column-wise, so keep them aligned and on a
   tabular figure set. */
.landing-document__number {
  flex: 0 0 auto;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-medium);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 600px) {
  .landing-document {
    align-items: flex-start;
    flex-direction: column;
    gap: var(--dv-space-2);
  }

  .landing-document__number {
    text-align: left;
  }
}
</style>
