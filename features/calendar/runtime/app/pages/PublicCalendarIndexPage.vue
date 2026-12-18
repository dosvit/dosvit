<script setup lang="ts">
import type { CalendarEventCard } from '@dosvit/contracts/calendar'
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

import {
  type CalendarViewMode,
  createCalendarViewRange,
  eventDayKeys,
  shiftCalendarAnchor,
} from '../../calendar-view'
import { useCalendarClient } from '../../use-calendar-client'

const municipalityTimezone = 'Europe/Kyiv'
const eventPeriodForms = {
  one: 'подія у вибраному періоді',
  few: 'події у вибраному періоді',
  many: 'подій у вибраному періоді',
} as const
const dateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: municipalityTimezone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).formatToParts(new Date())
const currentPart = (name: 'year' | 'month' | 'day'): string =>
  dateParts.find((part) => part.type === name)?.value ?? ''
const todayKey = `${currentPart('year')}-${currentPart('month')}-${currentPart('day')}`

const client = useCalendarClient()
const mode = ref<CalendarViewMode>('month')
const anchorDate = ref(todayKey)
const filters = reactive({
  search: '',
  typeId: 'all',
  tagId: 'all',
  organizer: 'all',
  territorialUnitId: 'all',
})
const applied = ref({ ...filters })

const viewRange = computed(() =>
  createCalendarViewRange(anchorDate.value, mode.value, municipalityTimezone),
)

const { data, error, pending, refresh } = await useAsyncData(
  'calendar-public-index',
  async () => {
    const range = viewRange.value
    const [events, facets] = await Promise.all([
      client.list({
        page: 1,
        pageSize: 100,
        ...(applied.value.search ? { search: applied.value.search } : {}),
        typeIds: applied.value.typeId === 'all' ? [] : [applied.value.typeId],
        tagIds: applied.value.tagId === 'all' ? [] : [applied.value.tagId],
        organizers:
          applied.value.organizer === 'all'
            ? []
            : applied.value.organizer.startsWith('enterprise:')
              ? [
                  {
                    kind: 'enterprise',
                    id: applied.value.organizer.slice('enterprise:'.length),
                  },
                ]
              : [
                  {
                    kind: 'community-structure-unit',
                    id: applied.value.organizer.slice(
                      'community-structure-unit:'.length,
                    ),
                  },
                ],
        territorialUnitIds:
          applied.value.territorialUnitId === 'all'
            ? []
            : [applied.value.territorialUnitId],
        from: range.from,
        to: range.to,
      }),
      client.facets({ from: range.from, to: range.to }),
    ])
    return { events, facets }
  },
)

const eventsByDay = computed(() => {
  const result = new Map<string, CalendarEventCard[]>()
  for (const event of data.value?.events.items ?? []) {
    for (const day of eventDayKeys(event, municipalityTimezone)) {
      const events = result.get(day) ?? []
      events.push(event)
      result.set(day, events)
    }
  }
  return result
})

const displayedDays = computed(() =>
  mode.value === 'year'
    ? viewRange.value.dayKeys.filter((day) => eventsByDay.value.has(day))
    : viewRange.value.dayKeys,
)

const periodLabel = computed(() => {
  const days = viewRange.value.dayKeys
  const first = days[0]
  const last = days.at(-1)
  if (!first || !last) {
    return ''
  }
  const formatter = new Intl.DateTimeFormat('uk-UA', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  if (mode.value === 'year') {
    return first.slice(0, 4)
  }
  if (mode.value === 'month') {
    return formatter.format(new Date(`${first}T12:00:00.000Z`))
  }
  const dayFormatter = new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return `${dayFormatter.format(new Date(`${first}T12:00:00.000Z`))} — ${dayFormatter.format(new Date(`${last}T12:00:00.000Z`))}`
})

const modeOptions: readonly {
  readonly label: string
  readonly value: CalendarViewMode
}[] = [
  { label: 'Тиждень', value: 'week' },
  { label: 'Місяць', value: 'month' },
  { label: 'Рік', value: 'year' },
]

function eventsForDay(day: string): readonly CalendarEventCard[] {
  return eventsByDay.value.get(day) ?? []
}

function formatDay(day: string): {
  readonly number: string
  readonly name: string
} {
  const date = new Date(`${day}T12:00:00.000Z`)
  return {
    number: new Intl.DateTimeFormat('uk-UA', {
      day: '2-digit',
      timeZone: 'UTC',
    }).format(date),
    name: new Intl.DateTimeFormat('uk-UA', {
      weekday: 'short',
      month: mode.value === 'year' ? 'long' : undefined,
      timeZone: 'UTC',
    }).format(date),
  }
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: municipalityTimezone,
  }).format(new Date(value))
}

function organizerLabel(event: CalendarEventCard): string | null {
  if (!event.organizer) {
    return null
  }
  return event.organizer.kind === 'community-structure-unit'
    ? event.organizer.unit.label
    : event.organizer.enterprise.title
}

function applyFilters(): void {
  applied.value = {
    search: filters.search.trim(),
    typeId: filters.typeId,
    tagId: filters.tagId,
    organizer: filters.organizer,
    territorialUnitId: filters.territorialUnitId,
  }
  void refresh()
}

function resetFilters(): void {
  Object.assign(filters, {
    search: '',
    typeId: 'all',
    tagId: 'all',
    organizer: 'all',
    territorialUnitId: 'all',
  })
  applied.value = { ...filters }
  void refresh()
}

function changeMode(nextMode: CalendarViewMode): void {
  mode.value = nextMode
  void refresh()
}

function move(direction: -1 | 1): void {
  anchorDate.value = shiftCalendarAnchor(
    anchorDate.value,
    mode.value,
    direction,
  )
  void refresh()
}

function moveToToday(): void {
  anchorDate.value = todayKey
  void refresh()
}

useHead({
  title: 'Календар подій громади · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Події, зустрічі та важливі дати громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Життя громади</p>
        <h1 class="dv-page-header__title">Календар подій</h1>
      </div>
      <aside class="dv-page-header__aside dv-figure">
        <strong>{{ data?.events.total ?? '—' }}</strong>
        <span>
          {{ ukrainianPlural(data?.events.total ?? 0, eventPeriodForms) }}
        </span>
      </aside>
    </header>

    <section class="dv-toolbar" aria-label="Період календаря">
      <div class="dv-segmented">
        <button
          v-for="option in modeOptions"
          :key="option.value"
          type="button"
          :aria-pressed="mode === option.value"
          @click="changeMode(option.value)"
        >
          {{ option.label }}
        </button>
      </div>
      <div class="dv-stepper">
        <button class="dv-btn" type="button" aria-label="Попередній період" @click="move(-1)">
          <Icon name="lucide:arrow-left" aria-hidden="true" />
        </button>
        <span class="dv-stepper__label" aria-live="polite">
          {{ periodLabel }}
        </span>
        <button class="dv-btn" type="button" aria-label="Наступний період" @click="move(1)">
          <Icon name="lucide:arrow-right" aria-hidden="true" />
        </button>
      </div>
      <button class="dv-btn" type="button" @click="moveToToday">Сьогодні</button>
    </section>

    <form class="dv-filter-bar" @submit.prevent="applyFilters">
      <label class="dv-field dv-filter-bar__search">
        <span class="dv-label">Пошук</span>
        <input
          v-model="filters.search"
          class="dv-input"
          type="search"
          maxlength="200"
          placeholder="Назва або місце події"
        />
      </label>
      <div class="dv-field">
        <span class="dv-label">Тип</span>
        <Select v-model="filters.typeId">
          <SelectTrigger class="w-full" aria-label="Тип">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Усі типи</SelectItem>
            <SelectItem
              v-for="type in data?.facets.types ?? []"
              :key="type.id"
              :value="type.id"
            >
              {{ type.label }}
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
              v-for="tag in data?.facets.tags ?? []"
              :key="tag.id"
              :value="tag.id"
            >
              {{ tag.label }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-field">
        <span class="dv-label">Організатор</span>
        <Select v-model="filters.organizer">
          <SelectTrigger class="w-full" aria-label="Організатор">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Усі організатори</SelectItem>
            <SelectItem
              v-for="organizer in data?.facets.organizers ?? []"
              :key="
                organizer.kind === 'community-structure-unit'
                  ? `${organizer.kind}:${organizer.unit.id}`
                  : `${organizer.kind}:${organizer.enterprise.id}`
              "
              :value="
                organizer.kind === 'community-structure-unit'
                  ? `${organizer.kind}:${organizer.unit.id}`
                  : `${organizer.kind}:${organizer.enterprise.id}`
              "
            >
              {{
                organizer.kind === 'community-structure-unit'
                  ? organizer.unit.label
                  : organizer.enterprise.title
              }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-field">
        <span class="dv-label">Населений пункт</span>
        <Select v-model="filters.territorialUnitId">
          <SelectTrigger class="w-full" aria-label="Населений пункт">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Усі населені пункти</SelectItem>
            <SelectItem
              v-for="unit in data?.facets.territorialUnits ?? []"
              :key="unit.id"
              :value="unit.id"
            >
              {{ unit.label }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Показати</button>
      </div>
    </form>

    <p v-if="pending" class="dv-state" aria-live="polite">
      Оновлюємо календар…
    </p>
    <section v-else-if="error" class="dv-empty">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:circle-alert" />
      </span>
      <h2 class="dv-empty__title">Календар тимчасово недоступний</h2>
      <p class="dv-empty__text">Спробуйте відкрити сторінку трохи пізніше.</p>
    </section>
    <section
      v-else-if="displayedDays.length"
      class="calendar-days"
      :class="`is-${mode}`"
      aria-label="Події за датами"
    >
      <article
        v-for="day in displayedDays"
        :key="day"
        class="calendar-day"
        :class="{ 'has-events': eventsForDay(day).length > 0 }"
      >
        <header class="calendar-day__header">
          <strong>{{ formatDay(day).number }}</strong>
          <span>{{ formatDay(day).name }}</span>
        </header>
        <div v-if="eventsForDay(day).length" class="calendar-day__events">
          <NuxtLink
            v-for="event in eventsForDay(day)"
            :key="event.id"
            class="calendar-event"
            :to="`/calendar/${event.slug}`"
            :style="{ '--event-color': event.type.color }"
          >
            <time :datetime="event.startAt">{{ formatTime(event.startAt) }}</time>
            <strong>{{ event.title }}</strong>
            <span v-if="organizerLabel(event)">{{ organizerLabel(event) }}</span>
            <small v-if="event.address">{{ event.address.displayLabel }}</small>
          </NuxtLink>
        </div>
        <span v-else class="dv-empty">Подій немає</span>
      </article>
    </section>
    <section v-else class="dv-empty">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:calendar-x" />
      </span>
      <h2 class="dv-empty__title">У цьому періоді подій не знайдено</h2>
      <p class="dv-empty__text">Змініть період або скиньте фільтри.</p>
      <button class="dv-btn" type="button" @click="resetFilters">
        Скинути фільтри
      </button>
    </section>
  </main>
</template>

<style scoped>



/*
 * Month view keeps a seven-column week grid so dates line up under weekday
 * positions. Week and year views are lists of days that happen to have
 * events, where a fixed seven-column grid would only add empty cells.
 */
.calendar-days {
  display: grid;
  gap: var(--dv-space-3);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
}

.calendar-days.is-month {
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--dv-space-2);
}

.calendar-day {
  display: grid;
  gap: var(--dv-space-3);
  align-content: start;
  /* Seven day cells share the row, so each has to wrap its event titles
     rather than claim their min-content width. */
  min-width: 0;
  min-height: 8rem;
  padding: var(--dv-space-3);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-sm);
}

.calendar-day.has-events {
  border-color: var(--dv-border-strong);
  box-shadow: var(--dv-shadow-xs);
}

.calendar-day__header {
  display: flex;
  gap: var(--dv-space-2);
  align-items: baseline;
  justify-content: space-between;
  min-width: 0;
}

.calendar-day__header strong {
  font-size: var(--dv-text-lg);
  font-variant-numeric: tabular-nums;
}

.calendar-day__header span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  text-transform: capitalize;
}

.calendar-day__events {
  display: grid;
  gap: var(--dv-space-2);
  min-width: 0;
  overflow-wrap: anywhere;
}

/* Event colour comes from the municipality type dictionary, so it is used as
   a rule rather than a fill: an arbitrary hue cannot carry readable text. */
.calendar-event {
  display: grid;
  gap: 2px;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text);
  background: var(--dv-surface-sunken);
  border-left: 3px solid var(--event-color, var(--dv-accent));
  border-radius: var(--dv-radius-xs);
  text-decoration: none;
}

.calendar-event:hover {
  color: var(--dv-text);
  background: var(--dv-surface-muted);
}

.calendar-event time {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-variant-numeric: tabular-nums;
}

.calendar-event strong {
  font-size: var(--dv-text-sm);
  line-height: var(--dv-leading-snug);
}

.calendar-event span,
.calendar-event small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

@media (max-width: 900px) {
  .calendar-days.is-month {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 160px), 1fr));
  }
}
</style>
