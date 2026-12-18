<script setup lang="ts">
import { useAsyncData } from 'nuxt/app'
import { computed } from 'vue'

import { selectLandingNewsArticles } from '../../landing-latest'
import { useNewsClient } from '../../use-news-client'

defineProps<{ sectionKey?: string }>()

const client = useNewsClient()
const { data, error, pending } = await useAsyncData('landing-news-latest', () =>
  client.list({
    page: 1,
    pageSize: 4,
    categoryIds: [],
    tagIds: [],
  }),
)
const latestArticles = computed(() => selectLandingNewsArticles(data.value, 4))

const formatDate = (value: string): string =>
  new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value))
</script>

<template>
  <div class="dv-section">
    <header class="dv-section-header">
      <div>
        <p class="dv-eyebrow">Останні матеріали</p>
        <h2 class="dv-section-header__title">Новини громади</h2>
      </div>
      <NuxtLink class="dv-section-header__action" to="/news">
        Усі новини
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </NuxtLink>
    </header>
    <p v-if="pending" class="dv-state">Завантажуємо новини…</p>
    <p v-else-if="error" class="dv-state is-error" role="alert">
      Новини тимчасово недоступні.
    </p>
    <p v-else-if="latestArticles.length === 0" class="dv-state">
      Опублікованих новин поки немає.
    </p>
    <div v-else class="dv-grid">
      <NuxtLink
        v-for="article in latestArticles"
        :key="article.id"
        class="dv-card dv-card-link"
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
          <small class="dv-card__meta">
            {{ formatDate(article.publishedAt) }}
          </small>
          <strong class="dv-card__title">{{ article.title }}</strong>
          <span class="dv-card__text">{{ article.teaser }}</span>
        </div>
      </NuxtLink>
    </div>
  </div>
</template>

<style scoped>
/* Teasers vary in length; pin the summary to the card foot so a row of
   cards keeps a common baseline. */
.dv-card__text {
  align-self: end;
}
</style>
