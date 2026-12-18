<script setup lang="ts">
import type {
  BroadcastVideoKind,
  BroadcastVideoState,
} from '@dosvit/contracts/broadcasts'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { broadcastsFeatureDefinition } from '../../../definition'
import { useBroadcastsClient } from '../../use-broadcasts-client'

type KindFilter = 'all' | BroadcastVideoKind
type StateFilter = 'all' | BroadcastVideoState

const client = useBroadcastsClient()
const filters = reactive<{
  search: string
  kind: KindFilter
  state: StateFilter
}>({
  search: '',
  kind: 'all',
  state: 'all',
})
const applied = ref({ ...filters })
const page = ref(1)
const pageSize = 20
const mutatingId = ref<string | null>(null)
const mutationError = ref('')

const { data, error, pending, refresh } = await useAsyncData(
  'broadcasts-admin-list',
  () =>
    client.admin.list({
      page: page.value,
      pageSize,
      ...(applied.value.search ? { search: applied.value.search } : {}),
      ...(applied.value.kind === 'all' ? {} : { kind: applied.value.kind }),
      ...(applied.value.state === 'all' ? {} : { state: applied.value.state }),
    }),
)

const pageCount = computed(() =>
  Math.max(1, Math.ceil((data.value?.total ?? 0) / pageSize)),
)
const kindOptions = [
  { label: 'Усі розділи', value: 'all' },
  { label: 'Засідання ради', value: 'board_meeting' },
  { label: 'Оглядові камери', value: 'surveillance' },
]
const stateOptions = [
  { label: 'Усі стани', value: 'all' },
  { label: 'Чернетки', value: 'draft' },
  { label: 'Опубліковані', value: 'published' },
  { label: 'Архів', value: 'archived' },
]

function stateLabel(state: BroadcastVideoState): string {
  if (state === 'published') {
    return 'Опубліковано'
  }
  return state === 'archived' ? 'Архів' : 'Чернетка'
}

function stateColor(
  state: BroadcastVideoState,
): 'success' | 'neutral' | 'warning' {
  if (state === 'published') {
    return 'success'
  }
  return state === 'archived' ? 'neutral' : 'warning'
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value))
}

function applyFilters(): void {
  applied.value = {
    search: filters.search.trim(),
    kind: filters.kind,
    state: filters.state,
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
  operation: () => Promise<unknown>,
  message: string,
): Promise<void> {
  mutatingId.value = id
  mutationError.value = ''
  try {
    await operation()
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
    'Не вдалося опублікувати трансляцію.',
  )
}

async function unpublish(id: string, title: string): Promise<void> {
  if (
    !globalThis.confirm(
      `Зняти «${title}» з публікації? Запис повернеться до чернеток.`,
    )
  ) {
    return
  }
  await runMutation(
    id,
    () => client.admin.unpublish({ id }),
    'Не вдалося зняти трансляцію з публікації.',
  )
}

async function archive(id: string, title: string): Promise<void> {
  if (!globalThis.confirm(`Архівувати «${title}»?`)) {
    return
  }
  await runMutation(
    id,
    () => client.admin.archive({ id }),
    'Не вдалося архівувати трансляцію.',
  )
}

async function restore(id: string): Promise<void> {
  await runMutation(
    id,
    () => client.admin.restore({ id }),
    'Не вдалося відновити трансляцію.',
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
    'Не вдалося видалити архівну трансляцію.',
  )
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy broadcasts-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ broadcastsFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Трансляції</h1>
        <span class="dv-page-header__lead">
          Записи засідань, оглядові камери та описи публічних розділів.
        </span>
      </div>
      <nav class="dv-page-header__aside">
        <UButton to="/broadcasts/about" color="neutral" variant="soft">
          Про розділи
        </UButton>
        <UButton to="/broadcasts/new/surveillance" color="neutral" variant="soft">
          Додати камеру
        </UButton>
        <UButton to="/broadcasts/new/board_meeting">
          Додати засідання
        </UButton>
      </nav>
    </header>

    <UCard class="dv-filter-bar broadcasts-admin__filters">
      <form @submit.prevent="applyFilters">
        <UFormField label="Пошук">
          <UInput
            v-model="filters.search"
            maxlength="200"
            placeholder="Назва або опис"
          />
        </UFormField>
        <UFormField label="Розділ">
          <USelect
            v-model="filters.kind"
            :items="kindOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Стан">
          <USelect
            v-model="filters.state"
            :items="stateOptions"
            value-key="value"
          />
        </UFormField>
        <UButton type="submit" :loading="pending">Застосувати</UButton>
      </form>
    </UCard>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Список недоступний"
      description="Не вдалося завантажити трансляції. Перевірте доступ і повторіть."
    />
    <UAlert
      v-if="mutationError"
      color="error"
      variant="subtle"
      title="Дію не виконано"
      :description="mutationError"
    />

    <UCard v-if="!error" class="broadcasts-admin__table-card">
      <div v-if="pending && !data" class="dv-skeleton-stack">
        <USkeleton v-for="row in 5" :key="row" />
      </div>
      <div v-else-if="data?.items.length" class="dv-table-scroll table-scroll">
        <table>
          <thead>
            <tr>
              <th>Трансляція</th>
              <th>Подія</th>
              <th>Довідники</th>
              <th>Стан</th>
              <th><span class="sr-only">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="video in data.items" :key="video.id">
              <td>
                <div class="broadcasts-admin__identity">
                  <img
                    v-if="video.cover?.imageUrl"
                    :src="video.cover.imageUrl"
                    :alt="`Обкладинка: ${video.title}`"
                    loading="lazy"
                    decoding="async"
                  />
                  <div>
                    <strong>{{ video.title }}</strong>
                    <span>
                      {{
                        video.kind === 'board_meeting'
                          ? 'Засідання ради'
                          : 'Оглядова камера'
                      }}
                    </span>
                  </div>
                </div>
              </td>
              <td>
                <time :datetime="video.eventAt">
                  {{ formatDate(video.eventAt) }}
                </time>
              </td>
              <td>
                <span>{{ video.session?.title ?? '—' }}</span>
                <small>{{ video.convocation?.title ?? '' }}</small>
              </td>
              <td>
                <UBadge :color="stateColor(video.state)" variant="subtle">
                  {{ stateLabel(video.state) }}
                </UBadge>
              </td>
              <td>
                <div class="dv-actions broadcasts-admin__actions">
                  <UButton
                    :to="`/broadcasts/${video.id}`"
                    color="neutral"
                    variant="ghost"
                    size="sm"
                  >
                    {{
                      video.state === 'archived'
                        ? 'Переглянути'
                        : 'Редагувати'
                    }}
                  </UButton>
                  <UButton
                    v-if="video.state === 'draft'"
                    variant="soft"
                    size="sm"
                    :loading="mutatingId === video.id"
                    @click="publish(video.id)"
                  >
                    Опублікувати
                  </UButton>
                  <UButton
                    v-if="video.state === 'published'"
                    color="warning"
                    variant="soft"
                    size="sm"
                    :loading="mutatingId === video.id"
                    @click="unpublish(video.id, video.title)"
                  >
                    Зняти
                  </UButton>
                  <UButton
                    v-if="video.state !== 'archived'"
                    color="neutral"
                    variant="ghost"
                    size="sm"
                    :loading="mutatingId === video.id"
                    @click="archive(video.id, video.title)"
                  >
                    Архівувати
                  </UButton>
                  <UButton
                    v-if="video.state === 'archived'"
                    color="neutral"
                    variant="soft"
                    size="sm"
                    :loading="mutatingId === video.id"
                    @click="restore(video.id)"
                  >
                    Відновити
                  </UButton>
                  <UButton
                    v-if="video.state === 'archived'"
                    color="error"
                    variant="ghost"
                    size="sm"
                    :loading="mutatingId === video.id"
                    @click="remove(video.id, video.title)"
                  >
                    Видалити
                  </UButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="dv-empty">
        <h2>Трансляцій не знайдено</h2>
        <p>Змініть фільтри або створіть перший запис.</p>
      </div>
    </UCard>

    <nav
      v-if="data && data.total > 0"
      class="dv-pagination broadcasts-admin__pagination"
      aria-label="Сторінки трансляцій"
    >
      <UButton
        color="neutral"
        variant="ghost"
        leading-icon="i-lucide-arrow-left"
        :disabled="page <= 1"
        @click="changePage(page - 1)"
      >
        Назад
      </UButton>
      <span>{{ page }} / {{ pageCount }}</span>
      <UButton
        color="neutral"
        variant="ghost"
        trailing-icon="i-lucide-arrow-right"
        :disabled="page >= pageCount"
        @click="changePage(page + 1)"
      >
        Далі
      </UButton>
    </nav>
  </main>
</template>

<style scoped>
.broadcasts-admin__filters form {
  display: grid;
  grid-template-columns: minmax(240px, 1fr) minmax(170px, 0.4fr) minmax(160px, 0.4fr) auto;
  gap: var(--dv-space-3);
  align-items: end;
}


.broadcasts-admin__table-card {
  margin-top: var(--dv-space-5);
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
  padding: var(--dv-space-4) var(--dv-space-3);
  text-align: left;
  vertical-align: middle;
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

th {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

td:first-child {
  min-width: 270px;
}

td > span,
td > small,
.broadcasts-admin__identity strong,
.broadcasts-admin__identity span {
  display: block;
}

td > span,
td > small,
td time {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.broadcasts-admin__identity strong + span {
  margin-top: var(--dv-space-1);
}

.broadcasts-admin__identity {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
}

.broadcasts-admin__identity img {
  width: 72px;
  height: 48px;
  flex: 0 0 auto;
  object-fit: cover;
  background: var(--ui-bg-muted);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: calc(var(--ui-radius) * 0.5);
}

.broadcasts-admin__identity span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.broadcasts-admin__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
  justify-content: flex-end;
  min-width: 280px;
}











.broadcasts-admin__pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: var(--dv-space-5);
}

.broadcasts-admin__pagination span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 800px) {
  .broadcasts-admin {
    width: min(100% - 28px, 1280px);
  }





  .broadcasts-admin__filters form {
    grid-template-columns: 1fr;
  }
}
</style>
