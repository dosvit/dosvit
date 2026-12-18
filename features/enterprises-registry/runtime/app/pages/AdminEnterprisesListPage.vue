<script setup lang="ts">
import type { EnterpriseStatus } from '@dosvit/contracts/enterprises-registry'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { enterprisesRegistryFeatureDefinition } from '../../../definition'
import { useEnterprisesRegistryClient } from '../../use-enterprises-registry-client'

type StatusFilter = 'all' | EnterpriseStatus

const recordForms = {
  one: 'запис',
  few: 'записи',
  many: 'записів',
} as const

const client = useEnterprisesRegistryClient()
const filters = reactive<{ search: string; status: StatusFilter }>({
  search: '',
  status: 'all',
})
const appliedFilters = ref({ ...filters })
const page = ref(1)
const pageSize = 20
const mutatingId = ref<string | null>(null)
const mutationError = ref('')

const {
  data: result,
  error,
  pending,
  refresh,
} = await useAsyncData('enterprises-registry-admin-list', () =>
  client.admin.list({
    page: page.value,
    pageSize,
    ...(appliedFilters.value.search
      ? { search: appliedFilters.value.search }
      : {}),
    sectorIds: [],
    ownershipTypeIds: [],
    territorialUnitIds: [],
    statuses:
      appliedFilters.value.status === 'all'
        ? []
        : [appliedFilters.value.status],
  }),
)

const statusOptions = [
  { label: 'Усі стани', value: 'all' },
  { label: 'Активні', value: 'active' },
  { label: 'Неактивні', value: 'inactive' },
  { label: 'Архівні', value: 'archived' },
]

const pageCount = computed(() =>
  Math.max(1, Math.ceil((result.value?.total ?? 0) / pageSize)),
)

function applyFilters(): void {
  appliedFilters.value = {
    search: filters.search.trim(),
    status: filters.status,
  }
  page.value = 1
  void refresh()
}

function changePage(nextPage: number): void {
  page.value = nextPage
  void refresh()
}

async function setStatus(
  id: string,
  status: 'active' | 'inactive',
): Promise<void> {
  mutatingId.value = id
  mutationError.value = ''
  try {
    await client.admin.setStatus({ id, status })
    await refresh()
  } catch {
    mutationError.value =
      'Не вдалося змінити стан. Перевірте доступ і повторіть.'
  } finally {
    mutatingId.value = null
  }
}

async function archive(id: string, title: string): Promise<void> {
  const confirmed = globalThis.confirm(
    `Архівувати «${title}»? Запис зникне з публічного каталогу.`,
  )
  if (!confirmed) {
    return
  }
  mutatingId.value = id
  mutationError.value = ''
  try {
    await client.admin.archive({ id })
    await refresh()
  } catch {
    mutationError.value =
      'Не вдалося архівувати запис. Оновіть сторінку й повторіть.'
  } finally {
    mutatingId.value = null
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy enterprise-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ enterprisesRegistryFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Підприємства</h1>
        <span class="dv-page-header__lead">Організації, контакти, графіки та публічні пропозиції.</span>
      </div>
      <div class="dv-page-header__aside">
        <UButton
          to="/enterprises/dictionaries"
          color="neutral"
          variant="soft"
        >
          Галузі та власність
        </UButton>
        <UButton to="/enterprises/new">Додати підприємство</UButton>
      </div>
    </header>

    <section v-if="result" class="enterprise-admin__stats">
      <UCard>
        <span>Активні</span>
        <strong>{{ result.statistics.active }}</strong>
        <small>видимі мешканцям</small>
      </UCard>
      <UCard>
        <span>Усі записи</span>
        <strong>{{ result.statistics.total }}</strong>
        <small>разом з архівом</small>
      </UCard>
      <UCard>
        <span>Працівники</span>
        <strong>{{ result.statistics.employees }}</strong>
        <small>в активних записах</small>
      </UCard>
    </section>

    <UCard class="dv-filter-bar enterprise-admin__filters">
      <form @submit.prevent="applyFilters">
        <UFormField label="Пошук">
          <UInput
            v-model="filters.search"
            placeholder="Назва або ЄДРПОУ"
            maxlength="200"
          />
        </UFormField>
        <UFormField label="Стан">
          <USelect
            v-model="filters.status"
            :items="statusOptions"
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
      description="Не вдалося завантажити підприємства. Перевірте доступ і повторіть."
    />
    <UAlert
      v-if="mutationError"
      color="error"
      variant="subtle"
      title="Зміни не збережено"
      :description="mutationError"
    />

    <UCard v-if="!error" class="enterprise-admin__table-card">
      <div v-if="pending && !result" class="dv-skeleton-stack">
        <USkeleton v-for="row in 5" :key="row" />
      </div>
      <div v-else-if="result?.items.length" class="dv-table-scroll table-scroll">
        <table>
          <thead>
            <tr>
              <th>Підприємство</th>
              <th>Галузь</th>
              <th>Населений пункт</th>
              <th>Стан</th>
              <th><span class="sr-only">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="enterprise in result.items" :key="enterprise.id">
              <td>
                <NuxtLink :to="`/enterprises/${enterprise.id}`">
                  {{ enterprise.title }}
                </NuxtLink>
                <small v-if="enterprise.edrpou">
                  ЄДРПОУ {{ enterprise.edrpou }}
                </small>
                <small v-else>/{{ enterprise.slug }}</small>
              </td>
              <td>
                <span class="enterprise-admin__sector">
                  <i
                    :style="{
                      background: enterprise.sector.color ?? '#9ca3af',
                    }"
                  />
                  {{ enterprise.sector.title }}
                </span>
                <small>{{ enterprise.ownershipType.title }}</small>
              </td>
              <td>{{ enterprise.locality }}</td>
              <td>
                <UBadge
                  :color="
                    enterprise.status === 'active'
                      ? 'success'
                      : enterprise.status === 'archived'
                        ? 'neutral'
                        : 'warning'
                  "
                  variant="subtle"
                >
                  {{
                    enterprise.status === 'active'
                      ? 'Активне'
                      : enterprise.status === 'inactive'
                        ? 'Неактивне'
                        : 'Архівне'
                  }}
                </UBadge>
              </td>
              <td>
                <div class="dv-actions enterprise-admin__row-actions">
                  <UButton
                    :to="`/enterprises/${enterprise.id}`"
                    color="neutral"
                    variant="ghost"
                    size="sm"
                  >
                    Редагувати
                  </UButton>
                  <UButton
                    v-if="enterprise.status === 'active'"
                    color="warning"
                    variant="ghost"
                    size="sm"
                    :loading="mutatingId === enterprise.id"
                    @click="setStatus(enterprise.id, 'inactive')"
                  >
                    Вимкнути
                  </UButton>
                  <UButton
                    v-else-if="enterprise.status === 'inactive'"
                    color="success"
                    variant="ghost"
                    size="sm"
                    :loading="mutatingId === enterprise.id"
                    @click="setStatus(enterprise.id, 'active')"
                  >
                    Увімкнути
                  </UButton>
                  <UButton
                    v-if="enterprise.status !== 'archived'"
                    color="error"
                    variant="ghost"
                    size="sm"
                    :loading="mutatingId === enterprise.id"
                    @click="archive(enterprise.id, enterprise.title)"
                  >
                    Архів
                  </UButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="dv-empty">
        <span aria-hidden="true"><UIcon name="i-lucide-circle-plus" /></span>
        <div>
          <h2>Записів за цими умовами немає</h2>
          <p>Змініть фільтр або додайте перше підприємство.</p>
        </div>
        <UButton to="/enterprises/new" variant="soft">
          Додати підприємство
        </UButton>
      </div>

      <template v-if="result && result.total > 0" #footer>
        <div class="dv-pagination enterprise-admin__pagination">
          <span>
            {{ result.total }} {{ ukrainianPlural(result.total, recordForms) }} ·
            сторінка {{ page }} з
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
.enterprise-admin__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--dv-space-3);
  margin-bottom: var(--dv-space-4);
}

.enterprise-admin__stats span,
.enterprise-admin__stats small {
  display: block;
  color: var(--ui-text-muted);
}

.enterprise-admin__stats strong {
  display: block;
  margin: var(--dv-space-2) 0 2px;
  font-size: 2rem;
}

.enterprise-admin__filters {
  margin-bottom: var(--dv-space-4);
}

.enterprise-admin__filters form {
  display: grid;
  grid-template-columns: minmax(280px, 1fr) 220px auto;
  gap: var(--dv-space-3);
  align-items: end;
}


.enterprise-admin__table-card {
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
  vertical-align: top;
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

.enterprise-admin__sector {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  font-weight: var(--dv-weight-bold);
}

.enterprise-admin__sector i {
  width: 9px;
  height: 9px;
  flex: 0 0 auto;
  border-radius: 50%;
}

.enterprise-admin__row-actions {
  display: flex;
  gap: 2px;
  justify-content: flex-end;
}















.enterprise-admin__pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--ui-text-muted);
}

@media (max-width: 820px) {




  .enterprise-admin__stats {
    grid-template-columns: 1fr;
  }

  .enterprise-admin__filters form {
    grid-template-columns: 1fr;
  }




}
</style>
