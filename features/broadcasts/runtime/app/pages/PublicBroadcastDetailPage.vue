<script setup lang="ts">
import { broadcastIdentifierSchema } from '@dosvit/contracts/broadcasts'
import { createError, useAsyncData, useHead, useRoute } from 'nuxt/app'

import { useBroadcastsClient } from '../../use-broadcasts-client'

const route = useRoute()
const broadcastId = String(route.params.broadcastId ?? '')
if (!broadcastIdentifierSchema.safeParse(broadcastId).success) {
  throw createError({
    statusCode: 404,
    message: 'Трансляцію не знайдено',
  })
}
const client = useBroadcastsClient()
const { data: video, error } = await useAsyncData(
  `broadcasts-public-detail:${broadcastId}`,
  () => client.get({ id: broadcastId }),
)

if (!video.value) {
  const failure = error.value as {
    readonly status?: number
    readonly statusCode?: number
    readonly cause?: { readonly status?: number }
  } | null
  const status =
    failure?.statusCode ?? failure?.status ?? failure?.cause?.status
  const isNotFound = status === 404
  throw createError({
    statusCode: isNotFound ? 404 : 503,
    message: isNotFound
      ? 'Трансляцію не знайдено'
      : 'Трансляції тимчасово недоступні',
    cause: error.value,
  })
}

const broadcast = video.value
const formattedDate = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Europe/Kyiv',
}).format(new Date(broadcast.eventAt))

useHead({
  title: `${broadcast.title} · Трансляції · DOSVIT`,
  meta: [
    {
      name: 'description',
      content:
        broadcast.description ?? 'Публічний запис або трансляція громади.',
    },
    ...(broadcast.cover?.imageUrl
      ? [
          {
            property: 'og:image',
            content: broadcast.cover.imageUrl,
          },
          {
            property: 'og:image:alt',
            content: `Обкладинка трансляції «${broadcast.title}»`,
          },
          {
            name: 'twitter:card',
            content: 'summary_large_image',
          },
          {
            name: 'twitter:image',
            content: broadcast.cover.imageUrl,
          },
        ]
      : []),
  ],
})
</script>

<template>
  <main class="broadcast-detail">
    <NuxtLink class="broadcast-detail__back" to="/broadcasts">
      <span aria-hidden="true"><Icon name="lucide:arrow-left" /></span>
      До всіх трансляцій
    </NuxtLink>

    <article>
      <header>
        <p>
          {{
            broadcast.kind === 'board_meeting'
              ? 'Засідання ради'
              : 'Оглядова трансляція'
          }}
        </p>
        <h1>{{ broadcast.title }}</h1>
        <span v-if="broadcast.description">
          {{ broadcast.description }}
        </span>
      </header>

      <figure v-if="broadcast.cover?.imageUrl" class="broadcast-detail__cover">
        <img
          :src="broadcast.cover.imageUrl"
          :alt="`Обкладинка трансляції «${broadcast.title}»`"
          fetchpriority="high"
          decoding="async"
        />
      </figure>

      <div class="broadcast-detail__player">
        <iframe
          :src="broadcast.youtubeEmbedUrl"
          :title="`Відео: ${broadcast.title}`"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          referrerpolicy="strict-origin-when-cross-origin"
          allowfullscreen
        />
      </div>

      <dl>
        <div>
          <dt>Дата події</dt>
          <dd>
            <time :datetime="broadcast.eventAt">{{ formattedDate }}</time>
          </dd>
        </div>
        <div v-if="broadcast.durationLabel">
          <dt>Тривалість</dt>
          <dd>{{ broadcast.durationLabel }}</dd>
        </div>
        <div v-if="broadcast.session">
          <dt>Сесія</dt>
          <dd>{{ broadcast.session.title }}</dd>
        </div>
        <div v-if="broadcast.convocation">
          <dt>Скликання</dt>
          <dd>{{ broadcast.convocation.title }}</dd>
        </div>
      </dl>

      <footer>
        <a
          :href="broadcast.youtubeWatchUrl"
          target="_blank"
          rel="noopener noreferrer"
        >
          Відкрити відео на YouTube
          <span aria-hidden="true"><Icon name="lucide:arrow-up-right" /></span>
        </a>
      </footer>
    </article>
  </main>
</template>

<style scoped>
.broadcast-detail {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: clamp(44px, 7vw, 76px) 0 96px;
  color: var(--dv-text);
}

.broadcast-detail__back {
  display: inline-flex;
  gap: var(--dv-space-2);
  align-items: center;
  margin-bottom: var(--dv-space-10);
  color: var(--dv-link);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.broadcast-detail__back:hover {
  text-decoration: underline;
}

article > header {
  max-width: 880px;
  margin-bottom: var(--dv-space-8);
}

header p {
  margin: 0 0 var(--dv-space-4);
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

header h1 {
  margin: 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

header > span {
  display: block;
  max-width: 720px;
  margin-top: var(--dv-space-5);
  color: var(--dv-text-subtle);
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-normal);
}

.broadcast-detail__player {
  position: relative;
  overflow: hidden;
  width: 100%;
  padding-top: 56.25%;
  background: var(--dv-surface-inverse);
  border-radius: var(--dv-radius-md);
}

.broadcast-detail__cover {
  overflow: hidden;
  aspect-ratio: 16 / 9;
  margin: 0 0 var(--dv-space-5);
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}

.broadcast-detail__cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.broadcast-detail__player iframe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}

dl {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin: 0;
  border-right: var(--dv-border-width) solid var(--dv-border);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  border-left: var(--dv-border-width) solid var(--dv-border);
}

dl > div {
  min-height: 96px;
  padding: var(--dv-space-5);
  border-right: var(--dv-border-width) solid var(--dv-border);
}

dl > div:last-child {
  border-right: 0;
}

dt {
  margin-bottom: var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  text-transform: uppercase;
}

dd {
  margin: 0;
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
}

footer {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--dv-space-6);
}

footer a {
  color: var(--dv-link);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

footer a:hover {
  text-decoration: underline;
}

footer span {
  margin-left: var(--dv-space-2);
}

@media (max-width: 720px) {
  .broadcast-detail {
    width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  }

  dl {
    grid-template-columns: 1fr 1fr;
  }

  dl > div:nth-child(2n) {
    border-right: 0;
  }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
