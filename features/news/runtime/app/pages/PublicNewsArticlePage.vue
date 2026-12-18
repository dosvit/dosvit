<script setup lang="ts">
import { createError, useAsyncData, useHead, useRoute } from 'nuxt/app'

import { useNewsClient } from '../../use-news-client'

const route = useRoute()
const articleSlug = String(route.params.articleSlug ?? '')
const client = useNewsClient()
const { data: article, error } = await useAsyncData(
  `news-public-article:${articleSlug}`,
  () => client.get({ slug: articleSlug }),
)

if (!article.value) {
  throw createError({
    statusCode: 404,
    message: 'Новину не знайдено',
    cause: error.value,
  })
}
const newsArticle = article.value
const formattedDate = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Europe/Kyiv',
}).format(new Date(newsArticle.publishedAt))

useHead({
  title: `${newsArticle.title} · Новини громади · DOSVIT`,
  meta: [
    {
      name: 'description',
      content: newsArticle.teaser,
    },
  ],
})
</script>

<template>
  <main class="dv-page is-narrow">
    <nav class="dv-breadcrumbs" aria-label="Навігація">
      <NuxtLink to="/news">
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        До всіх новин
      </NuxtLink>
    </nav>

    <article class="dv-stack is-cozy">
      <header class="dv-stack is-tight">
        <div class="dv-meta news-article__meta">
          <span
            class="dv-chip is-tinted"
            :style="
              newsArticle.category.color
                ? { '--dv-chip-color': newsArticle.category.color }
                : undefined
            "
          >
            {{ newsArticle.category.label }}
          </span>
          <time :datetime="newsArticle.publishedAt">{{ formattedDate }}</time>
        </div>
        <h1 class="dv-page-header__title">{{ newsArticle.title }}</h1>
        <p class="dv-page-header__lead">{{ newsArticle.teaser }}</p>
        <div v-if="newsArticle.tags.length" class="dv-tag-list">
          <span v-for="tag in newsArticle.tags" :key="tag.id" class="dv-tag">
            #{{ tag.label }}
          </span>
        </div>
      </header>

      <img
        v-if="newsArticle.cover?.imageUrl"
        class="news-article__cover"
        :src="newsArticle.cover.imageUrl"
        :alt="newsArticle.title"
        width="1600"
        height="900"
        decoding="async"
      />

      <!-- HTML is produced only by the shared server allow-list renderer. -->
      <div class="dv-prose news-article__body" v-html="newsArticle.bodyHtml" />

      <section v-if="newsArticle.gallery.length" class="news-article__section">
        <h2 class="dv-section-header__title">Фотогалерея</h2>
        <div class="dv-gallery news-article__gallery">
          <figure v-for="item in newsArticle.gallery" :key="item.id">
            <img
              v-if="item.object.imageUrl"
              :src="item.object.imageUrl"
              :alt="item.caption ?? newsArticle.title"
              loading="lazy"
              decoding="async"
            />
            <figcaption v-if="item.caption">{{ item.caption }}</figcaption>
          </figure>
        </div>
      </section>

      <section v-if="newsArticle.documents.length" class="news-article__section">
        <h2 class="dv-section-header__title">Документи</h2>
        <ul class="dv-list">
          <li v-for="document in newsArticle.documents" :key="document.id">
            <NuxtLink class="dv-list__row" :to="document.publicPath">
              <span class="news-article__document">
                <small class="dv-card__meta">{{ document.type.title }}</small>
                <strong>{{ document.title }}</strong>
                <small class="dv-card__meta">
                  {{ document.number ?? 'Без номера' }} ·
                  {{ document.publicationDate }}
                </small>
              </span>
              <Icon name="lucide:arrow-right" aria-hidden="true" />
            </NuxtLink>
          </li>
        </ul>
      </section>

      <footer class="news-article__updated">
        <span>Оновлено</span>
        <time :datetime="newsArticle.updatedAt">
          {{
            new Intl.DateTimeFormat('uk-UA', {
              dateStyle: 'long',
              timeZone: 'Europe/Kyiv',
            }).format(new Date(newsArticle.updatedAt))
          }}
        </time>
      </footer>
    </article>
  </main>
</template>

<style scoped>
.news-article__meta {
  display: flex;
  gap: var(--dv-space-3) var(--dv-space-5);
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.news-article__cover {
  display: block;
  width: 100%;
  max-height: 32rem;
  object-fit: cover;
  background: var(--dv-surface-muted);
  border-radius: var(--dv-radius-md);
}

/* Editor-authored bodies carry their own managed-image wrapper. */
.news-article__body :deep(.dosvit-managed-image) {
  margin-block: var(--dv-space-8);
}

.news-article__body :deep(.dosvit-managed-image img) {
  display: block;
  width: 100%;
  height: auto;
  background: var(--dv-surface-muted);
  border-radius: var(--dv-radius-sm);
}

.news-article__section {
  padding-top: var(--dv-space-6);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.news-article__section > h2 {
  margin-bottom: var(--dv-space-5);
}

.news-article__gallery {
  display: grid;
  gap: var(--dv-space-4);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
}

.news-article__gallery figure {
  margin: 0;
}

.news-article__gallery img {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  background: var(--dv-surface-muted);
  border-radius: var(--dv-radius-sm);
}

.news-article__gallery figcaption {
  margin-top: var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.news-article__document {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

.news-article__updated {
  display: flex;
  gap: var(--dv-space-2);
  padding-top: var(--dv-space-5);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

@media (max-width: 480px) {
  .news-article__meta {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
