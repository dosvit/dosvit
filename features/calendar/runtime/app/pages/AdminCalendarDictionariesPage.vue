<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type { CalendarDictionary } from '@dosvit/contracts/calendar'
import { useAsyncData } from 'nuxt/app'
import { ref } from 'vue'

import { useCalendarClient } from '../../use-calendar-client'

type DictionaryKind = 'types' | 'tags'
type NewDictionary = {
  slug: string
  label: string
  color: string
}

const client = useCalendarClient()
const { data, error, refresh } = await useAsyncData(
  'calendar-admin-dictionaries',
  async () => {
    const [types, tags] = await Promise.all([
      client.admin.types.list({}),
      client.admin.tags.list({}),
    ])
    return { types, tags }
  },
)

// Editable copies of the loaded rows. They have to be seeded from the first
// load here: `refreshDictionaries` only runs after a mutation, so starting
// them empty rendered no rows at all until something was saved.
const types = ref<CalendarDictionary[]>(
  (data.value?.types ?? []).map((item) => ({ ...item })),
)
const tags = ref<CalendarDictionary[]>(
  (data.value?.tags ?? []).map((item) => ({ ...item })),
)
const newType = ref<NewDictionary>({
  slug: '',
  label: '',
  color: '#DE2329',
})
const newTag = ref<NewDictionary>({
  slug: '',
  label: '',
  color: '#2589BD',
})
const savingKey = ref('')
const saveError = ref('')

const editableSnapshot = ({ slug, label, color }: CalendarDictionary) =>
  JSON.stringify({ slug, label, color })

const changedDictionaryKeys = (): readonly string[] =>
  (['types', 'tags'] as const).flatMap((kind) => {
    const saved = new Map(
      (data.value?.[kind] ?? []).map((item) => [
        item.id,
        editableSnapshot(item),
      ]),
    )
    return collection(kind)
      .filter((item) => editableSnapshot(item) !== saved.get(item.id))
      .map((item) => `${kind}:${item.id}`)
  })

const drafts = useUnsavedChangesRegistry()
drafts.register('calendar-dictionary-rows', changedDictionaryKeys)
drafts.register('calendar-type-create', newType)
drafts.register('calendar-tag-create', newTag)

async function refreshDictionaries(savedKey?: string): Promise<void> {
  const preserved = new Map(
    (['types', 'tags'] as const).flatMap((kind) =>
      collection(kind)
        .filter(
          (item) =>
            `${kind}:${item.id}` !== savedKey &&
            changedDictionaryKeys().includes(`${kind}:${item.id}`),
        )
        .map((item) => [`${kind}:${item.id}`, item] as const),
    ),
  )
  await refresh()
  types.value = (data.value?.types ?? []).map(
    (item) => preserved.get(`types:${item.id}`) ?? { ...item },
  )
  tags.value = (data.value?.tags ?? []).map(
    (item) => preserved.get(`tags:${item.id}`) ?? { ...item },
  )
}

function dictionaryClient(kind: DictionaryKind) {
  return kind === 'types' ? client.admin.types : client.admin.tags
}

function collection(kind: DictionaryKind): CalendarDictionary[] {
  return kind === 'types' ? types.value : tags.value
}

function newValue(kind: DictionaryKind): NewDictionary {
  return kind === 'types' ? newType.value : newTag.value
}

async function create(kind: DictionaryKind): Promise<void> {
  const value = newValue(kind)
  savingKey.value = `${kind}:new`
  saveError.value = ''
  try {
    await dictionaryClient(kind).create({
      slug: value.slug.trim(),
      label: value.label.trim(),
      color: value.color,
    })
    value.slug = ''
    value.label = ''
    drafts.markSaved(`calendar-${kind === 'types' ? 'type' : 'tag'}-create`)
    await refreshDictionaries()
  } catch {
    saveError.value =
      'Значення не створено. Перевірте унікальність slug, назву та колір #RRGGBB.'
  } finally {
    savingKey.value = ''
  }
}

async function save(kind: DictionaryKind, index: number): Promise<void> {
  const value = collection(kind)[index]
  if (!value) {
    return
  }
  savingKey.value = `${kind}:${value.id}`
  saveError.value = ''
  try {
    await dictionaryClient(kind).update({
      id: value.id,
      slug: value.slug,
      label: value.label,
      color: value.color,
    })
    await refreshDictionaries(`${kind}:${value.id}`)
  } catch {
    saveError.value =
      'Значення не збережено. Перевірте унікальність slug, назву та колір.'
  } finally {
    savingKey.value = ''
  }
}

async function toggle(kind: DictionaryKind, index: number): Promise<void> {
  const value = collection(kind)[index]
  if (!value) {
    return
  }
  savingKey.value = `${kind}:${value.id}`
  saveError.value = ''
  try {
    await dictionaryClient(kind).setActive({
      id: value.id,
      isActive: !value.isActive,
    })
    await refreshDictionaries()
  } catch {
    saveError.value = 'Стан значення не змінено.'
  } finally {
    savingKey.value = ''
  }
}

async function remove(kind: DictionaryKind, index: number): Promise<void> {
  const value = collection(kind)[index]
  if (
    !value ||
    !globalThis.confirm(
      `Видалити «${value.label}»? Значення, використане подіями, видалити неможливо.`,
    )
  ) {
    return
  }
  savingKey.value = `${kind}:${value.id}`
  saveError.value = ''
  try {
    await dictionaryClient(kind).remove({ id: value.id })
    await refreshDictionaries()
  } catch {
    saveError.value =
      'Значення не видалено. Спершу приберіть його з усіх подій або вимкніть.'
  } finally {
    savingKey.value = ''
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy calendar-dictionaries">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Календар / довідники</p>
        <h1 class="dv-page-header__title">Типи та теги</h1>
        <span class="dv-page-header__lead">
          Неактивні значення зберігаються в історичних подіях, але їх не можна
          призначити новим.
        </span>
      </div>
      <UButton to="/calendar" color="neutral" variant="ghost" leading-icon="i-lucide-arrow-left">
        До подій
      </UButton>
    </header>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Довідники недоступні"
      description="Не вдалося завантажити типи й теги календаря."
    />
    <UAlert
      v-if="saveError"
      color="error"
      variant="subtle"
      title="Зміни не збережено"
      :description="saveError"
    />

    <div v-if="!error" class="dv-grid calendar-dictionaries__grid">
      <UCard
        v-for="kind in (['types', 'tags'] as const)"
        :key="kind"
      >
        <template #header>
          <div class="dictionary-heading">
            <div>
              <span>{{ kind === 'types' ? '01' : '02' }}</span>
              <h2>{{ kind === 'types' ? 'Типи подій' : 'Теги' }}</h2>
            </div>
            <small>
              {{
                kind === 'types'
                  ? 'Кожна подія має рівно один тип.'
                  : 'Подія може мати кілька тегів.'
              }}
            </small>
          </div>
        </template>

        <form class="dictionary-create" @submit.prevent="create(kind)">
          <UFormField label="Slug">
            <UInput
              v-model="newValue(kind).slug"
              maxlength="300"
              placeholder="culture"
            />
          </UFormField>
          <UFormField label="Назва">
            <UInput
              v-model="newValue(kind).label"
              maxlength="100"
              placeholder="Культура"
            />
          </UFormField>
          <UFormField label="Колір">
            <UInput v-model="newValue(kind).color" maxlength="7" />
          </UFormField>
          <UButton type="submit" :loading="savingKey === `${kind}:new`">
            Додати
          </UButton>
        </form>

        <div class="dictionary-list">
          <article
            v-for="(value, index) in collection(kind)"
            :key="value.id"
            :class="{ inactive: !value.isActive }"
          >
            <span
              class="dictionary-color"
              :style="{ background: value.color }"
              aria-hidden="true"
            />
            <div class="dictionary-fields">
              <UInput v-model="value.slug" maxlength="300" aria-label="Slug" />
              <UInput v-model="value.label" maxlength="100" aria-label="Назва" />
              <UInput v-model="value.color" maxlength="7" aria-label="Колір" />
            </div>
            <div class="dictionary-actions">
              <UButton
                color="neutral"
                variant="soft"
                size="xs"
                :loading="savingKey === `${kind}:${value.id}`"
                @click="save(kind, index)"
              >
                Зберегти
              </UButton>
              <UButton
                :color="value.isActive ? 'warning' : 'success'"
                variant="ghost"
                size="xs"
                :loading="savingKey === `${kind}:${value.id}`"
                @click="toggle(kind, index)"
              >
                {{ value.isActive ? 'Вимкнути' : 'Увімкнути' }}
              </UButton>
              <UButton
                color="error"
                variant="ghost"
                size="xs"
                :loading="savingKey === `${kind}:${value.id}`"
                @click="remove(kind, index)"
              >
                Видалити
              </UButton>
            </div>
          </article>
        </div>
      </UCard>
    </div>
  </main>
</template>

<style scoped>


/* Side by side only when each card still has room for a full slug; at a
   laptop width the two cards stack instead of truncating every field. */
.calendar-dictionaries__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 34rem), 1fr));
  gap: var(--dv-space-4);
}

.dictionary-heading {
  display: flex;
  gap: var(--dv-space-4);
  align-items: flex-start;
  justify-content: space-between;
}

.dictionary-heading > div {
  display: flex;
  gap: var(--dv-space-2);
  align-items: baseline;
}

.dictionary-heading span {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.dictionary-heading h2,
.dictionary-heading small {
  margin: 0;
}

.dictionary-heading h2 {
  font-size: var(--dv-text-xl);
}

.dictionary-heading small {
  max-width: 190px;
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
  line-height: var(--dv-leading-snug);
}

.dictionary-create {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 7rem auto;
  gap: var(--dv-space-2);
  align-items: end;
  margin-bottom: var(--dv-space-5);
}

.dictionary-list {
  display: grid;
  gap: var(--dv-space-2);
}

.dictionary-list article {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr) auto;
  gap: var(--dv-space-2) var(--dv-space-3);
  align-items: center;
  padding: var(--dv-space-3);
  background: var(--ui-bg-muted);
}

.dictionary-list article.inactive {
  opacity: 0.62;
}

.dictionary-color {
  width: 10px;
  height: 2rem;
}

.dictionary-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 7rem;
  gap: var(--dv-space-2);
}

.dictionary-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
  justify-content: flex-end;
}

@media (max-width: 680px) {
  .dictionary-create,
  .dictionary-fields {
    grid-template-columns: minmax(0, 1fr);
  }

  .dictionary-list article {
    grid-template-columns: 10px minmax(0, 1fr);
    align-items: start;
  }

  .dictionary-actions {
    grid-column: 2;
  }
}
</style>
