<script setup lang="ts">
import { openDownloadInNewTab } from '@dosvit/ui/lib/open-download'
import {
  createError,
  navigateTo,
  useAsyncData,
  useHead,
  useRequestURL,
  useRoute,
} from 'nuxt/app'
import { onMounted, ref } from 'vue'

import { useStaticPagesClient } from '../../use-static-pages-client'

const route = useRoute()
const pageSlug = String(route.params.pageSlug ?? '')
const client = useStaticPagesClient()
const { data: page, error } = await useAsyncData(
  `static-page:${pageSlug}`,
  () => client.get({ slug: pageSlug }),
)

let resolvedPage = page.value
if (!resolvedPage) {
  const redirect = await client
    .resolveRedirect({ slug: pageSlug })
    .catch(() => null)
  if (!redirect) {
    throw createError({
      statusCode: 404,
      message: 'Сторінку не знайдено',
      cause: error.value,
    })
  }

  await navigateTo(`/useful-info/${redirect.slug}`, {
    redirectCode: 301,
    replace: true,
  })
  resolvedPage = await client
    .get({ slug: redirect.slug })
    .catch(() => undefined)
  if (!resolvedPage) {
    throw createError({
      statusCode: 404,
      message: 'Сторінку не знайдено',
    })
  }
}
const staticPage = resolvedPage
const galleryUrls = ref<Record<string, string>>({})
const mediaError = ref<string | null>(null)
const downloadingDocumentId = ref<string | null>(null)

async function loadGallery(): Promise<void> {
  if (staticPage.gallery.length === 0) {
    return
  }
  try {
    const downloads = await Promise.all(
      staticPage.gallery.map(async (item) => ({
        id: item.id,
        image: await client.media.image({
          relationId: item.id,
          variant: 'detail',
        }),
      })),
    )
    galleryUrls.value = Object.fromEntries(
      downloads.map(({ id, image }) => [id, image.url]),
    )
  } catch {
    mediaError.value =
      'Зображення зараз недоступні. Спробуйте оновити сторінку пізніше.'
  }
}

async function downloadDocument(relationId: string): Promise<void> {
  downloadingDocumentId.value = relationId
  mediaError.value = null
  try {
    await openDownloadInNewTab(async () => {
      const download = await client.media.download({
        kind: 'document',
        relationId,
      })
      return download.url
    })
  } catch {
    mediaError.value =
      'Файл зараз недоступний. Спробуйте завантажити його трохи пізніше.'
  } finally {
    downloadingDocumentId.value = null
  }
}

const articleDate = staticPage.publishedAt ?? staticPage.updatedAt
const canonicalUrl = new URL(
  `/useful-info/${staticPage.slug}`,
  useRequestURL().origin,
).toString()
const formattedDate = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'long',
  timeZone: 'Europe/Kyiv',
}).format(new Date(articleDate))

useHead({
  title: `${staticPage.title} · Корисна інформація · DOSVIT`,
  link: [{ rel: 'canonical', href: canonicalUrl }],
  meta: [
    {
      name: 'description',
      content: staticPage.title,
    },
  ],
})

onMounted(() => void loadGallery())
</script>

<template>
  <main class="dv-page is-narrow">
    <nav class="dv-breadcrumbs" aria-label="Навігація">
      <NuxtLink to="/useful-info">
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        Повернутися до списку
      </NuxtLink>
    </nav>

    <article class="dv-stack is-cozy">
      <header class="dv-stack is-tight">
        <p class="dv-eyebrow">
          <template v-if="staticPage.group">
            {{ staticPage.group.title }}
          </template>
          <template v-else>Корисна інформація</template>
        </p>
        <h1 class="dv-page-header__title">{{ staticPage.title }}</h1>
        <time class="useful-article__date" :datetime="articleDate">
          {{ formattedDate }}
        </time>
      </header>

      <!-- HTML is produced only by the server allow-list renderer. -->
      <div class="dv-prose" v-html="staticPage.bodyHtml" />

      <section v-if="staticPage.gallery.length > 0" class="useful-article__section">
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Галерея</p>
            <h2 class="dv-section-header__title">
              Зображення ({{ staticPage.gallery.length }})
            </h2>
          </div>
        </header>
        <div class="dv-gallery useful-article__gallery">
          <figure v-for="item in staticPage.gallery" :key="item.id">
            <img
              v-if="galleryUrls[item.id]"
              :src="galleryUrls[item.id]"
              :alt="item.altText ?? ''"
              loading="lazy"
            />
            <div v-else class="useful-article__placeholder" aria-hidden="true">
              <Icon name="lucide:image-off" />
            </div>
            <figcaption v-if="item.altText">{{ item.altText }}</figcaption>
          </figure>
        </div>
      </section>

      <section
        v-if="staticPage.documents.length > 0"
        class="useful-article__section"
      >
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Матеріали</p>
            <h2 class="dv-section-header__title">Файли сторінки</h2>
          </div>
        </header>
        <ul class="dv-list">
          <li v-for="item in staticPage.documents" :key="item.id">
            <div class="dv-list__row">
              <span class="useful-article__file">
                <strong>{{ item.title ?? item.object.originalName }}</strong>
                <small class="dv-card__meta">
                  {{ item.object.mediaType }} ·
                  {{ Math.max(1, Math.round(item.object.sizeBytes / 1024)) }} КБ
                </small>
              </span>
              <button
                class="dv-btn is-small"
                type="button"
                :disabled="downloadingDocumentId !== null"
                :aria-label="`Завантажити ${item.title ?? item.object.originalName}`"
                @click="downloadDocument(item.id)"
              >
                <Icon
                  :name="
                    downloadingDocumentId === item.id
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
      </section>

      <p v-if="mediaError" class="dv-error" role="alert">{{ mediaError }}</p>
    </article>
  </main>
</template>

<style scoped>
.useful-article__date {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.useful-article__section {
  padding-top: var(--dv-space-6);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.useful-article__gallery {
  display: grid;
  gap: var(--dv-space-4);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
}

.useful-article__gallery figure {
  margin: 0;
}

.useful-article__gallery img,
.useful-article__placeholder {
  display: grid;
  width: 100%;
  aspect-ratio: 4 / 3;
  place-items: center;
  object-fit: cover;
  color: var(--dv-text-muted);
  background: var(--dv-surface-muted);
  border-radius: var(--dv-radius-sm);
}

.useful-article__gallery figcaption {
  margin-top: var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.useful-article__file {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}
</style>
