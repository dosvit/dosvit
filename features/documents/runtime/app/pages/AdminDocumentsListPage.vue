<script setup lang="ts">
import { describeMutationFailure } from '@dosvit/admin-forms/mutation-failure'
import type {
  DocumentAdminListInput,
  DocumentLifecycleState,
} from '@dosvit/contracts/documents'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { useDocumentsClient } from '../../use-documents-client'

type StateFilter = 'all' | DocumentLifecycleState
type ListFilters = {
  search: string
  state: StateFilter
  typeId: string
  businessStatusId: string
  tagId: string
  publicationFrom: string
  publicationTo: string
  order: DocumentAdminListInput['order']
}

const client = useDocumentsClient()
const filters = reactive<ListFilters>({
  search: '',
  state: 'all',
  typeId: 'all',
  businessStatusId: 'all',
  tagId: 'all',
  publicationFrom: '',
  publicationTo: '',
  order: 'publication-desc',
})
const applied = ref({ ...filters })
const page = ref(1)
const pageSize = 20
const mutatingId = ref<string | null>(null)
const mutationError = ref('')
const filterError = ref('')

const { data: references, error: referencesError } = await useAsyncData(
  'documents-admin-list-references',
  () => client.admin.references({}),
)

const {
  data: result,
  error,
  pending,
  refresh,
} = await useAsyncData('documents-admin-list', () =>
  client.admin.list({
    page: page.value,
    pageSize,
    ...(applied.value.search ? { search: applied.value.search } : {}),
    typeIds: applied.value.typeId === 'all' ? [] : [applied.value.typeId],
    businessStatusIds:
      applied.value.businessStatusId === 'all'
        ? []
        : [applied.value.businessStatusId],
    categoryIds: [],
    tagIds: applied.value.tagId === 'all' ? [] : [applied.value.tagId],
    sessionIds: [],
    convocationIds: [],
    ...(applied.value.publicationFrom
      ? { publicationFrom: applied.value.publicationFrom }
      : {}),
    ...(applied.value.publicationTo
      ? { publicationTo: applied.value.publicationTo }
      : {}),
    states: applied.value.state === 'all' ? [] : [applied.value.state],
    order: applied.value.order,
  }),
)

const pageCount = computed(() =>
  Math.max(1, Math.ceil((result.value?.total ?? 0) / pageSize)),
)
const stateOptions = [
  { label: 'Усі стани', value: 'all' },
  { label: 'Чернетки', value: 'draft' },
  { label: 'Опубліковані', value: 'published' },
  { label: 'Архівні', value: 'archived' },
]
const typeOptions = computed(() => [
  { label: 'Усі типи', value: 'all' },
  ...(references.value?.types ?? []).map((value) => ({
    label: value.title,
    value: value.id,
  })),
])
const businessStatusOptions = computed(() => [
  { label: 'Усі бізнес-статуси', value: 'all' },
  ...(references.value?.businessStatuses ?? []).map((value) => ({
    label: value.title,
    value: value.id,
  })),
])
const tagOptions = computed(() => [
  { label: 'Усі теги', value: 'all' },
  ...(references.value?.tags ?? []).map((value) => ({
    label: value.title,
    value: value.id,
  })),
])
const orderOptions: ReadonlyArray<{
  readonly label: string
  readonly value: DocumentAdminListInput['order']
}> = [
  { label: 'Спочатку нові', value: 'publication-desc' },
  { label: 'Спочатку старі', value: 'publication-asc' },
  { label: 'Номер: за абеткою', value: 'number-asc' },
  { label: 'Номер: у зворотному порядку', value: 'number-desc' },
]
const stateLabel: Record<DocumentLifecycleState, string> = {
  draft: 'Чернетка',
  published: 'Опубліковано',
  archived: 'Архів',
}
const stateColor = {
  draft: 'neutral',
  published: 'success',
  archived: 'warning',
} as const

function applyFilters(): void {
  filterError.value = ''
  if (
    filters.publicationFrom &&
    filters.publicationTo &&
    filters.publicationFrom > filters.publicationTo
  ) {
    filterError.value = 'Кінцева дата не може бути раніше початкової.'
    return
  }
  applied.value = {
    ...filters,
    search: filters.search.trim(),
  }
  page.value = 1
  void refresh()
}

function changePage(nextPage: number): void {
  page.value = nextPage
  void refresh()
}

async function publish(id: string): Promise<void> {
  mutatingId.value = id
  mutationError.value = ''
  try {
    await client.admin.publish({ id })
    await refresh()
  } catch (error) {
    mutationError.value = describeMutationFailure(error, {
      conflict:
        'Публікація потребує готового основного файла та чинних посилань.',
      fallback: 'Не вдалося опублікувати документ. Спробуйте ще раз.',
    })
  } finally {
    mutatingId.value = null
  }
}

async function unpublish(id: string): Promise<void> {
  mutatingId.value = id
  mutationError.value = ''
  try {
    await client.admin.unpublish({ id })
    await refresh()
  } catch (error) {
    mutationError.value = describeMutationFailure(error, {
      conflict: 'Документ уже не опублікований. Оновіть сторінку.',
      fallback: 'Не вдалося повернути документ у чернетки. Спробуйте ще раз.',
    })
  } finally {
    mutatingId.value = null
  }
}

async function archive(id: string, title: string): Promise<void> {
  if (!globalThis.confirm(`Архівувати «${title}»?`)) {
    return
  }
  mutatingId.value = id
  mutationError.value = ''
  try {
    await client.admin.archive({ id })
    await refresh()
  } catch (error) {
    mutationError.value = describeMutationFailure(error, {
      conflict: 'Цей документ зараз не можна архівувати. Оновіть сторінку.',
      fallback: 'Не вдалося архівувати документ. Спробуйте ще раз.',
    })
  } finally {
    mutatingId.value = null
  }
}

async function restore(id: string): Promise<void> {
  mutatingId.value = id
  mutationError.value = ''
  try {
    await client.admin.restore({ id })
    await refresh()
  } catch (error) {
    mutationError.value = describeMutationFailure(error, {
      conflict: 'Документ уже не в архіві. Оновіть сторінку.',
      fallback: 'Не вдалося відновити документ як чернетку. Спробуйте ще раз.',
    })
  } finally {
    mutatingId.value = null
  }
}

async function remove(id: string, title: string): Promise<void> {
  if (
    !globalThis.confirm(
      `Остаточно вилучити «${title}»? Пов’язані документи блокують цю дію.`,
    )
  ) {
    return
  }
  mutatingId.value = id
  mutationError.value = ''
  try {
    await client.admin.remove({ id })
    await refresh()
  } catch (error) {
    mutationError.value = describeMutationFailure(error, {
      conflict: 'Вилучити можна лише архівний документ без вхідних зв’язків.',
      fallback: 'Не вдалося вилучити документ. Спробуйте ще раз.',
    })
  } finally {
    mutatingId.value = null
  }
}
</script>

<template>
  <main class="documents-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Керування вмістом</p>
        <h1 class="dv-page-header__title">Документи</h1>
        <span class="dv-page-header__lead">Метадані, файли, зв’язки та контроль публікації.</span>
      </div>
      <div class="dv-page-header__aside documents-admin__header-actions">
        <UButton to="/documents/new">Створити чернетку</UButton>
        <UButton to="/documents/bulk" color="neutral" variant="soft">
          Масовий імпорт
        </UButton>
      </div>
    </header>

    <nav class="documents-admin__sections" aria-label="Керування документами">
      <UButton to="/documents/archives" color="neutral" variant="outline">
        Архіви файлів
      </UButton>
      <UButton to="/documents/dictionaries" color="neutral" variant="outline">
        Довідники
      </UButton>
      <UButton to="/documents/statistics" color="neutral" variant="outline">
        Статистика
      </UButton>
    </nav>

    <UCard class="dv-filter-bar documents-admin__filters">
      <form @submit.prevent="applyFilters">
        <UFormField label="Пошук">
          <UInput
            v-model="filters.search"
            maxlength="200"
            placeholder="Номер або назва"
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
        <UFormField label="Бізнес-статус">
          <USelect
            v-model="filters.businessStatusId"
            :items="businessStatusOptions"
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
        <UFormField label="Опубліковано від">
          <UInput v-model="filters.publicationFrom" type="date" />
        </UFormField>
        <UFormField label="Опубліковано до">
          <UInput v-model="filters.publicationTo" type="date" />
        </UFormField>
        <UFormField label="Сортування">
          <USelect
            v-model="filters.order"
            :items="orderOptions"
            value-key="value"
          />
        </UFormField>
        <UButton type="submit" :loading="pending">Застосувати</UButton>
      </form>
    </UCard>

    <UAlert
      v-if="referencesError"
      color="error"
      variant="subtle"
      title="Фільтри недоступні"
      description="Довідники не завантажено; повторіть пізніше."
    />
    <UAlert
      v-if="filterError"
      color="error"
      variant="subtle"
      title="Перевірте період"
      :description="filterError"
    />
    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Список недоступний"
      description="Перевірте доступ до модуля й повторіть."
    />
    <UAlert
      v-if="mutationError"
      color="error"
      variant="subtle"
      title="Дію не виконано"
      :description="mutationError"
    />

    <UCard v-if="!error" class="documents-admin__table">
      <div v-if="pending && !result" class="dv-skeleton-stack">
        <USkeleton v-for="row in 5" :key="row" />
      </div>
      <div v-else-if="result?.items.length" class="dv-table-scroll table-scroll">
        <table>
          <thead>
            <tr>
              <th>Документ</th>
              <th>Тип / статус</th>
              <th>Публікація</th>
              <th>Стан</th>
              <th><span class="sr-only">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="document in result.items" :key="document.id">
              <td>
                <NuxtLink :to="`/documents/${document.id}`">
                  {{ document.title }}
                </NuxtLink>
                <small>
                  {{ document.number ? `№ ${document.number}` : 'Без номера' }}
                </small>
              </td>
              <td>
                {{ document.type.title }}
                <small>{{ document.businessStatus.title }}</small>
              </td>
              <td>{{ document.publicationDate }}</td>
              <td>
                <UBadge
                  :color="stateColor[document.state]"
                  variant="subtle"
                >
                  {{ stateLabel[document.state] }}
                </UBadge>
              </td>
              <td>
                <div class="dv-actions documents-admin__actions">
                  <UButton
                    v-if="document.state === 'draft'"
                    size="xs"
                    :loading="mutatingId === document.id"
                    @click="publish(document.id)"
                  >
                    Опублікувати
                  </UButton>
                  <UButton
                    v-if="document.state === 'published'"
                    size="xs"
                    color="neutral"
                    variant="soft"
                    :loading="mutatingId === document.id"
                    @click="unpublish(document.id)"
                  >
                    У чернетки
                  </UButton>
                  <UButton
                    v-if="document.state !== 'archived'"
                    size="xs"
                    color="warning"
                    variant="soft"
                    :loading="mutatingId === document.id"
                    @click="archive(document.id, document.title)"
                  >
                    Архівувати
                  </UButton>
                  <UButton
                    v-if="document.state === 'archived'"
                    size="xs"
                    color="neutral"
                    variant="soft"
                    :loading="mutatingId === document.id"
                    @click="restore(document.id)"
                  >
                    Відновити
                  </UButton>
                  <!--
                    Offered only when the server would accept it. An archived
                    document that other documents still link to stays
                    archived; the button used to be there and always fail.
                  -->
                  <UButton
                    v-if="document.removable"
                    size="xs"
                    color="error"
                    variant="ghost"
                    :loading="mutatingId === document.id"
                    @click="remove(document.id, document.title)"
                  >
                    Вилучити
                  </UButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="dv-empty">
        <h2>Документів немає</h2>
        <p>Змініть фільтри або створіть нову чернетку.</p>
      </div>
    </UCard>

    <nav
      v-if="result && result.total > 0"
      class="dv-pagination documents-admin__pagination"
      aria-label="Сторінки документів"
    >
      <UButton
        color="neutral"
        variant="soft"
        leading-icon="i-lucide-arrow-left"
        :disabled="page <= 1"
        @click="changePage(page - 1)"
      >
        Попередня
      </UButton>
      <span>{{ page }} / {{ pageCount }}</span>
      <UButton
        color="neutral"
        variant="soft"
        trailing-icon="i-lucide-arrow-right"
        :disabled="page >= pageCount"
        @click="changePage(page + 1)"
      >
        Наступна
      </UButton>
    </nav>
  </main>
</template>

<style scoped>
.documents-admin {
  display: grid;
  gap: var(--dv-space-5);
}

.documents-admin > header {
  display: flex;
  gap: var(--dv-space-6);
  justify-content: space-between;
  align-items: end;
}

.documents-admin header p {
  margin: 0 0 var(--dv-space-2);
  color: var(--ui-primary);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.documents-admin h1 {
  margin: 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.documents-admin header span {
  color: var(--dv-text-muted);
}

.documents-admin__header-actions,
.documents-admin__sections {
  display: flex;
  gap: var(--dv-space-2);
  flex-wrap: wrap;
}

.documents-admin__header-actions {
  justify-content: end;
}

.documents-admin__filters form {
  display: grid;
  grid-template-columns: repeat(4, minmax(180px, 1fr));
  gap: var(--dv-space-4);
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
  border-bottom: var(--dv-border-width) solid var(--ui-border);
  text-align: left;
  vertical-align: top;
}

th {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

td > a {
  color: inherit;
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

td small {
  display: block;
  margin-top: var(--dv-space-1);
  color: var(--ui-text-muted);
}

.documents-admin__actions {
  display: flex;
  gap: var(--dv-space-1);
  justify-content: end;
  flex-wrap: wrap;
  min-width: 280px;
}











.documents-admin__pagination {
  display: flex;
  justify-content: space-between;
  align-items: center;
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
  .documents-admin__filters form {
    grid-template-columns: 1fr;
  }
}
</style>
