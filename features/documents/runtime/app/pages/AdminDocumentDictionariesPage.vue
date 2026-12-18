<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type { DocumentAdminReferences } from '@dosvit/contracts/documents'
import { useAsyncData } from 'nuxt/app'
import { reactive, ref } from 'vue'

import { useDocumentsClient } from '../../use-documents-client'

type DictionaryKind =
  | 'types'
  | 'businessStatuses'
  | 'categories'
  | 'tags'
  | 'keywords'
  | 'convocations'
  | 'sessions'
type DictionaryRow = {
  id: string
  title: string
  color: string | null
  sortOrder: number | null
  isActive: boolean | null
  convocationId: string | null
}

const client = useDocumentsClient()
const message = ref('')
const savingId = ref<string | null>(null)
const labels: Record<DictionaryKind, string> = {
  types: 'Типи документів',
  businessStatuses: 'Бізнес-статуси',
  categories: 'Категорії',
  tags: 'Теги',
  keywords: 'Ключові слова',
  convocations: 'Скликання',
  sessions: 'Сесії',
}
const kinds = Object.keys(labels) as DictionaryKind[]
const orderedKinds = new Set<DictionaryKind>([
  'types',
  'categories',
  'convocations',
  'sessions',
])
const coloredKinds = new Set<DictionaryKind>([
  'types',
  'businessStatuses',
  'tags',
])
const activeKinds = new Set<DictionaryKind>([
  'types',
  'businessStatuses',
  'categories',
  'tags',
])

const { data: references, error } = await useAsyncData(
  'documents-admin-dictionaries',
  () => client.admin.references({}),
)

const toRows = (
  values: DocumentAdminReferences,
): Record<DictionaryKind, DictionaryRow[]> => ({
  types: values.types.map((value) => ({
    ...value,
    convocationId: null,
  })),
  businessStatuses: values.businessStatuses.map((value) => ({
    ...value,
    sortOrder: null,
    convocationId: null,
  })),
  categories: values.categories.map((value) => ({
    ...value,
    color: null,
    convocationId: null,
  })),
  tags: values.tags.map((value) => ({
    ...value,
    sortOrder: null,
    convocationId: null,
  })),
  keywords: values.keywords.map((value) => ({
    ...value,
    color: null,
    sortOrder: null,
    isActive: null,
    convocationId: null,
  })),
  convocations: values.convocations.map((value) => ({
    ...value,
    color: null,
    isActive: null,
    convocationId: null,
  })),
  sessions: values.sessions.map((value) => ({
    id: value.id,
    title: value.title,
    color: null,
    sortOrder: value.sortOrder,
    isActive: null,
    convocationId: value.convocation?.id ?? null,
  })),
})

const rows = reactive<Record<DictionaryKind, DictionaryRow[]>>(
  references.value
    ? toRows(references.value)
    : {
        types: [],
        businessStatuses: [],
        categories: [],
        tags: [],
        keywords: [],
        convocations: [],
        sessions: [],
      },
)
const newRows = reactive<Record<DictionaryKind, DictionaryRow>>(
  Object.fromEntries(
    kinds.map((kind) => [
      kind,
      {
        id: '',
        title: '',
        color: coloredKinds.has(kind) ? '#de2329' : null,
        sortOrder: orderedKinds.has(kind) ? rows[kind].length * 10 : null,
        isActive: activeKinds.has(kind) ? true : null,
        convocationId: null,
      },
    ]),
  ) as Record<DictionaryKind, DictionaryRow>,
)
const savedRows = reactive<Record<DictionaryKind, DictionaryRow[]>>(
  references.value
    ? toRows(references.value)
    : (Object.fromEntries(kinds.map((kind) => [kind, []])) as unknown as Record<
        DictionaryKind,
        DictionaryRow[]
      >),
)
const editableSnapshot = ({ title, color, convocationId }: DictionaryRow) =>
  JSON.stringify({ title, color, convocationId })
const changedRowKeys = (): readonly string[] =>
  kinds.flatMap((kind) => {
    const saved = new Map(
      savedRows[kind].map((row) => [row.id, editableSnapshot(row)]),
    )
    return rows[kind]
      .filter((row) => editableSnapshot(row) !== saved.get(row.id))
      .map((row) => `${kind}:${row.id}`)
  })
const drafts = useUnsavedChangesRegistry()
drafts.register('document-dictionary-rows', changedRowKeys)
for (const kind of kinds) {
  drafts.register(`document-${kind}-create`, () => newRows[kind])
}

function replaceRow(kind: DictionaryKind, value: DictionaryRow): void {
  const index = rows[kind].findIndex((row) => row.id === value.id)
  if (index >= 0) rows[kind][index] = value
  else rows[kind].push(value)
}

function replaceSavedRow(kind: DictionaryKind, value: DictionaryRow): void {
  const index = savedRows[kind].findIndex((row) => row.id === value.id)
  if (index >= 0) savedRows[kind][index] = value
  else savedRows[kind].push(value)
}

function preserveEditableFields(
  server: DictionaryRow,
  current: DictionaryRow,
): DictionaryRow {
  return {
    ...server,
    title: current.title,
    color: current.color,
    convocationId: current.convocationId,
  }
}

function fromResult(kind: DictionaryKind, value: unknown): DictionaryRow {
  const record = value as {
    id: string
    title: string
    color?: string | null
    sortOrder?: number | null
    isActive?: boolean
    convocation?: { id: string } | null
  }
  return {
    id: record.id,
    title: record.title,
    color: record.color ?? null,
    sortOrder: record.sortOrder ?? null,
    isActive: record.isActive ?? null,
    convocationId:
      kind === 'sessions' ? (record.convocation?.id ?? null) : null,
  }
}

async function create(kind: DictionaryKind): Promise<void> {
  const row = newRows[kind]
  message.value = ''
  savingId.value = `new:${kind}`
  try {
    let result: unknown
    switch (kind) {
      case 'types':
        result = await client.admin.dictionaries.types.create({
          title: row.title,
          color: row.color,
          sortOrder: row.sortOrder ?? 0,
          isActive: row.isActive ?? true,
        })
        break
      case 'businessStatuses':
        result = await client.admin.dictionaries.businessStatuses.create({
          title: row.title,
          color: row.color,
          isActive: row.isActive ?? true,
        })
        break
      case 'categories':
        result = await client.admin.dictionaries.categories.create({
          title: row.title,
          sortOrder: row.sortOrder ?? 0,
          isActive: row.isActive ?? true,
        })
        break
      case 'tags':
        result = await client.admin.dictionaries.tags.create({
          title: row.title,
          color: row.color,
          isActive: row.isActive ?? true,
        })
        break
      case 'keywords':
        result = await client.admin.dictionaries.keywords.create({
          title: row.title,
        })
        break
      case 'convocations':
        result = await client.admin.dictionaries.convocations.create({
          title: row.title,
          sortOrder: row.sortOrder,
        })
        break
      case 'sessions':
        result = await client.admin.dictionaries.sessions.create({
          title: row.title,
          sortOrder: row.sortOrder,
          convocationId: row.convocationId,
        })
        break
    }
    const created = fromResult(kind, result)
    replaceRow(kind, created)
    replaceSavedRow(kind, created)
    row.title = ''
    drafts.markSaved(`document-${kind}-create`)
  } catch {
    message.value = 'Значення не створено. Перевірте назву та пов’язані поля.'
  } finally {
    savingId.value = null
  }
}

async function save(kind: DictionaryKind, row: DictionaryRow): Promise<void> {
  message.value = ''
  savingId.value = row.id
  try {
    let result: unknown
    switch (kind) {
      case 'types':
        result = await client.admin.dictionaries.types.update({
          id: row.id,
          title: row.title,
          color: row.color,
          sortOrder: row.sortOrder ?? 0,
          isActive: row.isActive ?? true,
        })
        break
      case 'businessStatuses':
        result = await client.admin.dictionaries.businessStatuses.update({
          id: row.id,
          title: row.title,
          color: row.color,
          isActive: row.isActive ?? true,
        })
        break
      case 'categories':
        result = await client.admin.dictionaries.categories.update({
          id: row.id,
          title: row.title,
          sortOrder: row.sortOrder ?? 0,
          isActive: row.isActive ?? true,
        })
        break
      case 'tags':
        result = await client.admin.dictionaries.tags.update({
          id: row.id,
          title: row.title,
          color: row.color,
          isActive: row.isActive ?? true,
        })
        break
      case 'keywords':
        result = await client.admin.dictionaries.keywords.update({
          id: row.id,
          title: row.title,
        })
        break
      case 'convocations':
        result = await client.admin.dictionaries.convocations.update({
          id: row.id,
          title: row.title,
          sortOrder: row.sortOrder,
        })
        break
      case 'sessions':
        result = await client.admin.dictionaries.sessions.update({
          id: row.id,
          title: row.title,
          sortOrder: row.sortOrder,
          convocationId: row.convocationId,
        })
        break
    }
    const saved = fromResult(kind, result)
    replaceRow(kind, saved)
    replaceSavedRow(kind, saved)
  } catch {
    message.value = 'Зміни не збережено. Назва має бути унікальною.'
  } finally {
    savingId.value = null
  }
}

async function toggle(kind: DictionaryKind, row: DictionaryRow): Promise<void> {
  if (row.isActive === null) return
  savingId.value = row.id
  try {
    const wasDirty = changedRowKeys().includes(`${kind}:${row.id}`)
    const input = { id: row.id, isActive: !row.isActive }
    const result =
      kind === 'types'
        ? await client.admin.dictionaries.types.setActive(input)
        : kind === 'businessStatuses'
          ? await client.admin.dictionaries.businessStatuses.setActive(input)
          : kind === 'categories'
            ? await client.admin.dictionaries.categories.setActive(input)
            : await client.admin.dictionaries.tags.setActive(input)
    const saved = fromResult(kind, result)
    replaceSavedRow(kind, saved)
    replaceRow(kind, wasDirty ? preserveEditableFields(saved, row) : saved)
  } catch {
    message.value = 'Стан довідника не змінено.'
  } finally {
    savingId.value = null
  }
}

async function move(
  kind: DictionaryKind,
  index: number,
  offset: number,
): Promise<void> {
  const target = index + offset
  if (target < 0 || target >= rows[kind].length) return
  const current = rows[kind][index]
  const other = rows[kind][target]
  if (!current || !other) return
  rows[kind].splice(index, 1, other)
  rows[kind].splice(target, 1, current)
  const ids = rows[kind].map((row) => row.id)
  try {
    const dirtyRows = new Map(
      rows[kind]
        .filter((row) => changedRowKeys().includes(`${kind}:${row.id}`))
        .map((row) => [row.id, row]),
    )
    const result =
      kind === 'types'
        ? await client.admin.dictionaries.types.reorder({ ids })
        : kind === 'categories'
          ? await client.admin.dictionaries.categories.reorder({ ids })
          : kind === 'convocations'
            ? await client.admin.dictionaries.convocations.reorder({ ids })
            : await client.admin.dictionaries.sessions.reorder({ ids })
    const saved = result.map((value) => fromResult(kind, value))
    savedRows[kind] = saved
    rows[kind] = saved.map((row) => {
      const dirty = dirtyRows.get(row.id)
      return dirty ? preserveEditableFields(row, dirty) : row
    })
  } catch {
    message.value = 'Порядок не змінено.'
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy dictionaries-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Документи / довідники</p><h1 class="dv-page-header__title">Класифікація й сесії</h1></div>
      <UButton to="/documents" color="neutral" variant="soft">Документи</UButton>
    </header>
    <UAlert v-if="error" color="error" title="Довідники не завантажено" />
    <UAlert v-if="message" color="error" title="Дію не виконано" :description="message" />

    <section v-for="kind in kinds" :key="kind">
      <UCard>
        <template #header><h2>{{ labels[kind] }}</h2></template>
        <div class="dictionary-grid" :style="{ '--dictionary-cells': 1 + Number(coloredKinds.has(kind)) + Number(kind === 'sessions') }">
          <form class="dictionary-row dictionary-new" @submit.prevent="create(kind)">
            <UInput v-model="newRows[kind].title" class="dictionary-title" required maxlength="200" placeholder="Нове значення" :aria-label="`Нова назва: ${labels[kind]}`" />
            <input
              v-if="coloredKinds.has(kind)"
              v-model="newRows[kind].color"
              class="dictionary-swatch"
              type="color"
              title="Колір нового значення"
              :aria-label="`Колір нового значення: ${labels[kind]}`"
            />
            <USelect
              v-if="kind === 'sessions'"
              v-model="newRows[kind].convocationId"
              class="dictionary-convocation"
              :items="[{ label: 'Без скликання', value: null }, ...rows.convocations.map((row) => ({ label: row.title, value: row.id }))]"
              value-key="value"
              aria-label="Скликання нової сесії"
            />
            <div class="dictionary-actions">
              <UButton type="submit" icon="i-lucide-plus" :loading="savingId === `new:${kind}`">Додати</UButton>
            </div>
          </form>
          <ul class="dictionary-list">
            <li v-for="(row, index) in rows[kind]" :key="row.id" class="dictionary-row">
              <UInput v-model="row.title" class="dictionary-title" maxlength="200" :aria-label="`Назва: ${row.title}`" />
              <!-- A native colour well: the kit input rendered it as a sliver
                   that read as an unlabelled "i" button. -->
              <input
                v-if="coloredKinds.has(kind)"
                class="dictionary-swatch"
                type="color"
                :value="row.color ?? '#000000'"
                :title="`Колір: ${row.color ?? 'не задано'}`"
                :aria-label="`Колір: ${row.title}`"
                @input="row.color = ($event.target as HTMLInputElement).value"
              />
              <USelect
                v-if="kind === 'sessions'"
                v-model="row.convocationId"
                class="dictionary-convocation"
                :items="[{ label: 'Без скликання', value: null }, ...rows.convocations.map((item) => ({ label: item.title, value: item.id }))]"
                value-key="value"
                :aria-label="`Скликання сесії: ${row.title}`"
              />
              <div class="dictionary-actions">
                <UButton size="sm" :loading="savingId === row.id" @click="save(kind, row)">Зберегти</UButton>
                <UButton v-if="activeKinds.has(kind)" size="sm" color="neutral" variant="soft" @click="toggle(kind, row)">{{ row.isActive ? 'Деактивувати' : 'Активувати' }}</UButton>
                <template v-if="orderedKinds.has(kind)">
                  <UButton aria-label="Перемістити значення вище" icon="i-lucide-arrow-up" size="sm" color="neutral" variant="ghost" :disabled="index === 0" @click="move(kind, index, -1)" />
                  <UButton aria-label="Перемістити значення нижче" icon="i-lucide-arrow-down" size="sm" color="neutral" variant="ghost" :disabled="index === rows[kind].length - 1" @click="move(kind, index, 1)" />
                </template>
              </div>
            </li>
          </ul>
        </div>
      </UCard>
    </section>
  </main>
</template>

<style scoped>
header { display: flex; gap: var(--dv-space-2); align-items: center; justify-content: space-between; }
header p, header h1, h2 { margin: 0; }
/*
 * The create form and every saved value share one column grid, so names,
 * colour wells, selects and actions line up down the card whatever the
 * width of each row's toggle label. On a phone each row wraps instead.
 */
.dictionary-grid { display: grid; grid-template-columns: minmax(0, 1fr) repeat(var(--dictionary-cells), auto); column-gap: var(--dv-space-2); }
.dictionary-grid > *, .dictionary-list > li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; }
.dictionary-new { margin-bottom: var(--dv-space-4); }
.dictionary-list { margin: 0; padding: 0; list-style: none; }
.dictionary-list > li { padding-block: var(--dv-space-2); border-top: var(--dv-border-width) solid var(--ui-border); }
.dictionary-title { min-width: 0; }
.dictionary-actions { display: flex; gap: var(--dv-space-1); align-items: center; }
.dictionary-new .dictionary-actions { justify-content: flex-end; }
.dictionary-swatch { flex: none; width: 2.25rem; height: 2rem; padding: 3px; background: var(--ui-bg); border: var(--dv-border-width) solid var(--ui-border-accented); border-radius: var(--ui-radius); cursor: pointer; }
.dictionary-swatch::-webkit-color-swatch-wrapper { padding: 0; }
.dictionary-swatch::-webkit-color-swatch { border: 0; border-radius: calc(var(--ui-radius) * 0.6); }
.dictionary-swatch::-moz-color-swatch { border: 0; border-radius: calc(var(--ui-radius) * 0.6); }
@media (max-width: 720px) {
  header { align-items: stretch; flex-direction: column; }
  .dictionary-grid, .dictionary-list { display: block; }
  .dictionary-row, .dictionary-list > li { display: flex; flex-wrap: wrap; gap: var(--dv-space-2); }
  .dictionary-title { flex: 1 1 100%; }
  .dictionary-convocation { flex: 1 1 10rem; }
  .dictionary-actions { flex-wrap: wrap; margin-left: auto; }
}
</style>
