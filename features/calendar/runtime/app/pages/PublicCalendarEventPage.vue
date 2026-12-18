<script setup lang="ts">
import { createError, useAsyncData, useHead, useRoute } from 'nuxt/app'

import { useCalendarClient } from '../../use-calendar-client'

const municipalityTimezone = 'Europe/Kyiv'
const route = useRoute()
const eventSlug = String(route.params.eventSlug ?? '')
const client = useCalendarClient()
const { data, error } = await useAsyncData(
  `calendar-public-event:${eventSlug}`,
  () => client.get({ slug: eventSlug }),
)

if (!data.value) {
  throw createError({
    statusCode: 404,
    message: 'Подію не знайдено',
    cause: error.value,
  })
}

const event = data.value
const dateFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'long',
  timeZone: municipalityTimezone,
})
const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: municipalityTimezone,
})
const dayKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: municipalityTimezone,
})
const isSingleDay =
  dayKeyFormatter.format(new Date(event.startAt)) ===
  dayKeyFormatter.format(new Date(event.endAt))
const scheduleLabel = isSingleDay
  ? `${dateTimeFormatter.format(new Date(event.startAt))} — ${new Intl.DateTimeFormat(
      'uk-UA',
      {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: municipalityTimezone,
      },
    ).format(new Date(event.endAt))}`
  : `${dateTimeFormatter.format(new Date(event.startAt))} — ${dateTimeFormatter.format(
      new Date(event.endAt),
    )}`

const organizer =
  event.organizer?.kind === 'community-structure-unit'
    ? {
        label: event.organizer.unit.label,
        path: event.organizer.publicPath,
      }
    : event.organizer?.kind === 'enterprise'
      ? {
          label: event.organizer.enterprise.title,
          path: event.organizer.enterprise.publicPath,
        }
      : null

const mapUrl =
  event.address?.latitude !== null &&
  event.address?.latitude !== undefined &&
  event.address.longitude !== null
    ? `https://www.openstreetmap.org/?mlat=${event.address.latitude}&mlon=${event.address.longitude}#map=16/${event.address.latitude}/${event.address.longitude}`
    : null

useHead({
  title: `${event.title} · Календар громади · DOSVIT`,
  meta: [
    {
      name: 'description',
      content: `${event.type.label}. ${dateFormatter.format(new Date(event.startAt))}`,
    },
  ],
})
</script>

<template>
  <main class="dv-page">
    <nav class="dv-breadcrumbs" aria-label="Навігація">
      <NuxtLink to="/calendar">
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        До календаря
      </NuxtLink>
    </nav>

    <article>
      <header class="dv-page-header">
        <div class="dv-page-header__text">
          <div class="dv-meta calendar-event__meta">
            <span
              class="dv-chip is-tinted"
              :style="
                event.type.color
                  ? { '--dv-chip-color': event.type.color }
                  : undefined
              "
            >
              {{ event.type.label }}
            </span>
            <time :datetime="event.startAt">{{ scheduleLabel }}</time>
          </div>
          <h1 class="dv-page-header__title">{{ event.title }}</h1>
          <div v-if="event.tags.length" class="dv-tag-list">
            <span v-for="tag in event.tags" :key="tag.id" class="dv-tag">
              #{{ tag.label }}
            </span>
          </div>
        </div>
      </header>

      <img
        v-if="event.cover?.downloadUrl"
        class="calendar-event__cover"
        :src="event.cover.downloadUrl"
        :alt="event.cover.originalName"
      />

      <div class="dv-layout calendar-event__layout">
        <aside class="dv-rail calendar-event__facts">
          <div class="dv-rail__group">
            <span class="dv-rail__legend">Коли</span>
            <strong>{{ scheduleLabel }}</strong>
          </div>
          <div v-if="organizer" class="dv-rail__group">
            <span class="dv-rail__legend">Організатор</span>
            <NuxtLink :to="organizer.path">{{ organizer.label }}</NuxtLink>
          </div>
          <div v-if="event.territorialUnit" class="dv-rail__group">
            <span class="dv-rail__legend">Населений пункт</span>
            <strong>{{ event.territorialUnit.label }}</strong>
          </div>
          <div v-if="event.address" class="dv-rail__group">
            <span class="dv-rail__legend">Місце</span>
            <strong>{{ event.address.displayLabel }}</strong>
            <a
              v-if="mapUrl"
              class="dv-action"
              :href="mapUrl"
              target="_blank"
              rel="noreferrer"
            >
              Відкрити на мапі
              <Icon name="lucide:arrow-up-right" aria-hidden="true" />
            </a>
          </div>
          <a
            v-if="event.registrationUrl"
            class="dv-btn is-primary is-block"
            :href="event.registrationUrl"
            target="_blank"
            rel="noreferrer"
          >
            Зареєструватися
            <Icon name="lucide:arrow-up-right" aria-hidden="true" />
          </a>
        </aside>

        <!-- HTML is produced only by the shared server allow-list renderer. -->
        <div class="dv-prose" v-html="event.bodyHtml" />
      </div>

      <section v-if="event.gallery.length" class="calendar-event__section">
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Фото</p>
            <h2 class="dv-section-header__title">Галерея події</h2>
          </div>
        </header>
        <div class="dv-gallery calendar-event__gallery">
          <figure v-for="item in event.gallery" :key="item.id">
            <img
              v-if="item.object.downloadUrl"
              :src="item.object.downloadUrl"
              :alt="item.caption ?? item.object.originalName"
              loading="lazy"
            />
            <figcaption v-if="item.caption">{{ item.caption }}</figcaption>
          </figure>
        </div>
      </section>

      <section v-if="event.attachments.length" class="calendar-event__section">
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Матеріали</p>
            <h2 class="dv-section-header__title">Файли до події</h2>
          </div>
        </header>
        <ul class="dv-list">
          <li v-for="attachment in event.attachments" :key="attachment.id">
            <a
              class="dv-list__row"
              :href="attachment.object.downloadUrl ?? undefined"
              :aria-disabled="!attachment.object.downloadUrl"
            >
              <span class="calendar-event__stack">
                <strong>
                  {{ attachment.title ?? attachment.object.originalName }}
                </strong>
                <small class="dv-card__meta">
                  {{ attachment.object.mediaType }} ·
                  {{ Math.ceil(attachment.object.sizeBytes / 1024) }} КБ
                </small>
              </span>
              <Icon name="lucide:download" aria-hidden="true" />
            </a>
          </li>
        </ul>
      </section>

      <section
        v-if="event.relatedNews.length || event.relatedDocuments.length"
        class="calendar-event__section"
      >
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Додатково</p>
            <h2 class="dv-section-header__title">Пов’язані матеріали</h2>
          </div>
        </header>
        <div class="dv-grid">
          <NuxtLink
            v-for="article in event.relatedNews"
            :key="article.id"
            class="dv-card dv-card-link"
            :to="`/news/${article.slug}`"
          >
            <span class="dv-card__body is-compact">
              <small class="dv-card__meta">
                Новина · {{ article.category.label }}
              </small>
              <strong class="dv-card__title">{{ article.title }}</strong>
            </span>
          </NuxtLink>
          <NuxtLink
            v-for="document in event.relatedDocuments"
            :key="document.id"
            class="dv-card dv-card-link"
            :to="document.publicPath"
          >
            <span class="dv-card__body is-compact">
              <small class="dv-card__meta">
                {{ document.type.title }} · {{ document.publicationDate }}
              </small>
              <strong class="dv-card__title">{{ document.title }}</strong>
            </span>
          </NuxtLink>
        </div>
      </section>

      <footer class="calendar-event__updated">
        <span>Оновлено</span>
        <time :datetime="event.updatedAt">
          {{ dateFormatter.format(new Date(event.updatedAt)) }}
        </time>
      </footer>
    </article>
  </main>
</template>

<style scoped>
.calendar-event__meta {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
  flex-wrap: wrap;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.calendar-event__cover {
  display: block;
  width: 100%;
  max-height: 28rem;
  margin-bottom: var(--dv-section-gap);
  object-fit: cover;
  background: var(--dv-surface-muted);
  border-radius: var(--dv-radius-md);
}

/* Facts rail beside the body copy: the schedule and location are the two
   things a reader came for, so they must not sit below a long article. */
.calendar-event__layout {
  display: grid;
  gap: var(--dv-space-8);
  align-items: start;
  grid-template-columns: minmax(240px, 300px) minmax(0, 1fr);
}

.calendar-event__facts strong,
.calendar-event__facts a {
  font-size: var(--dv-text-sm);
}

.calendar-event__section {
  padding-top: var(--dv-space-8);
  margin-top: var(--dv-section-gap);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.calendar-event__gallery {
  display: grid;
  gap: var(--dv-space-4);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
}

.calendar-event__gallery figure {
  margin: 0;
}

.calendar-event__gallery img {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  background: var(--dv-surface-muted);
  border-radius: var(--dv-radius-sm);
}

.calendar-event__gallery figcaption {
  margin-top: var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.calendar-event__stack {
  display: grid;
  gap: var(--dv-space-1);
  min-width: 0;
}

.calendar-event__updated {
  display: flex;
  gap: var(--dv-space-2);
  padding-top: var(--dv-space-5);
  margin-top: var(--dv-section-gap);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

@media (max-width: 860px) {

}
</style>
