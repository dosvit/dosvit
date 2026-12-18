<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type { PublicDiscussionCategory } from '@dosvit/contracts/public-discussions'
import { useAsyncData, useHead } from 'nuxt/app'
import { reactive, ref } from 'vue'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionsAdminNav from '../components/PublicDiscussionsAdminNav.vue'

type DictionaryKind = 'categories' | 'types' | 'tags'
type EditableDictionary = Omit<PublicDiscussionCategory, 'color'> & {
  color: string
}

const client = usePublicDiscussionsClient()
const { data, error, refresh } = await useAsyncData(
  'public-discussions-admin-dictionaries',
  async () => {
    const [categories, types, tags] = await Promise.all([
      client.admin.categories.list({ includeInactive: true }),
      client.admin.types.list({ includeInactive: true }),
      client.admin.tags.list({ includeInactive: true }),
    ])
    return { categories, types, tags }
  },
)

const values = reactive<Record<DictionaryKind, EditableDictionary[]>>({
  categories: [],
  types: [],
  tags: [],
})
const drafts = reactive<
  Record<DictionaryKind, { name: string; color: string }>
>({
  categories: { name: '', color: '#e55136' },
  types: { name: '', color: '#2589bd' },
  tags: { name: '', color: '#7a5db5' },
})
const busyKey = ref('')
const saveError = ref('')

const dictionaryKinds = ['categories', 'types', 'tags'] as const
for (const kind of dictionaryKinds) {
  values[kind] = (data.value?.[kind] ?? []).map((item) => ({
    ...item,
    color: item.color ?? '#7b878c',
  }))
}

const changedRowKeys = (): readonly string[] =>
  dictionaryKinds.flatMap((kind) => {
    const saved = new Map(
      (data.value?.[kind] ?? []).map((item) => [item.id, item]),
    )
    return values[kind]
      .filter((item) => {
        const original = saved.get(item.id)
        return (
          !original ||
          item.name !== original.name ||
          item.color !== (original.color ?? '#7b878c')
        )
      })
      .map((item) => `${kind}:${item.id}`)
  })

const unsaved = useUnsavedChangesRegistry()
unsaved.register('discussion-dictionary-rows', changedRowKeys)
for (const kind of dictionaryKinds) {
  unsaved.register(`discussion-${kind}-create`, () => drafts[kind])
}

async function refreshDictionaries(savedKey?: string): Promise<void> {
  const dirtyKeys = new Set(changedRowKeys())
  const preserved = new Map(
    dictionaryKinds.flatMap((kind) =>
      values[kind]
        .filter(
          (item) =>
            `${kind}:${item.id}` !== savedKey &&
            dirtyKeys.has(`${kind}:${item.id}`),
        )
        .map((item) => [`${kind}:${item.id}`, item] as const),
    ),
  )
  await refresh()
  for (const kind of dictionaryKinds) {
    values[kind] = (data.value?.[kind] ?? []).map(
      (item) =>
        preserved.get(`${kind}:${item.id}`) ?? {
          ...item,
          color: item.color ?? '#7b878c',
        },
    )
  }
}

const labels: Record<DictionaryKind, { title: string; description: string }> = {
  categories: {
    title: 'Категорії',
    description: 'Тематичний напрям матеріалу.',
  },
  types: {
    title: 'Типи матеріалів',
    description: 'Формат рішення, проєкту чи ініціативи.',
  },
  tags: {
    title: 'Теги',
    description: 'Додаткові позначки для навігації.',
  },
}

function dictionaryClient(kind: DictionaryKind) {
  if (kind === 'categories') return client.admin.categories
  if (kind === 'types') return client.admin.types
  return client.admin.tags
}

async function create(kind: DictionaryKind): Promise<void> {
  const draft = drafts[kind]
  if (!draft.name.trim()) return
  busyKey.value = `${kind}:new`
  saveError.value = ''
  try {
    await dictionaryClient(kind).create({
      name: draft.name.trim(),
      color: draft.color || null,
    })
    draft.name = ''
    unsaved.markSaved(`discussion-${kind}-create`)
    await refreshDictionaries()
  } catch {
    saveError.value =
      'Значення не створено. Перевірте назву, колір і унікальність.'
  } finally {
    busyKey.value = ''
  }
}

async function update(
  kind: DictionaryKind,
  item: EditableDictionary,
): Promise<void> {
  busyKey.value = `${kind}:${item.id}`
  saveError.value = ''
  try {
    await dictionaryClient(kind).update({
      id: item.id,
      expectedRevision: item.revision,
      name: item.name.trim(),
      color: item.color || null,
    })
    await refreshDictionaries(`${kind}:${item.id}`)
  } catch {
    saveError.value =
      'Зміни не збережено. Оновіть сторінку, якщо значення редагували паралельно.'
  } finally {
    busyKey.value = ''
  }
}

async function toggle(
  kind: DictionaryKind,
  item: EditableDictionary,
): Promise<void> {
  busyKey.value = `${kind}:${item.id}`
  saveError.value = ''
  try {
    const rpc = dictionaryClient(kind)
    const input = { id: item.id, expectedRevision: item.revision }
    if (item.isActive) await rpc.deactivate(input)
    else await rpc.reactivate(input)
    await refreshDictionaries()
  } catch {
    saveError.value = item.isActive
      ? 'Значення не вимкнено. Воно може використовуватися активним матеріалом.'
      : 'Значення не увімкнено.'
  } finally {
    busyKey.value = ''
  }
}

useHead({ title: 'Довідники · Громадські обговорення' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy discussion-dictionaries">
    <header class="dv-page-header">
      <div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Налаштування</p><h1 class="dv-page-header__title">Довідники</h1></div>
      <NuxtLink to="/public-discussions">
        <UIcon name="i-lucide-arrow-left" aria-hidden="true" />
        До матеріалів
      </NuxtLink>
    </header>
    <PublicDiscussionsAdminNav />

    <p class="dv-hint discussion-dictionaries__hint">
      Неактивні значення залишаються в історичних матеріалах, але їх не можна
      обрати для нового обговорення.
    </p>
    <p v-if="error" class="dv-notice" role="alert">
      Довідники не завантажено. Перевірте права доступу.
    </p>
    <p v-if="saveError" class="dv-notice" role="alert">{{ saveError }}</p>

    <section v-if="!error" class="dv-grid discussion-dictionaries__grid">
      <article v-for="(kind, index) in (['categories', 'types', 'tags'] as const)" :key="kind">
        <header>
          <span>0{{ index + 1 }}</span>
          <div><h2>{{ labels[kind].title }}</h2><p>{{ labels[kind].description }}</p></div>
        </header>

        <form class="dictionary-create" @submit.prevent="create(kind)">
          <label><span>Нове значення</span><input v-model="drafts[kind].name" required maxlength="200" placeholder="Назва" /></label>
          <label><span>Колір</span><input v-model="drafts[kind].color" type="color" /></label>
          <button type="submit" :disabled="busyKey === `${kind}:new`">Додати</button>
        </form>

        <div class="dictionary-list">
          <form
            v-for="item in values[kind]"
            :key="item.id"
            :class="{ inactive: !item.isActive }"
            @submit.prevent="update(kind, item)"
          >
            <input v-model="item.color" type="color" :aria-label="`Колір: ${item.name}`" />
            <input v-model="item.name" maxlength="200" :aria-label="`Назва у довіднику ${labels[kind].title}`" />
            <span>{{ item.isActive ? 'Активне' : 'Вимкнене' }}</span>
            <button type="submit" :disabled="busyKey === `${kind}:${item.id}`">Зберегти</button>
            <button type="button" :disabled="busyKey === `${kind}:${item.id}`" @click="toggle(kind, item)">
              {{ item.isActive ? 'Вимкнути' : 'Увімкнути' }}
            </button>
          </form>
          <p v-if="!values[kind].length">Значень ще немає.</p>
        </div>
      </article>
    </section>
  </main>
</template>

<style scoped>

.discussion-dictionaries > header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.discussion-dictionaries > header a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.discussion-dictionaries__hint {
  margin: 0;
  padding: var(--dv-space-4);
  border-left: 4px solid var(--dv-accent);
  background: var(--dv-warning-soft);
}



/*
 * One dictionary per row. In three columns each card was under 300px, so the
 * name inputs were truncated and every row's controls stacked into a column.
 */
.discussion-dictionaries__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--dv-space-4);
}

.discussion-dictionaries__grid > article {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-5);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 1rem;
  background: var(--dv-surface);
}

.discussion-dictionaries__grid article > header {
  display: flex;
  gap: var(--dv-space-3);
}

.discussion-dictionaries__grid article > header > span {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
}

.discussion-dictionaries h2,
.discussion-dictionaries__grid article header p {
  margin: 0;
}

.discussion-dictionaries h2 {
  color: var(--dv-text);
}

.discussion-dictionaries__grid article header p {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.dictionary-create,
.dictionary-list form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: var(--dv-space-2);
  align-items: end;
  padding: var(--dv-space-3);
  border-radius: 0.7rem;
  background: var(--dv-info-soft);
}

.dictionary-create label {
  display: grid;
  gap: var(--dv-space-1);
}

.dictionary-create label > span {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.dictionary-create input,
.dictionary-list input {
  min-height: 2.5rem;
  min-width: 0;
  padding: var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.5rem;
  background: var(--dv-surface);
  font: inherit;
}

.dictionary-create input[type='color'],
.dictionary-list input[type='color'] {
  width: 3rem;
  padding: var(--dv-space-1);
}

.dictionary-create button,
.dictionary-list button {
  min-height: 2.5rem;
  padding: var(--dv-space-2) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0.5rem;
  color: var(--dv-text);
  background: var(--dv-surface);
  font: inherit;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.dictionary-create button {
  border-color: var(--dv-text);
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
}

.dictionary-list {
  display: grid;
  gap: var(--dv-space-2);
}

/* Colour, name, state, then the two actions grouped at the end. */
.dictionary-list form {
  grid-template-columns: auto minmax(0, 1fr) 6rem auto auto;
  align-items: center;
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
}

.dictionary-list form > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.dictionary-list form.inactive {
  background: var(--dv-surface-sunken);
  box-shadow: inset 3px 0 var(--dv-text-muted);
}

@media (max-width: 40rem) {
  .dictionary-list form {
    display: flex;
    flex-wrap: wrap;
  }

  .dictionary-list form > input:not([type='color']) {
    flex: 1 1 10rem;
  }

  .dictionary-list form > span {
    flex-basis: 100%;
  }
}
</style>
