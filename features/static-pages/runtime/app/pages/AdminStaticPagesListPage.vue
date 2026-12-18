<script setup lang="ts">
import type {
  StaticPageAdminItem,
  StaticPageState,
} from '@dosvit/contracts/static-pages'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { staticPagesFeatureDefinition } from '../../../definition'
import { useStaticPagesClient } from '../../use-static-pages-client'

type GroupFilter = 'all' | 'ungrouped' | string
type StateFilter = 'all' | StaticPageState

const recordForms = {
  one: 'запис',
  few: 'записи',
  many: 'записів',
} as const

const client = useStaticPagesClient()
const filters = reactive<{
  search: string
  group: GroupFilter
  state: StateFilter
}>({
  search: '',
  group: 'all',
  state: 'all',
})
const appliedFilters = ref({ ...filters })
const page = ref(1)
const mutatingId = ref<string | null>(null)
const mutationError = ref('')

const { data: groups, error: groupsError } = await useAsyncData(
  'static-pages-admin-groups',
  () => client.groups.list({}),
)
const {
  data: result,
  error: listError,
  pending,
  refresh,
} = await useAsyncData('static-pages-admin-list', () =>
  client.admin.list({
    page: page.value,
    pageSize: 20,
    ...(appliedFilters.value.search
      ? { search: appliedFilters.value.search }
      : {}),
    ...(appliedFilters.value.group === 'ungrouped'
      ? { groupId: null }
      : appliedFilters.value.group !== 'all'
        ? { groupId: appliedFilters.value.group }
        : {}),
    ...(appliedFilters.value.state !== 'all'
      ? { state: appliedFilters.value.state }
      : {}),
  }),
)

const groupOptions = computed(() => [
  { label: 'Усі групи', value: 'all' },
  { label: 'Без групи', value: 'ungrouped' },
  ...(groups.value ?? []).map((group) => ({
    label: group.title,
    value: group.id,
  })),
])
const stateOptions = [
  { label: 'Усі стани', value: 'all' },
  { label: 'Чернетки', value: 'draft' },
  { label: 'Опубліковані', value: 'published' },
  { label: 'Архівні', value: 'archived' },
]
const pageCount = computed(() =>
  Math.max(1, Math.ceil((result.value?.total ?? 0) / 20)),
)
const errorMessage = computed(() => {
  if (mutationError.value) {
    return mutationError.value
  }
  if (groupsError.value || listError.value) {
    return 'Не вдалося завантажити сторінки. Перевірте доступ і повторіть.'
  }
  return ''
})

const statePresentation: Readonly<
  Record<StaticPageState, { readonly label: string; readonly color: string }>
> = {
  draft: { label: 'Чернетка', color: 'warning' },
  published: { label: 'Опубліковано', color: 'success' },
  archived: { label: 'Архів', color: 'neutral' },
}

function applyFilters(): void {
  appliedFilters.value = { ...filters }
  page.value = 1
  void refresh()
}

function changePage(nextPage: number): void {
  page.value = nextPage
  void refresh()
}

const publishPage = async (item: StaticPageAdminItem): Promise<void> => {
  mutatingId.value = item.id
  mutationError.value = ''
  try {
    await client.admin.setPublication({
      id: item.id,
      state: 'published',
      publishedAt: null,
    })
    await refresh()
  } catch {
    mutationError.value = 'Не вдалося опублікувати сторінку.'
  } finally {
    mutatingId.value = null
  }
}

const unpublishPage = async (item: StaticPageAdminItem): Promise<void> => {
  if (!globalThis.confirm(`Зняти сторінку «${item.title}» з публікації?`)) {
    return
  }
  mutatingId.value = item.id
  mutationError.value = ''
  try {
    await client.admin.setPublication({ id: item.id, state: 'draft' })
    await refresh()
  } catch {
    mutationError.value = 'Не вдалося зняти сторінку з публікації.'
  } finally {
    mutatingId.value = null
  }
}

const archivePage = async (item: StaticPageAdminItem): Promise<void> => {
  if (!globalThis.confirm(`Архівувати сторінку «${item.title}»?`)) {
    return
  }
  mutatingId.value = item.id
  mutationError.value = ''
  try {
    await client.admin.archive({ id: item.id })
    await refresh()
  } catch {
    mutationError.value = 'Не вдалося архівувати сторінку.'
  } finally {
    mutatingId.value = null
  }
}

const restorePage = async (item: StaticPageAdminItem): Promise<void> => {
  mutatingId.value = item.id
  mutationError.value = ''
  try {
    await client.admin.setPublication({ id: item.id, state: 'draft' })
    await refresh()
  } catch {
    mutationError.value = 'Не вдалося відновити сторінку.'
  } finally {
    mutatingId.value = null
  }
}

const removePage = async (item: StaticPageAdminItem): Promise<void> => {
  if (
    !globalThis.confirm(`Остаточно видалити архівну сторінку «${item.title}»?`)
  ) {
    return
  }
  mutatingId.value = item.id
  mutationError.value = ''
  try {
    await client.admin.remove({ id: item.id })
    await refresh()
  } catch {
    mutationError.value =
      'Не вдалося видалити сторінку. Видаляти можна лише з архіву.'
  } finally {
    mutatingId.value = null
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy static-admin-list">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ staticPagesFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Корисна інформація</h1>
        <span class="dv-page-header__lead">Сторінки, групи та стан публікації.</span>
      </div>
      <div class="dv-page-header__aside">
        <UButton
          to="/static-pages/groups"
          color="neutral"
          variant="soft"
          icon="i-lucide-list-tree"
        >
          Групи
        </UButton>
        <UButton to="/static-pages/new" icon="i-lucide-plus">
          Нова сторінка
        </UButton>
      </div>
    </header>

    <UCard class="dv-filter-bar static-admin-list__filters">
      <form @submit.prevent="applyFilters">
        <UFormField label="Пошук" class="filter-search">
          <UInput
            v-model="filters.search"
            placeholder="Назва сторінки або групи"
            icon="i-lucide-search"
          />
        </UFormField>
        <UFormField label="Група">
          <USelect
            v-model="filters.group"
            :items="groupOptions"
            value-key="value"
            class="filter-select"
          />
        </UFormField>
        <UFormField label="Стан">
          <USelect
            v-model="filters.state"
            :items="stateOptions"
            value-key="value"
            class="filter-select"
          />
        </UFormField>
        <UButton type="submit">
          Застосувати
        </UButton>
      </form>
    </UCard>

    <UAlert
      v-if="errorMessage"
      color="error"
      variant="subtle"
      title="Список недоступний"
      :description="errorMessage"
    />

    <UCard v-else class="static-admin-table-card">
      <div
        v-if="pending && !result"
        class="dv-skeleton-stack"
        aria-busy="true"
      >
        <USkeleton v-for="row in 5" :key="row" />
      </div>

      <div v-else-if="result?.items.length" class="dv-table-scroll table-scroll">
        <table>
          <thead>
            <tr>
              <th>Назва</th>
              <th>Група</th>
              <th>Стан</th>
              <th>Оновлено</th>
              <th><span class="sr-only">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in result.items" :key="item.id">
              <td>
                <NuxtLink :to="`/static-pages/${item.id}`">
                  {{ item.title }}
                </NuxtLink>
                <small>/{{ item.slug }}</small>
              </td>
              <td>
                <UBadge
                  v-if="item.group"
                  color="neutral"
                  variant="subtle"
                >
                  {{ item.group.title }}
                </UBadge>
                <span v-else class="muted">Без групи</span>
              </td>
              <td>
                <UBadge
                  :color="statePresentation[item.state].color"
                  variant="subtle"
                >
                  {{ statePresentation[item.state].label }}
                </UBadge>
              </td>
              <td>
                {{
                  new Intl.DateTimeFormat('uk-UA', {
                    dateStyle: 'medium',
                  }).format(new Date(item.updatedAt))
                }}
              </td>
              <td class="row-actions">
                <UButton
                  :to="`/static-pages/${item.id}`"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                  aria-label="Редагувати сторінку"
                >
                  Редагувати
                </UButton>
                <UButton
                  v-if="item.state === 'draft'"
                  color="success"
                  variant="soft"
                  size="sm"
                  :loading="mutatingId === item.id"
                  @click="publishPage(item)"
                >
                  Опублікувати
                </UButton>
                <UButton
                  v-else-if="item.state === 'published'"
                  color="warning"
                  variant="soft"
                  size="sm"
                  :loading="mutatingId === item.id"
                  @click="unpublishPage(item)"
                >
                  Зняти
                </UButton>
                <UButton
                  v-if="item.state !== 'archived'"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                  :loading="mutatingId === item.id"
                  @click="archivePage(item)"
                >
                  В архів
                </UButton>
                <template v-else>
                  <UButton
                    color="neutral"
                    variant="soft"
                    size="sm"
                    :loading="mutatingId === item.id"
                    @click="restorePage(item)"
                  >
                    Відновити
                  </UButton>
                  <UButton
                    color="error"
                    variant="ghost"
                    size="sm"
                    :loading="mutatingId === item.id"
                    @click="removePage(item)"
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
        <span aria-hidden="true"><UIcon name="i-lucide-file-plus-2" /></span>
        <div>
          <h2>Сторінок за цими умовами немає</h2>
          <p>Змініть фільтри або створіть перший матеріал.</p>
        </div>
        <UButton to="/static-pages/new" variant="soft">
          Створити сторінку
        </UButton>
      </div>

      <template v-if="result && result.total > 0" #footer>
        <div class="dv-pagination static-admin-list__pagination">
          <span>
            {{ result.total }} {{ ukrainianPlural(result.total, recordForms) }} ·
            сторінка {{ result.page }} з
            {{ pageCount }}
          </span>
          <div>
            <UButton
              color="neutral"
              variant="ghost"
              :disabled="page <= 1"
              @click="changePage(page - 1)"
            >
              Назад
            </UButton>
            <UButton
              color="neutral"
              variant="ghost"
              :disabled="page >= pageCount"
              @click="changePage(page + 1)"
            >
              Далі
            </UButton>
          </div>
        </div>
      </template>
    </UCard>
  </main>
</template>

<style scoped>
.static-admin-list__heading-actions,
.row-actions {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
}

.row-actions {
  min-width: 330px;
  flex-wrap: wrap;
}

.static-admin-list__filters {
  margin-bottom: var(--dv-space-4);
}

.static-admin-list__filters form {
  display: grid;
  grid-template-columns: minmax(220px, 1.4fr) minmax(170px, 0.8fr) minmax(
      160px,
      0.7fr
    ) auto;
  gap: var(--dv-space-3);
  align-items: end;
}

.filter-select,
.filter-search :deep(input) {
  width: 100%;
}


.static-admin-table-card {
  overflow: hidden;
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
  padding: var(--dv-space-4) var(--dv-space-4);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  text-align: left;
  vertical-align: middle;
}

th {
  color: var(--dv-text-muted);
  background: var(--dv-surface);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

td {
  font-size: var(--dv-text-sm);
}

td:first-child {
  min-width: 260px;
}

td:first-child a {
  display: block;
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

td:first-child a:hover {
  color: var(--dv-link);
  text-decoration: underline;
}

td small,
.muted {
  display: block;
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}















.static-admin-list__pagination {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  justify-content: space-between;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

@media (max-width: 840px) {
  .static-admin-list__filters form {
    grid-template-columns: 1fr 1fr;
  }
}

@media (max-width: 580px) {
  .static-admin-list__heading,
  .static-admin-list__pagination {
    align-items: stretch;
    flex-direction: column;
  }

  .static-admin-list__filters form {
    grid-template-columns: 1fr;
  }




}
</style>
