<script setup lang="ts">
import type {
  CitizenServiceKind,
  ServicesLifecycleState,
} from '@dosvit/contracts/services'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { servicesFeatureDefinition } from '../../../definition'
import {
  formatServicesDate,
  servicesStatePresentation,
} from '../../services-view'
import { useServicesClient } from '../../use-services-client'
import ServicesAdminNav from '../components/ServicesAdminNav.vue'

type StateFilter = 'all' | ServicesLifecycleState
type KindFilter = 'all' | CitizenServiceKind

const client = useServicesClient()
const filters = reactive<{
  search: string
  state: StateFilter
  kind: KindFilter
  sectionId: string
}>({
  search: '',
  state: 'all',
  kind: 'all',
  sectionId: 'all',
})
const applied = ref({ ...filters })
const page = ref(1)
const pageSize = 20
const mutatingId = ref<string | null>(null)
const mutationError = ref('')

const { data, error, pending, refresh } = await useAsyncData(
  'services-admin-list',
  async () => {
    const [items, sections] = await Promise.all([
      client.admin.items.list({
        page: page.value,
        pageSize,
        ...(applied.value.search ? { search: applied.value.search } : {}),
        ...(applied.value.state === 'all'
          ? {}
          : { state: applied.value.state }),
        ...(applied.value.kind === 'all' ? {} : { kind: applied.value.kind }),
        ...(applied.value.sectionId === 'all'
          ? {}
          : { sectionId: applied.value.sectionId }),
      }),
      client.admin.sections.list({ page: 1, pageSize: 100 }),
    ])
    return { items, sections: sections.items }
  },
)

const pageCount = computed(() =>
  Math.max(1, Math.ceil((data.value?.items.total ?? 0) / pageSize)),
)
const sectionOptions = computed(() => [
  { label: 'Усі розділи', value: 'all' },
  ...(data.value?.sections ?? []).map((section) => ({
    label: section.parentId ? `↳ ${section.title}` : section.title,
    value: section.id,
  })),
])
const stateOptions: readonly {
  readonly label: string
  readonly value: StateFilter
}[] = [
  { label: 'Усі стани', value: 'all' },
  { label: 'Чернетки', value: 'draft' },
  { label: 'Опубліковані', value: 'published' },
  { label: 'Архів', value: 'archived' },
]
const kindOptions: readonly {
  readonly label: string
  readonly value: KindFilter
}[] = [
  { label: 'Усі типи', value: 'all' },
  { label: 'Внутрішні', value: 'internal' },
  { label: 'Зовнішні', value: 'external' },
]

function applyFilters(): void {
  applied.value = {
    search: filters.search.trim(),
    state: filters.state,
    kind: filters.kind,
    sectionId: filters.sectionId,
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
    () => client.admin.items.publish({ id }),
    'Не вдалося опублікувати послугу. Перевірте розділ, slug, шаблони та права.',
  )
}

async function unpublish(id: string, title: string): Promise<void> {
  if (!globalThis.confirm(`Повернути «${title}» до чернеток?`)) {
    return
  }
  await runMutation(
    id,
    () => client.admin.items.unpublish({ id }),
    'Не вдалося зняти послугу з публікації.',
  )
}

async function archive(id: string, title: string): Promise<void> {
  if (!globalThis.confirm(`Архівувати «${title}»?`)) {
    return
  }
  await runMutation(
    id,
    () => client.admin.items.archive({ id }),
    'Не вдалося архівувати послугу.',
  )
}

async function restore(id: string): Promise<void> {
  await runMutation(
    id,
    () => client.admin.items.restore({ id }),
    'Не вдалося відновити послугу як чернетку.',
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
    () => client.admin.items.remove({ id }),
    'Видалити можна лише архівну послугу.',
  )
}

useHead({ title: 'Послуги громадянам · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy services-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ servicesFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Послуги громадянам</h1>
        <span class="dv-page-header__lead">
          Внутрішні інструкції, зовнішні сервіси та їхній стан публікації.
        </span>
      </div>
      <UButton to="/services/new" icon="i-lucide-plus">
        Нова послуга
      </UButton>
    </header>

    <ServicesAdminNav />

    <UCard class="dv-filter-bar services-admin__filters">
      <form @submit.prevent="applyFilters">
        <UFormField label="Пошук" class="filter-search">
          <UInput
            v-model="filters.search"
            maxlength="300"
            icon="i-lucide-search"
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
            v-model="filters.kind"
            :items="kindOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Розділ">
          <USelect
            v-model="filters.sectionId"
            :items="sectionOptions"
            value-key="value"
          />
        </UFormField>
        <UButton type="submit" :loading="pending">
          Застосувати
        </UButton>
      </form>
    </UCard>

    <UAlert
      v-if="error || mutationError"
      color="error"
      variant="subtle"
      title="Список послуг недоступний"
      :description="
        mutationError ||
        'Не вдалося завантажити послуги. Перевірте доступ і повторіть.'
      "
    />

    <UCard v-else class="services-admin__table-card">
      <div
        v-if="pending && !data"
        class="dv-skeleton-stack"
        aria-busy="true"
      >
        <USkeleton v-for="row in 5" :key="row" />
      </div>
      <div v-else-if="data?.items.items.length" class="dv-table-scroll table-scroll">
        <table>
          <thead>
            <tr>
              <th>Назва</th>
              <th>Розділ</th>
              <th>Тип</th>
              <th>Стан</th>
              <th>Оновлено</th>
              <th><span class="sr-only">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in data.items.items" :key="item.id">
              <td>
                <NuxtLink :to="`/services/${item.id}`">
                  {{ item.title }}
                </NuxtLink>
                <small>
                  {{
                    item.kind === 'internal'
                      ? `/${item.slug ?? 'без-slug'}`
                      : item.externalUrl
                  }}
                </small>
              </td>
              <td>{{ item.section.title }}</td>
              <td>
                <UBadge color="neutral" variant="outline">
                  {{ item.kind === 'internal' ? 'Внутрішня' : 'Зовнішня' }}
                </UBadge>
              </td>
              <td>
                <UBadge
                  :color="servicesStatePresentation[item.state].color"
                  variant="subtle"
                >
                  {{ servicesStatePresentation[item.state].label }}
                </UBadge>
              </td>
              <td>{{ formatServicesDate(item.updatedAt) }}</td>
              <td class="row-actions">
                <UButton
                  :to="`/services/${item.id}`"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                >
                  Редагувати
                </UButton>
                <UButton
                  v-if="item.state === 'draft'"
                  color="success"
                  variant="soft"
                  size="sm"
                  :loading="mutatingId === item.id"
                  @click="publish(item.id)"
                >
                  Опублікувати
                </UButton>
                <UButton
                  v-else-if="item.state === 'published'"
                  color="warning"
                  variant="soft"
                  size="sm"
                  :loading="mutatingId === item.id"
                  @click="unpublish(item.id, item.title)"
                >
                  Зняти
                </UButton>
                <UButton
                  v-if="item.state !== 'archived'"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                  :loading="mutatingId === item.id"
                  @click="archive(item.id, item.title)"
                >
                  В архів
                </UButton>
                <template v-else>
                  <UButton
                    color="neutral"
                    variant="soft"
                    size="sm"
                    :loading="mutatingId === item.id"
                    @click="restore(item.id)"
                  >
                    Відновити
                  </UButton>
                  <UButton
                    color="error"
                    variant="ghost"
                    size="sm"
                    :loading="mutatingId === item.id"
                    @click="remove(item.id, item.title)"
                  >
                    Видалити
                  </UButton>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="dv-empty">
        <h2>Послуг за цими умовами немає</h2>
        <p>Змініть фільтри або створіть першу послугу.</p>
      </div>

      <footer v-if="pageCount > 1">
        <UPagination
          :page="page"
          :total="data?.items.total ?? 0"
          :items-per-page="pageSize"
          @update:page="changePage"
        />
      </footer>
    </UCard>
  </main>
</template>

<style scoped>
.services-admin__filters form {
  display: grid;
  grid-template-columns: minmax(220px, 1.5fr) repeat(3, minmax(150px, 0.8fr)) auto;
  gap: var(--dv-space-3);
  align-items: end;
}

.services-admin__table-card {
  overflow: hidden;
}

.table-scroll {
  overflow-x: auto;
}

table {
  width: 100%;
  min-width: 980px;
  border-collapse: collapse;
}

th,
td {
  padding: var(--dv-space-3) var(--dv-space-3);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  text-align: left;
  vertical-align: middle;
}

thead th {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

tbody td {
  font-size: var(--dv-text-sm);
}

tbody td:first-child a {
  display: block;
  color: inherit;
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

tbody td:first-child small {
  display: block;
  max-width: 320px;
  margin-top: var(--dv-space-1);
  overflow: hidden;
  color: var(--dv-text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-actions {
  display: flex;
  gap: var(--dv-space-1);
  justify-content: end;
  white-space: nowrap;
}









.services-admin__table-card footer {
  display: flex;
  justify-content: center;
  padding: var(--dv-space-4);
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

@media (max-width: 980px) {
  .services-admin__filters form {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .services-admin {
    width: min(100% - 24px, 1420px);
  }



  .services-admin__filters form {
    grid-template-columns: 1fr;
  }
}
</style>
