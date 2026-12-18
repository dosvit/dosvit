<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type {
  DocumentAdminReferences,
  DocumentBulkPreview,
  DocumentBulkPreviewRow,
  DocumentBulkStatus,
  DocumentWrite,
} from '@dosvit/contracts/documents'
import {
  maximumStoredObjectUploadBytes,
  type ReadyStoredObject,
  storedObjectUploadMediaTypes,
} from '@dosvit/contracts/stored-objects'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { useDocumentsClient } from '../../use-documents-client'

type ResolvedRow = {
  readonly row: DocumentBulkPreviewRow
  readonly sessionId: string | null
  readonly convocationId: string | null
  readonly errors: readonly string[]
}

const fileForms = {
  one: 'файл',
  few: 'файли',
  many: 'файлів',
} as const
const totalFileForms = {
  one: 'файлу',
  few: 'файлів',
  many: 'файлів',
} as const

const client = useDocumentsClient()
const template = ref('{number} - {title} - {day}.{month}.{year}')
const files = ref<File[]>([])
const preview = ref<DocumentBulkPreview | null>(null)
const previewing = ref(false)
const starting = ref(false)
const refreshingStatus = ref(false)
const operationError = ref('')
const uploadProgress = ref(0)
const uploadedObjects = ref<(ReadyStoredObject | null)[]>([])
const status = ref<DocumentBulkStatus | null>(null)
const idempotencyKey = ref('')

const { data: references, error: referencesError } =
  await useAsyncData<DocumentAdminReferences>(
    'documents-admin-bulk-references',
    () => client.admin.references({}),
  )

const typeId = ref(
  references.value?.types.find((item) => item.isActive)?.id ?? '',
)
const businessStatusId = ref(
  references.value?.businessStatuses.find((item) => item.isActive)?.id ?? '',
)
const categoryId = ref('none')
const tagIds = ref<string[]>([])
const defaultPublicationDate = ref(new Date().toISOString().slice(0, 10))
const uploadAccept = storedObjectUploadMediaTypes.join(',')
const supportedMediaTypes = new Set<string>(storedObjectUploadMediaTypes)
const { markSaved } = useUnsavedChanges(() => ({
  template: template.value,
  files: files.value.map(({ name, size, type, lastModified }) => ({
    name,
    size,
    type,
    lastModified,
  })),
  typeId: typeId.value,
  businessStatusId: businessStatusId.value,
  categoryId: categoryId.value,
  tagIds: tagIds.value,
  defaultPublicationDate: defaultPublicationDate.value,
}))
markSaved()

const typeOptions = computed(() =>
  (references.value?.types ?? [])
    .filter((item) => item.isActive)
    .map((item) => ({ label: item.title, value: item.id })),
)
const statusOptions = computed(() =>
  (references.value?.businessStatuses ?? [])
    .filter((item) => item.isActive)
    .map((item) => ({ label: item.title, value: item.id })),
)
const categoryOptions = computed(() => [
  { label: 'Без категорії', value: 'none' },
  ...(references.value?.categories ?? [])
    .filter((item) => item.isActive)
    .map((item) => ({ label: item.title, value: item.id })),
])
const tagOptions = computed(() =>
  (references.value?.tags ?? [])
    .filter((item) => item.isActive)
    .map((item) => ({ label: item.title, value: item.id })),
)

const normalizeDictionaryToken = (value: string): string =>
  value
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase('uk-UA')
    .replace(/\s+/gu, ' ')

const firstOrdinalToken = (value: string): string | null =>
  normalizeDictionaryToken(value).match(/(?:\d+|[ivxlcdm]+)/iu)?.[0] ?? null

const findReference = <
  Value extends { readonly id: string; readonly title: string },
>(
  values: readonly Value[],
  parsed: string,
): Value | null => {
  const token = normalizeDictionaryToken(parsed)
  return (
    values.find((value) => normalizeDictionaryToken(value.title) === token) ??
    values.find((value) => firstOrdinalToken(value.title) === token) ??
    null
  )
}

const resolveRow = (row: DocumentBulkPreviewRow): ResolvedRow => {
  const errors = [...row.errors]
  const session = row.session
    ? findReference(references.value?.sessions ?? [], row.session)
    : null
  const parsedConvocation = row.convocation
    ? findReference(references.value?.convocations ?? [], row.convocation)
    : null

  if (row.session && !session) {
    errors.push(`Сесію «${row.session}» не знайдено у довіднику.`)
  }
  if (row.convocation && !parsedConvocation) {
    errors.push(`Скликання «${row.convocation}» не знайдено у довіднику.`)
  }
  if (
    session?.convocation &&
    parsedConvocation &&
    session.convocation.id !== parsedConvocation.id
  ) {
    errors.push('Сесія належить іншому скликанню.')
  }

  return {
    row,
    sessionId: session?.id ?? null,
    convocationId: parsedConvocation?.id ?? session?.convocation?.id ?? null,
    errors,
  }
}

const resolvedRows = computed(() =>
  (preview.value?.rows ?? []).map((row) => resolveRow(row)),
)
const previewValid = computed(
  () =>
    Boolean(typeId.value) &&
    Boolean(businessStatusId.value) &&
    Boolean(defaultPublicationDate.value) &&
    resolvedRows.value.length > 0 &&
    resolvedRows.value.every((row) => row.errors.length === 0),
)
const canStart = computed(
  () => previewValid.value && status.value === null && !starting.value,
)

function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1_024) {
    return `${sizeBytes} Б`
  }
  if (sizeBytes < 1_024 * 1_024) {
    return `${(sizeBytes / 1_024).toFixed(1)} КБ`
  }
  return `${(sizeBytes / (1_024 * 1_024)).toFixed(1)} МБ`
}

function fileTitle(fileName: string): string {
  const extensionIndex = fileName.lastIndexOf('.')
  return (
    extensionIndex > 0 ? fileName.slice(0, extensionIndex) : fileName
  ).trim()
}

function validateFiles(selected: readonly File[]): string | null {
  if (selected.length < 1 || selected.length > 200) {
    return 'Оберіть від одного до 200 файлів.'
  }
  for (const file of selected) {
    const mediaType = file.type.split(';', 1)[0]?.trim().toLowerCase()
    if (!mediaType || !supportedMediaTypes.has(mediaType)) {
      return `Тип файла «${file.name}» не підтримується.`
    }
    if (file.size < 1 || file.size > maximumStoredObjectUploadBytes) {
      return `Файл «${file.name}» має перевищений розмір. Межа — ${formatFileSize(maximumStoredObjectUploadBytes)}.`
    }
  }
  return null
}

function selectFiles(event: Event): void {
  const input = event.target as HTMLInputElement
  const selected = Array.from(input.files ?? [])
  operationError.value = validateFiles(selected) ?? ''
  files.value = operationError.value ? [] : selected
  preview.value = null
  status.value = null
  uploadProgress.value = 0
  uploadedObjects.value = selected.map(() => null)
  idempotencyKey.value = ''
}

async function previewFiles(): Promise<void> {
  operationError.value = validateFiles(files.value) ?? ''
  if (operationError.value) {
    return
  }
  previewing.value = true
  try {
    preview.value = await client.admin.bulk.preview({
      template: template.value,
      fileNames: files.value.map((file) => file.name),
    })
  } catch {
    operationError.value =
      'Не вдалося розібрати назви. Перевірте шаблон і повторіть.'
  } finally {
    previewing.value = false
  }
}

function buildDocument(
  resolved: ResolvedRow,
  object: ReadyStoredObject,
): DocumentWrite {
  return {
    number: resolved.row.number,
    title: resolved.row.title ?? fileTitle(resolved.row.fileName),
    typeId: typeId.value,
    businessStatusId: businessStatusId.value,
    categoryId: categoryId.value === 'none' ? null : categoryId.value,
    tagIds: [...tagIds.value],
    keywordIds: [],
    sessionId: resolved.sessionId,
    convocationId: resolved.convocationId,
    responsibleUnitId: null,
    publicationDate:
      resolved.row.publicationDate ?? defaultPublicationDate.value,
    acceptedOn: null,
    expiresOn: null,
    files: [
      {
        objectId: object.id,
        role: 'main',
        title: object.originalName,
        sortOrder: 0,
      },
    ],
    relatedDocumentIds: [],
  }
}

async function startBulk(): Promise<void> {
  operationError.value = ''
  if (!canStart.value) {
    operationError.value =
      'Заповніть спільні поля та усуньте всі помилки попереднього перегляду.'
    return
  }
  starting.value = true
  try {
    const objects = [...uploadedObjects.value]
    for (const [position, file] of files.value.entries()) {
      if (!objects[position]) {
        objects[position] = await client.uploadFile(file)
        uploadedObjects.value = [...objects]
      }
      uploadProgress.value = position + 1
    }
    const documents = resolvedRows.value.map((row, position) => {
      const object = objects[position]
      if (!object) {
        throw new Error('Uploaded object is missing.')
      }
      return buildDocument(row, object)
    })
    idempotencyKey.value ||= `documents-bulk:${globalThis.crypto.randomUUID()}`
    status.value = await client.admin.bulk.start({
      idempotencyKey: idempotencyKey.value,
      documents,
    })
    markSaved()
  } catch {
    operationError.value =
      'Масовий імпорт не запущено. Готові завантаження збережено для повторної спроби.'
  } finally {
    starting.value = false
  }
}

async function refreshStatus(): Promise<void> {
  if (!status.value || refreshingStatus.value) {
    return
  }
  refreshingStatus.value = true
  try {
    status.value = await client.admin.bulk.status({ id: status.value.id })
  } catch {
    operationError.value = 'Не вдалося оновити стан імпорту.'
  } finally {
    refreshingStatus.value = false
  }
}

const runStateLabel: Record<DocumentBulkStatus['state'], string> = {
  queued: 'У черзі',
  running: 'Виконується',
  completed: 'Завершено',
  'completed-with-errors': 'Завершено з помилками',
}
const rowStateLabel: Record<
  DocumentBulkStatus['rows'][number]['state'],
  string
> = {
  waiting: 'Очікує',
  creating: 'Створюється',
  succeeded: 'Створено',
  failed: 'Помилка',
}

let statusTimer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  statusTimer = setInterval(() => {
    if (status.value?.state === 'queued' || status.value?.state === 'running') {
      void refreshStatus()
    }
  }, 2_000)
})
onBeforeUnmount(() => {
  if (statusTimer) {
    clearInterval(statusTimer)
  }
})
</script>

<template>
  <main class="documents-bulk">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Документи / адміністрування</p>
        <h1 class="dv-page-header__title">Масовий імпорт</h1>
        <span class="dv-page-header__lead">Перевірте метадані з назв файлів до створення документів.</span>
      </div>
      <UButton to="/documents" color="neutral" variant="soft">
        До документів
      </UButton>
    </header>

    <UAlert
      v-if="referencesError"
      color="error"
      title="Довідники недоступні"
      description="Без довідників масовий імпорт неможливий."
    />
    <UAlert
      v-if="operationError"
      color="error"
      variant="subtle"
      title="Дію не виконано"
      :description="operationError"
    />

    <UCard>
      <template #header><h2>1. Файли та шаблон</h2></template>
      <div class="documents-bulk__form-grid">
        <UFormField label="Файли" required>
          <input
            type="file"
            multiple
            :accept="uploadAccept"
            :disabled="starting"
            aria-label="Файли масового імпорту"
            @change="selectFiles"
          />
          <template #hint>До 200 файлів, кожен не більше 10 МБ.</template>
        </UFormField>
        <UFormField label="Шаблон назви" required>
          <UInput v-model="template" maxlength="300" />
          <template #hint>
            Змінні: {number}, {title}, {session}, {convocation}, {day},
            {month}, {year}. Розширення файла не додавайте.
          </template>
        </UFormField>
      </div>
      <div class="dv-actions documents-bulk__actions">
        <UButton
          :disabled="files.length === 0"
          :loading="previewing"
          @click="previewFiles"
        >
          Перевірити {{ files.length || '' }}
          {{ ukrainianPlural(files.length, fileForms) }}
        </UButton>
      </div>
    </UCard>

    <UCard v-if="preview">
      <template #header><h2>2. Спільні поля</h2></template>
      <div class="documents-bulk__form-grid documents-bulk__form-grid--four">
        <UFormField label="Тип" required>
          <USelect v-model="typeId" :items="typeOptions" value-key="value" />
        </UFormField>
        <UFormField label="Статус" required>
          <USelect
            v-model="businessStatusId"
            :items="statusOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Категорія">
          <USelect
            v-model="categoryId"
            :items="categoryOptions"
            value-key="value"
          />
        </UFormField>
        <UFormField label="Дата, якщо її немає у назві" required>
          <UInput v-model="defaultPublicationDate" type="date" />
        </UFormField>
        <UFormField class="documents-bulk__wide" label="Теги">
          <USelect
            v-model="tagIds"
            multiple
            :items="tagOptions"
            value-key="value"
          />
        </UFormField>
      </div>
    </UCard>

    <UCard v-if="preview">
      <template #header>
        <div class="documents-bulk__card-header">
          <h2>3. Попередній перегляд</h2>
          <UBadge :color="previewValid ? 'success' : 'error'" variant="subtle">
            {{ previewValid ? 'Готово до імпорту' : 'Потрібні виправлення' }}
          </UBadge>
        </div>
      </template>
      <div class="dv-table-scroll documents-bulk__table-scroll">
        <table>
          <thead>
            <tr>
              <th>Файл</th>
              <th>Номер / назва</th>
              <th>Сесія / скликання</th>
              <th>Дата</th>
              <th>Перевірка</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="resolved in resolvedRows" :key="resolved.row.position">
              <td>{{ resolved.row.fileName }}</td>
              <td>
                <b>{{ resolved.row.number ?? 'Без номера' }}</b>
                <small>{{ resolved.row.title ?? fileTitle(resolved.row.fileName) }}</small>
              </td>
              <td>
                {{ resolved.row.session ?? '—' }}
                <small>{{ resolved.row.convocation ?? '—' }}</small>
              </td>
              <td>{{ resolved.row.publicationDate ?? defaultPublicationDate }}</td>
              <td>
                <span v-if="resolved.errors.length === 0">Готово</span>
                <ul v-else>
                  <li v-for="message in resolved.errors" :key="message">
                    {{ message }}
                  </li>
                </ul>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="dv-actions documents-bulk__actions">
        <UButton :disabled="!canStart" :loading="starting" @click="startBulk">
          Запустити імпорт
        </UButton>
        <span v-if="starting">
          Завантажено {{ uploadProgress }} з {{ files.length }}
          {{ ukrainianPlural(files.length, totalFileForms) }}
        </span>
      </div>
    </UCard>

    <UCard v-if="status">
      <template #header>
        <div class="documents-bulk__card-header">
          <div>
            <h2>Стан імпорту</h2>
          </div>
          <UButton
            color="neutral"
            variant="soft"
            :loading="refreshingStatus"
            @click="refreshStatus"
          >
            Оновити
          </UButton>
        </div>
      </template>
      <p>
        <b>{{ runStateLabel[status.state] }}</b>
        · створено {{ status.succeeded }} · помилок {{ status.failed }} · очікує
        {{ status.waiting }}
      </p>
      <ul class="documents-bulk__run-rows">
        <li v-for="row in status.rows" :key="row.position">
          <span>{{ row.title }}</span>
          <b>{{ rowStateLabel[row.state] }}</b>
          <small v-if="row.error">{{ row.error }}</small>
          <NuxtLink v-if="row.documentId" :to="`/documents/${row.documentId}`">
            Відкрити
          </NuxtLink>
        </li>
      </ul>
    </UCard>
  </main>
</template>

<style scoped>
.documents-bulk {
  display: grid;
  gap: var(--dv-space-5);
}

.documents-bulk > header,
.documents-bulk__card-header,
.documents-bulk__actions {
  display: flex;
  gap: var(--dv-space-4);
  justify-content: space-between;
  align-items: center;
}

.documents-bulk header p {
  margin: 0 0 var(--dv-space-2);
  color: var(--ui-primary);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.documents-bulk h1,
.documents-bulk h2,
.documents-bulk p {
  margin: 0;
}

.documents-bulk h1 {
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.documents-bulk header span,
.documents-bulk small {
  color: var(--ui-text-muted);
}

.documents-bulk__form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--dv-space-4);
}

.documents-bulk__form-grid--four {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.documents-bulk__wide {
  grid-column: 1 / -1;
}

.documents-bulk__actions {
  justify-content: start;
  margin-top: var(--dv-space-4);
}

.documents-bulk__table-scroll {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: var(--dv-space-3);
  border-bottom: var(--dv-border-width) solid var(--ui-border);
  text-align: left;
  vertical-align: top;
}

th {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
  text-transform: uppercase;
}

td small {
  display: block;
  margin-top: var(--dv-space-1);
}

td ul {
  margin: 0;
  padding-left: var(--dv-space-4);
  color: var(--ui-error);
}

.documents-bulk__run-rows {
  display: grid;
  gap: var(--dv-space-2);
  padding: 0;
  list-style: none;
}

.documents-bulk__run-rows li {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) auto auto;
  gap: var(--dv-space-3);
  align-items: center;
  padding: var(--dv-space-2) 0;
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

.documents-bulk__run-rows small {
  grid-column: 1 / -1;
}

@media (max-width: 900px) {
  .documents-bulk__form-grid,
  .documents-bulk__form-grid--four {
    grid-template-columns: 1fr;
  }

  .documents-bulk > header {
    align-items: start;
    flex-direction: column;
  }
}
</style>
