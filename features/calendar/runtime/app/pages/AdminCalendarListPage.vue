<script setup lang="ts">
import type { CalendarEventState } from '@dosvit/contracts/calendar'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { calendarFeatureDefinition } from '../../../definition'
import {
  calendarLocalDateTimeToIso,
  calendarStateLabel,
} from '../../calendar-view'
import { useCalendarClient } from '../../use-calendar-client'

type StateFilter = 'all' | CalendarEventState

const client = useCalendarClient()
const filters = reactive<{
  search: string
  state: StateFilter
  typeId: string
  tagId: string
  organizer: string
  territorialUnitId: string
  from: string
  to: string
}>({
  search: '',
  state: 'all',
  typeId: 'all',
  tagId: 'all',
  organizer: 'all',
  territorialUnitId: 'all',
  from: '',
  to: '',
})
const applied = ref({ ...filters })
const page = ref(1)
const pageSize = 20
const mutatingId = ref<string | null>(null)
const mutationError = ref('')
const filterError = ref('')

const { data, error, pending, refresh } = await useAsyncData(
  'calendar-admin-list',
  async () => {
    const [events, references] = await Promise.all([
      client.admin.list({
        page: page.value,
        pageSize,
        ...(applied.value.search ? { search: applied.value.search } : {}),
        ...(applied.value.state === 'all'
          ? {}
          : { state: applied.value.state }),
        ...(applied.value.typeId === 'all'
          ? {}
          : { typeId: applied.value.typeId }),
        ...(applied.value.tagId === 'all'
          ? {}
          : { tagId: applied.value.tagId }),
        ...(applied.value.organizer === 'all'
          ? {}
          : applied.value.organizer.startsWith('enterprise:')
            ? {
                organizer: {
                  kind: 'enterprise' as const,
                  id: applied.value.organizer.slice('enterprise:'.length),
                },
              }
            : {
                organizer: {
                  kind: 'community-structure-unit' as const,
                  id: applied.value.organizer.slice(
                    'community-structure-unit:'.length,
                  ),
                },
              }),
        ...(applied.value.territorialUnitId === 'all'
          ? {}
          : { territorialUnitId: applied.value.territorialUnitId }),
        ...(applied.value.from && applied.value.to
          ? {
              from: calendarLocalDateTimeToIso(
                applied.value.from,
                'Europe/Kyiv',
              ),
              to: calendarLocalDateTimeToIso(applied.value.to, 'Europe/Kyiv'),
            }
          : {}),
      }),
      client.admin.references({}),
    ])
    return { events, references }
  },
)

const pageCount = computed(() =>
  Math.max(1, Math.ceil((data.value?.events.total ?? 0) / pageSize)),
)
const stateOptions: readonly {
  readonly label: string
  readonly value: StateFilter
}[] = [
  { label: 'Усі стани', value: 'all' },
  { label: 'Чернетки', value: 'draft' },
  { label: 'Опубліковані', value: 'published' },
  { label: 'Архів', value: 'archived' },
]
const typeOptions = computed(() => [
  { label: 'Усі типи', value: 'all' },
  ...(data.value?.references.types ?? []).map((type) => ({
    label: type.isActive ? type.label : `${type.label} · неактивний`,
    value: type.id,
  })),
])
const tagOptions = computed(() => [
  { label: 'Усі теги', value: 'all' },
  ...(data.value?.references.tags ?? []).map((tag) => ({
    label: tag.isActive ? tag.label : `${tag.label} · неактивний`,
    value: tag.id,
  })),
])
const organizerOptions = computed(() => [
  { label: 'Усі організатори', value: 'all' },
  ...(data.value?.references.communityStructureUnits ?? []).map((unit) => ({
    label: `Структура · ${unit.label}`,
    value: `community-structure-unit:${unit.id}`,
  })),
  ...(data.value?.references.enterprises ?? []).map((enterprise) => ({
    label: `Підприємство · ${enterprise.title}`,
    value: `enterprise:${enterprise.id}`,
  })),
])
const territorialUnitOptions = computed(() => [
  { label: 'Усі населені пункти', value: 'all' },
  ...(data.value?.references.territorialUnits ?? []).map((unit) => ({
    label: unit.label,
    value: unit.id,
  })),
])

const stateColor: Record<
  CalendarEventState,
  'success' | 'neutral' | 'warning'
> = {
  draft: 'warning',
  published: 'success',
  archived: 'neutral',
}

function formatSchedule(startAt: string, endAt: string): string {
  const formatter = new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Kyiv',
  })
  return `${formatter.format(new Date(startAt))} — ${formatter.format(
    new Date(endAt),
  )}`
}

function applyFilters(): void {
  filterError.value = ''
  if (Boolean(filters.from) !== Boolean(filters.to)) {
    filterError.value = 'Для періоду потрібні обидві межі.'
    return
  }
  if (filters.from && filters.to) {
    try {
      const from = calendarLocalDateTimeToIso(filters.from, 'Europe/Kyiv')
      const to = calendarLocalDateTimeToIso(filters.to, 'Europe/Kyiv')
      if (new Date(to).getTime() <= new Date(from).getTime()) {
        filterError.value = 'Кінець періоду має бути пізніше за початок.'
        return
      }
    } catch {
      filterError.value = 'Період містить некоректну дату або час.'
      return
    }
  }
  applied.value = {
    search: filters.search.trim(),
    state: filters.state,
    typeId: filters.typeId,
    tagId: filters.tagId,
    organizer: filters.organizer,
    territorialUnitId: filters.territorialUnitId,
    from: filters.from,
    to: filters.to,
  }
  page.value = 1
  void refresh()
}

function changePage(nextPage: number): void {
  page.value = nextPage
  void refresh()
}

async function runMutation(
  id: string,
  action: () => Promise<unknown>,
  message: string,
): Promise<void> {
  mutatingId.value = id
  mutationError.value = ''
  try {
    await action()
    await refresh()
  } catch {
    mutationError.value = message
  } finally {
    mutatingId.value = null
  }
}

async function publish(id: string): Promise<void> {
  await runMutation(
    id,
    () => client.admin.publish({ id }),
    'Не вдалося опублікувати подію. Перевірте довідники, медіа та права.',
  )
}

async function unpublish(id: string, title: string): Promise<void> {
  if (!globalThis.confirm(`Повернути «${title}» до чернеток?`)) {
    return
  }
  await runMutation(
    id,
    () => client.admin.unpublish({ id }),
    'Не вдалося зняти подію з публікації.',
  )
}

async function archive(id: string, title: string): Promise<void> {
  if (!globalThis.confirm(`Архівувати «${title}»?`)) {
    return
  }
  await runMutation(
    id,
    () => client.admin.archive({ id }),
    'Не вдалося архівувати подію.',
  )
}

async function restore(id: string): Promise<void> {
  await runMutation(
    id,
    () => client.admin.restore({ id }),
    'Не вдалося відновити подію як чернетку.',
  )
}

async function remove(id: string, title: string): Promise<void> {
  if (
    !globalThis.confirm(
      `Безповоротно видалити «${title}»? Цю дію не можна скасувати.`,
    )
  ) {
    return
  }
  await runMutation(
    id,
    () => client.admin.remove({ id }),
    'Видалити можна лише архівну подію.',
  )
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy calendar-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ calendarFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Календар подій</h1>
        <span class="dv-page-header__lead">
          Чернетки, публічні події, архів і календарні довідники громади.
        </span>
      </div>
      <div class="dv-page-header__aside">
        <UButton to="/calendar/dictionaries" color="neutral" variant="soft">
          Типи й теги
        </UButton>
        <UButton to="/calendar/new">Створити подію</UButton>
      </div>
    </header>

    <UCard class="dv-filter-bar calendar-admin__filters">
      <form @submit.prevent="applyFilters">
        <UFormField label="Пошук">
          <UInput
            v-model="filters.search"
            maxlength="200"
            placeholder="Назва або slug"
          />
        </UFormField>
        <UFormField label="Стан">
          <USelect
            v-model="filters.state"
            :items="stateOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Тип">
          <USelect
            v-model="filters.typeId"
            :items="typeOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Тег">
          <USelect
            v-model="filters.tagId"
            :items="tagOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Організатор">
          <USelect
            v-model="filters.organizer"
            :items="organizerOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Населений пункт">
          <USelect
            v-model="filters.territorialUnitId"
            :items="territorialUnitOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Період від">
          <UInput v-model="filters.from" type="datetime-local" />
        </UFormField>
        <UFormField label="Період до">
          <UInput v-model="filters.to" type="datetime-local" />
        </UFormField>
        <UButton type="submit" :loading="pending">Застосувати</UButton>
      </form>
    </UCard>

    <UAlert
      v-if="filterError"
      color="warning"
      variant="subtle"
      title="Перевірте фільтр"
      :description="filterError"
    />
    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Список недоступний"
      description="Не вдалося завантажити календар. Перевірте доступ і повторіть."
    />
    <UAlert
      v-if="mutationError"
      color="error"
      variant="subtle"
      title="Дію не виконано"
      :description="mutationError"
    />

    <UCard v-if="!error" class="calendar-admin__table-card">
      <div v-if="pending && !data" class="dv-skeleton-stack">
        <USkeleton v-for="row in 5" :key="row" />
      </div>
      <div v-else-if="data?.events.items.length" class="dv-table-scroll table-scroll">
        <table>
          <thead>
            <tr>
              <th>Подія</th>
              <th>Час і місце</th>
              <th>Тип</th>
              <th>Стан</th>
              <th><span class="sr-only">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="event in data.events.items" :key="event.id">
              <td>
                <NuxtLink :to="`/calendar/${event.id}`">
                  {{ event.title }}
                </NuxtLink>
                <small>/{{ event.slug }}</small>
                <div class="dv-tag-list calendar-admin__tags">
                  <span v-for="tag in event.tags" :key="tag.id">
                    #{{ tag.label }}
                  </span>
                </div>
              </td>
              <td>
                {{ formatSchedule(event.startAt, event.endAt) }}
                <small>
                  {{
                    event.address?.displayLabel ??
                    event.territorialUnit?.label ??
                    'Місце не вказано'
                  }}
                </small>
              </td>
              <td>
                <span class="calendar-admin__type">
                  <i :style="{ background: event.type.color }" />
                  {{ event.type.label }}
                </span>
              </td>
              <td>
                <UBadge :color="stateColor[event.state]" variant="subtle">
                  {{ calendarStateLabel(event.state) }}
                </UBadge>
              </td>
              <td>
                <div class="dv-actions calendar-admin__row-actions">
                  <UButton
                    :to="`/calendar/${event.id}`"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                  >
                    {{
                      event.state === 'archived' ? 'Переглянути' : 'Редагувати'
                    }}
                  </UButton>
                  <UButton
                    v-if="event.state === 'draft'"
                    color="success"
                    variant="ghost"
                    size="xs"
                    :loading="mutatingId === event.id"
                    @click="publish(event.id)"
                  >
                    Опублікувати
                  </UButton>
                  <UButton
                    v-if="event.state === 'published'"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    :loading="mutatingId === event.id"
                    @click="unpublish(event.id, event.title)"
                  >
                    У чернетки
                  </UButton>
                  <UButton
                    v-if="event.state !== 'archived'"
                    color="warning"
                    variant="ghost"
                    size="xs"
                    :loading="mutatingId === event.id"
                    @click="archive(event.id, event.title)"
                  >
                    В архів
                  </UButton>
                  <template v-else>
                    <UButton
                      color="primary"
                      variant="ghost"
                      size="xs"
                      :loading="mutatingId === event.id"
                      @click="restore(event.id)"
                    >
                      Відновити
                    </UButton>
                    <UButton
                      color="error"
                      variant="ghost"
                      size="xs"
                      :loading="mutatingId === event.id"
                      @click="remove(event.id, event.title)"
                    >
                      Видалити
                    </UButton>
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="dv-empty">
        <h2>Подій за цими умовами немає</h2>
        <p>Змініть фільтри або створіть першу чернетку.</p>
      </div>

      <nav
        v-if="data && data.events.total > 0"
        class="dv-pagination calendar-admin__pagination"
        aria-label="Сторінки подій"
      >
        <UButton
          color="neutral"
          variant="ghost"
          leading-icon="i-lucide-arrow-left"
          :disabled="page <= 1"
          @click="changePage(page - 1)"
        >
          Попередня
        </UButton>
        <span>{{ page }} / {{ pageCount }}</span>
        <UButton
          color="neutral"
          variant="ghost"
          trailing-icon="i-lucide-arrow-right"
          :disabled="page >= pageCount"
          @click="changePage(page + 1)"
        >
          Наступна
        </UButton>
      </nav>
    </UCard>
  </main>
</template>

<style scoped>
.calendar-admin__filters {
  margin-bottom: var(--dv-space-4);
}

.calendar-admin__filters form {
  display: grid;
  grid-template-columns: repeat(4, minmax(160px, 1fr));
  gap: var(--dv-space-3);
  align-items: end;
}


.table-scroll {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: var(--dv-space-3) var(--dv-space-3);
  text-align: left;
  vertical-align: top;
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

th {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

td {
  font-size: var(--dv-text-sm);
}

td > a {
  color: var(--ui-text);
  font-weight: var(--dv-weight-bold);
}

td small {
  display: block;
  margin-top: var(--dv-space-1);
  color: var(--ui-text-muted);
}

.calendar-admin__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
  margin-top: var(--dv-space-2);
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
}

.calendar-admin__type {
  display: inline-flex;
  gap: var(--dv-space-2);
  align-items: center;
}

.calendar-admin__type i {
  width: 9px;
  height: 9px;
}

.calendar-admin__row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
  justify-content: flex-end;
  min-width: 210px;
}











.calendar-admin__pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: var(--dv-space-4);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 760px) {


  .calendar-admin__filters form {
    grid-template-columns: 1fr;
  }
}
</style>
