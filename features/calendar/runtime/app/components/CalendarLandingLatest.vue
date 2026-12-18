<script setup lang="ts">
import { useAsyncData } from 'nuxt/app'

import { useCalendarClient } from '../../use-calendar-client'

defineProps<{ sectionKey?: string }>()

const client = useCalendarClient()
const { data, error, pending } = await useAsyncData(
  'landing-calendar-latest',
  () => client.upcoming({ limit: 4 }),
)

const dateParts = (value: string): { day: string; month: string } => {
  const date = new Date(value)
  return {
    day: new Intl.DateTimeFormat('uk-UA', {
      day: '2-digit',
      timeZone: 'Europe/Kyiv',
    }).format(date),
    month: new Intl.DateTimeFormat('uk-UA', {
      month: 'short',
      timeZone: 'Europe/Kyiv',
    }).format(date),
  }
}
</script>

<template>
  <div class="dv-section">
    <header class="dv-section-header">
      <div>
        <p class="dv-eyebrow">Найближчим часом</p>
        <h2 class="dv-section-header__title">Події громади</h2>
      </div>
      <NuxtLink class="dv-section-header__action" to="/calendar">
        Весь календар
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </NuxtLink>
    </header>
    <p v-if="pending" class="dv-state">
      Завантажуємо події…
    </p>
    <p v-else-if="error" class="dv-state is-error" role="alert">
      Календар тимчасово недоступний.
    </p>
    <p v-else-if="data?.length === 0" class="dv-state">
      Запланованих подій поки немає.
    </p>
    <div v-else class="dv-grid">
      <NuxtLink
        v-for="event in data ?? []"
        :key="event.id"
        class="dv-card dv-card-link landing-event"
        :to="`/calendar/${event.slug}`"
      >
        <div class="dv-card__body landing-event__body">
          <time class="landing-event__date" :datetime="event.startAt">
            <strong>{{ dateParts(event.startAt).day }}</strong>
            <span>{{ dateParts(event.startAt).month }}</span>
          </time>
          <div class="landing-event__text">
            <small class="dv-chip is-accent">{{ event.type.label }}</small>
            <h3 class="dv-card__title">{{ event.title }}</h3>
            <p class="dv-card__text">
              {{ event.address?.displayLabel ?? event.territorialUnit?.label }}
            </p>
          </div>
        </div>
      </NuxtLink>
    </div>
  </div>
</template>

<style scoped>
.landing-event__body {
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--dv-space-4);
  align-content: start;
}

/* Calendar badge: the date is the scanning key for an event list, so it gets
   its own fixed-width column rather than competing with the title. */
.landing-event__date {
  display: grid;
  gap: 2px;
  align-content: start;
  justify-items: center;
  min-width: 3rem;
  padding: var(--dv-space-2);
  background: var(--dv-accent-soft);
  border-radius: var(--dv-radius-sm);
}

.landing-event__date strong {
  color: var(--dv-accent-soft-contrast);
  font-size: var(--dv-text-xl);
  line-height: var(--dv-leading-tight);
  font-variant-numeric: tabular-nums;
}

.landing-event__date span {
  color: var(--dv-accent-soft-contrast);
  font-size: var(--dv-text-2xs);
  text-transform: uppercase;
}

.landing-event__text {
  display: grid;
  gap: var(--dv-space-2);
  justify-items: start;
  min-width: 0;
}
</style>
