<script setup lang="ts">
import type {
  CommunityStructureUnitKind,
  CommunityStructureUnitStatus,
} from '@dosvit/contracts/community-structure'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { communityStructureFeatureDefinition } from '../../../definition'
import { useCommunityStructureClient } from '../../use-community-structure-client'

type KindFilter = 'all' | CommunityStructureUnitKind
type StatusFilter = 'all' | CommunityStructureUnitStatus

const recordForms = {
  one: 'запис',
  few: 'записи',
  many: 'записів',
} as const

const client = useCommunityStructureClient()
const filters = reactive<{
  search: string
  kind: KindFilter
  status: StatusFilter
}>({
  search: '',
  kind: 'all',
  status: 'all',
})
const appliedFilters = ref({ ...filters })
const page = ref(1)

const {
  data: result,
  error,
  pending,
  refresh,
} = await useAsyncData('community-structure-admin-list', () =>
  client.admin.list({
    page: page.value,
    pageSize: 20,
    ...(appliedFilters.value.search
      ? { search: appliedFilters.value.search }
      : {}),
    ...(appliedFilters.value.kind !== 'all'
      ? { kind: appliedFilters.value.kind }
      : {}),
    ...(appliedFilters.value.status !== 'all'
      ? { status: appliedFilters.value.status }
      : {}),
  }),
)

const kindOptions = [
  { label: 'Усі типи', value: 'all' },
  { label: 'Посадові особи', value: 'person' },
  { label: 'Підрозділи', value: 'department' },
]
const statusOptions = [
  { label: 'Усі стани', value: 'all' },
  { label: 'Активні', value: 'active' },
  { label: 'Неактивні', value: 'inactive' },
]
const pageCount = computed(() =>
  Math.max(1, Math.ceil((result.value?.total ?? 0) / 20)),
)

function applyFilters(): void {
  appliedFilters.value = { ...filters }
  page.value = 1
  void refresh()
}

function changePage(nextPage: number): void {
  page.value = nextPage
  void refresh()
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy structure-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ communityStructureFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Структура громади</h1>
        <span class="dv-page-header__lead">Підрозділи, посадові особи та виборні каденції.</span>
      </div>
      <div class="dv-page-header__aside">
        <UButton
          to="/community-structure/dictionaries"
          color="neutral"
          variant="soft"
        >
          Партії та комісії
        </UButton>
        <UButton to="/community-structure/new" icon="i-lucide-plus">
          Додати одиницю
        </UButton>
      </div>
    </header>

    <section v-if="result" class="structure-admin__stats">
      <UCard>
        <span>Посадові особи</span>
        <strong>{{ result.statistics.person.active }}</strong>
        <small>
          Активні: {{ result.statistics.person.active }} з
          {{ result.statistics.person.total }}
        </small>
      </UCard>
      <UCard>
        <span>Підрозділи</span>
        <strong>{{ result.statistics.department.active }}</strong>
        <small>
          Активні: {{ result.statistics.department.active }} з
          {{ result.statistics.department.total }}
        </small>
      </UCard>
    </section>

    <UCard class="dv-filter-bar structure-admin__filters">
      <form @submit.prevent="applyFilters">
        <UFormField label="Пошук" class="filter-search">
          <UInput
            v-model="filters.search"
            icon="i-lucide-search"
            placeholder="Назва, прізвище, посада або ЄДРПОУ"
          />
        </UFormField>
        <UFormField label="Тип">
          <USelect
            v-model="filters.kind"
            :items="kindOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Стан">
          <USelect
            v-model="filters.status"
            :items="statusOptions"
            value-key="value"
          />
        </UFormField>
        <UButton type="submit" color="neutral">Застосувати</UButton>
      </form>
    </UCard>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Список недоступний"
      description="Не вдалося завантажити структуру. Перевірте доступ і повторіть."
    />

    <UCard v-else class="structure-admin__table-card">
      <div v-if="pending && !result" class="dv-skeleton-stack">
        <USkeleton v-for="row in 5" :key="row" />
      </div>

      <div v-else-if="result?.items.length" class="dv-table-scroll table-scroll">
        <table>
          <thead>
            <tr>
              <th>Назва</th>
              <th>Тип</th>
              <th>Підпорядкування</th>
              <th>Стан</th>
              <th><span class="sr-only">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in result.items" :key="item.id">
              <td>
                <NuxtLink :to="`/community-structure/${item.id}`">
                  {{ item.label }}
                </NuxtLink>
                <small v-if="item.position">{{ item.position }}</small>
                <small v-else>/{{ item.slug }}</small>
              </td>
              <td>
                <UBadge
                  :color="item.kind === 'person' ? 'info' : 'error'"
                  variant="subtle"
                >
                  {{
                    item.kind === 'person' ? 'Посадова особа' : 'Підрозділ'
                  }}
                </UBadge>
              </td>
              <td>
                <span v-if="item.parent">{{ item.parent.label }}</span>
                <span v-else class="muted">Верхній рівень</span>
              </td>
              <td>
                <UBadge
                  :color="item.status === 'active' ? 'success' : 'neutral'"
                  variant="subtle"
                >
                  {{ item.status === 'active' ? 'Активний' : 'Неактивний' }}
                </UBadge>
                <small v-if="!item.displayInStructure">
                  приховано з дерева
                </small>
              </td>
              <td>
                <UButton
                  :to="`/community-structure/${item.id}`"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                >
                  Редагувати
                </UButton>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-else class="dv-empty">
        <span aria-hidden="true"><UIcon name="i-lucide-circle-plus" /></span>
        <div>
          <h2>Записів за цими умовами немає</h2>
          <p>Змініть фільтри або додайте першу одиницю структури.</p>
        </div>
        <UButton to="/community-structure/new" variant="soft">
          Додати одиницю
        </UButton>
      </div>

      <template v-if="result && result.total > 0" #footer>
        <div class="dv-pagination structure-admin__pagination">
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
.muted {
  color: var(--ui-text-muted);
}

.structure-admin__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-3);
  margin-bottom: var(--dv-space-4);
}

.structure-admin__stats :deep(.ui-card) {
  min-height: 120px;
}

.structure-admin__stats span,
.structure-admin__stats small {
  display: block;
  color: var(--ui-text-muted);
}

.structure-admin__stats strong {
  display: block;
  margin: var(--dv-space-2) 0 2px;
  font-size: 2rem;
}

.structure-admin__filters {
  margin-bottom: var(--dv-space-4);
}

.structure-admin__filters form {
  display: grid;
  grid-template-columns: minmax(260px, 1fr) 190px 190px auto;
  gap: var(--dv-space-3);
  align-items: end;
}

.structure-admin__table-card {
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
  padding: var(--dv-space-4) var(--dv-space-3);
  text-align: left;
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

th {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

td:first-child a {
  display: block;
  color: var(--ui-text-highlighted);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

td small {
  display: block;
  margin-top: var(--dv-space-1);
  color: var(--ui-text-muted);
}













.structure-admin__pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

@media (max-width: 850px) {
  .structure-admin__filters form {
    grid-template-columns: 1fr 1fr;
  }
}

@media (max-width: 620px) {
  .structure-admin__heading,
  .structure-admin__empty,
  .structure-admin__pagination {
    align-items: stretch;
    flex-direction: column;
  }



  .structure-admin__stats,
  .structure-admin__filters form {
    grid-template-columns: 1fr;
  }
}
</style>
