<script setup lang="ts">
import type {
  ServiceSectionSummary,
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
import ServicesSectionIcon from '../components/ServicesSectionIcon.vue'

type StateFilter = 'all' | ServicesLifecycleState

const client = useServicesClient()
const filters = reactive<{
  search: string
  state: StateFilter
  parent: string
}>({
  search: '',
  state: 'all',
  parent: 'all',
})
const applied = ref({ ...filters })
const mutatingId = ref<string | null>(null)
const mutationError = ref('')

const { data, error, pending, refresh } = await useAsyncData(
  'services-admin-sections',
  () =>
    client.admin.sections.list({
      page: 1,
      pageSize: 100,
      ...(applied.value.search ? { search: applied.value.search } : {}),
      ...(applied.value.state === 'all' ? {} : { state: applied.value.state }),
      ...(applied.value.parent === 'all'
        ? {}
        : applied.value.parent === 'root'
          ? { parentId: null }
          : { parentId: applied.value.parent }),
    }),
)

const rootSections = computed(() =>
  (data.value?.items ?? []).filter((section) => section.parentId === null),
)
const orderedSections = computed(() => {
  if (applied.value.parent !== 'all') {
    return data.value?.items ?? []
  }
  const items = data.value?.items ?? []
  const roots = rootSections.value
  const ordered = roots.flatMap((root) => [
    root,
    ...items.filter((section) => section.parentId === root.id),
  ])
  const orderedIds = new Set(ordered.map((section) => section.id))
  return [...ordered, ...items.filter((section) => !orderedIds.has(section.id))]
})
const parentOptions = computed(() => [
  { label: 'Уся ієрархія', value: 'all' },
  { label: 'Лише кореневі', value: 'root' },
  ...rootSections.value.map((section) => ({
    label: `Підрозділи: ${section.title}`,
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

function iconFor(section: ServiceSectionSummary): number {
  if (section.iconKey) {
    return section.iconKey
  }
  return (
    rootSections.value.find((root) => root.id === section.parentId)?.iconKey ??
    1
  )
}

function applyFilters(): void {
  applied.value = {
    search: filters.search.trim(),
    state: filters.state,
    parent: filters.parent,
  }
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
    () => client.admin.sections.publish({ id }),
    'Розділ не опубліковано. Перевірте іконку, батьківський розділ і залежності.',
  )
}

async function unpublish(id: string, title: string): Promise<void> {
  if (!globalThis.confirm(`Повернути розділ «${title}» до чернеток?`)) {
    return
  }
  await runMutation(
    id,
    () => client.admin.sections.unpublish({ id }),
    'Спочатку зніміть з публікації дочірні розділи та послуги.',
  )
}

async function archive(id: string, title: string): Promise<void> {
  if (!globalThis.confirm(`Архівувати розділ «${title}»?`)) {
    return
  }
  await runMutation(
    id,
    () => client.admin.sections.archive({ id }),
    'Розділ не архівовано. Він може містити активні дочірні записи.',
  )
}

async function restore(id: string): Promise<void> {
  await runMutation(
    id,
    () => client.admin.sections.restore({ id }),
    'Не вдалося відновити розділ як чернетку.',
  )
}

async function remove(id: string, title: string): Promise<void> {
  if (
    !globalThis.confirm(
      `Безповоротно видалити розділ «${title}»? Цю дію не можна скасувати.`,
    )
  ) {
    return
  }
  await runMutation(
    id,
    () => client.admin.sections.remove({ id }),
    'Видалити можна лише порожній архівний розділ.',
  )
}

useHead({ title: 'Розділи послуг · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy sections-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ servicesFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">Розділи послуг</h1>
        <span class="dv-page-header__lead">Кореневі напрями та один рівень підрозділів.</span>
      </div>
      <UButton to="/services/sections/new" icon="i-lucide-plus">
        Новий розділ
      </UButton>
    </header>

    <ServicesAdminNav />

    <UCard class="dv-filter-bar sections-admin__filters">
      <form @submit.prevent="applyFilters">
        <UFormField label="Пошук">
          <UInput
            v-model="filters.search"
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
        <UFormField label="Рівень">
          <USelect
            v-model="filters.parent"
            :items="parentOptions"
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
      title="Розділи недоступні"
      :description="
        mutationError ||
        'Не вдалося завантажити ієрархію. Перевірте доступ і повторіть.'
      "
    />

    <UCard v-else class="sections-admin__card">
      <div
        v-if="pending && !data"
        class="dv-skeleton-stack"
        aria-busy="true"
      >
        <USkeleton v-for="row in 5" :key="row" />
      </div>
      <div v-else-if="orderedSections.length" class="sections-admin__list">
        <article
          v-for="section in orderedSections"
          :key="section.id"
          :class="{ child: section.parentId }"
        >
          <ServicesSectionIcon :icon-key="iconFor(section)" size="small" />
          <div class="sections-admin__identity">
            <span v-if="section.parentId">Підрозділ</span>
            <NuxtLink :to="`/services/sections/${section.id}`">
              {{ section.title }}
            </NuxtLink>
            <small>/{{ section.slug }}</small>
          </div>
          <span class="sections-admin__sort-order">
            {{ section.sortOrder }}
          </span>
          <UBadge
            :color="servicesStatePresentation[section.state].color"
            variant="subtle"
          >
            {{ servicesStatePresentation[section.state].label }}
          </UBadge>
          <time :datetime="section.updatedAt">
            {{ formatServicesDate(section.updatedAt) }}
          </time>
          <div class="dv-actions sections-admin__actions">
            <UButton
              :to="`/services/sections/${section.id}`"
              color="neutral"
              variant="ghost"
              size="sm"
            >
              Редагувати
            </UButton>
            <UButton
              v-if="section.state === 'draft'"
              color="success"
              variant="soft"
              size="sm"
              :loading="mutatingId === section.id"
              @click="publish(section.id)"
            >
              Опублікувати
            </UButton>
            <UButton
              v-else-if="section.state === 'published'"
              color="warning"
              variant="soft"
              size="sm"
              :loading="mutatingId === section.id"
              @click="unpublish(section.id, section.title)"
            >
              Зняти
            </UButton>
            <UButton
              v-if="section.state !== 'archived'"
              color="neutral"
              variant="ghost"
              size="sm"
              :loading="mutatingId === section.id"
              @click="archive(section.id, section.title)"
            >
              В архів
            </UButton>
            <template v-else>
              <UButton
                color="neutral"
                variant="soft"
                size="sm"
                :loading="mutatingId === section.id"
                @click="restore(section.id)"
              >
                Відновити
              </UButton>
              <UButton
                color="error"
                variant="ghost"
                size="sm"
                :loading="mutatingId === section.id"
                @click="remove(section.id, section.title)"
              >
                Видалити
              </UButton>
            </template>
          </div>
        </article>
      </div>
      <div v-else class="dv-empty">
        <h2>Розділів за цими умовами немає</h2>
        <p>Змініть фільтри або створіть перший напрям послуг.</p>
      </div>
    </UCard>
  </main>
</template>

<style scoped>
.sections-admin__filters form {
  display: grid;
  grid-template-columns: minmax(240px, 1.5fr) repeat(2, minmax(180px, 0.8fr)) auto;
  gap: var(--dv-space-3);
  align-items: end;
}

.sections-admin__list {
  display: grid;
}

.sections-admin__list article {
  display: grid;
  grid-template-columns: auto minmax(230px, 1fr) 70px 125px 120px auto;
  gap: var(--dv-space-4);
  align-items: center;
  min-height: 82px;
  padding: var(--dv-space-3) var(--dv-space-4);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.sections-admin__list article:last-child {
  border-bottom: 0;
}

.sections-admin__list article.child {
  margin-left: var(--dv-space-8);
  background: var(--dv-surface);
  border-left: 3px solid var(--dv-warning);
}

.sections-admin__identity {
  display: grid;
  gap: var(--dv-space-1);
}

.sections-admin__identity > span {
  color: var(--dv-accent);
  font-size: 0.6rem;
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.sections-admin__identity a {
  color: inherit;
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.sections-admin__identity small,
.sections-admin__list time,
.sections-admin__sort-order {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.sections-admin__actions {
  display: flex;
  gap: var(--dv-space-1);
  justify-content: end;
  white-space: nowrap;
}









@media (max-width: 1100px) {
  .sections-admin__list article {
    grid-template-columns: auto minmax(220px, 1fr) 110px auto;
  }

  .sections-admin__list article > span,
  .sections-admin__list time {
    display: none;
  }
}

@media (max-width: 780px) {
  .sections-admin__filters form {
    grid-template-columns: 1fr;
  }

  .sections-admin__list article {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .sections-admin__list article.child {
    margin-left: var(--dv-space-4);
  }

  .sections-admin__list article > :deep(.badge),
  .sections-admin__actions {
    grid-column: 2;
  }

  .sections-admin__actions {
    justify-content: start;
    flex-wrap: wrap;
  }
}

@media (max-width: 680px) {
  .sections-admin {
    width: min(100% - 24px, 1420px);
  }


}
</style>
