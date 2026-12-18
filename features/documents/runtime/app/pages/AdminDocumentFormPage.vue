<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  type DocumentFileRelationWrite,
  type DocumentWrite,
  documentWriteSchema,
} from '@dosvit/contracts/documents'
import {
  maximumStoredObjectUploadBytes,
  type ReadyStoredObject,
  storedObjectUploadMediaTypes,
} from '@dosvit/contracts/stored-objects'
import { navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'

import {
  attachUploadedDocumentFile,
  createEmptyDocument,
  documentDetailToWrite,
} from '../../document-form'
import { useDocumentsClient } from '../../use-documents-client'

const route = useRoute()
const client = useDocumentsClient()
const documentId =
  typeof route.params.documentId === 'string' ? route.params.documentId : null
const isCreating = documentId === null

const { data: initialData, error: loadError } = await useAsyncData(
  `documents-admin-form:${documentId ?? 'new'}`,
  async () => {
    const [references, relatedCandidates, responsibleUnits, document] =
      await Promise.all([
        client.admin.references({}),
        client.references.search({ search: '', limit: 100 }),
        client.responsibleUnits.references({}).catch(() => []),
        documentId
          ? client.admin.get({ id: documentId })
          : Promise.resolve(null),
      ])
    return { references, relatedCandidates, responsibleUnits, document }
  },
)

const draft = ref<DocumentWrite>(
  initialData.value?.document
    ? documentDetailToWrite(initialData.value.document)
    : createEmptyDocument(),
)
const validationMessages = ref<string[]>([])
const saveError = ref('')
const saving = ref(false)
const readonlyMode =
  initialData.value?.document?.state !== 'draft' && !isCreating
const uploadInput = ref<HTMLInputElement | null>(null)
const selectedUpload = ref<File | null>(null)
const uploadRole = ref<DocumentFileRelationWrite['role']>(
  draft.value.files.some((file) => file.role === 'main')
    ? 'attachment'
    : 'main',
)
const uploading = ref(false)
const uploadError = ref('')
const uploadNotice = ref('')

/*
 * Detaching is a draft edit like any other: saving the draft writes its file
 * set as a whole, so whatever is no longer listed here is detached then, and
 * leaving without saving keeps it.
 */
function removeFile(fileIndex: number): void {
  const [removed] = draft.value.files.splice(fileIndex, 1)
  if (!removed) {
    return
  }
  if (removed.role === 'main') {
    uploadRole.value = 'main'
  }
  uploadError.value = ''
  uploadNotice.value = `«${fileDisplayName(removed)}» прибрано. Збережіть чернетку, щоб зміна набула чинності.`
}
const uploadedObjects = ref<Record<string, ReadyStoredObject>>({})
const uploadAccept = storedObjectUploadMediaTypes.join(',')
const supportedUploadMediaTypes = new Set<string>(storedObjectUploadMediaTypes)
const uploadRoleOptions = [
  { label: 'Основний файл', value: 'main' },
  { label: 'Додаток', value: 'attachment' },
] as const

if (isCreating) {
  draft.value.typeId =
    initialData.value?.references.types.find((value) => value.isActive)?.id ??
    ''
  draft.value.businessStatusId =
    initialData.value?.references.businessStatuses.find(
      (value) => value.isActive,
    )?.id ?? ''
}

const { markSaved } = useUnsavedChanges(draft)

const typeOptions = computed(() =>
  (initialData.value?.references.types ?? [])
    .filter((value) => value.isActive || value.id === draft.value.typeId)
    .map((value) => ({
      label: value.isActive ? value.title : `${value.title} · неактивний`,
      value: value.id,
    })),
)
const statusOptions = computed(() =>
  (initialData.value?.references.businessStatuses ?? [])
    .filter(
      (value) => value.isActive || value.id === draft.value.businessStatusId,
    )
    .map((value) => ({
      label: value.isActive ? value.title : `${value.title} · неактивний`,
      value: value.id,
    })),
)
const categoryOptions = computed(() => [
  { label: 'Без категорії', value: 'none' },
  ...(initialData.value?.references.categories ?? [])
    .filter((value) => value.isActive || value.id === draft.value.categoryId)
    .map((value) => ({
      label: value.isActive ? value.title : `${value.title} · неактивна`,
      value: value.id,
    })),
])
const sessionOptions = computed(() => [
  { label: 'Без сесії', value: 'none' },
  ...(initialData.value?.references.sessions ?? []).map((value) => ({
    label: value.title,
    value: value.id,
  })),
])
const convocationOptions = computed(() => [
  { label: 'Без скликання', value: 'none' },
  ...(initialData.value?.references.convocations ?? []).map((value) => ({
    label: value.title,
    value: value.id,
  })),
])
const responsibleUnitOptions = computed(() => {
  const units = initialData.value?.responsibleUnits ?? []
  const selectedId = draft.value.responsibleUnitId
  return [
    { label: 'Без відповідального підрозділу', value: 'none' },
    ...units.map((unit) => ({
      label: unit.position ? `${unit.label} · ${unit.position}` : unit.label,
      value: unit.id,
    })),
    ...(selectedId && !units.some((unit) => unit.id === selectedId)
      ? [
          {
            label: 'Збережений недоступний підрозділ',
            value: selectedId,
          },
        ]
      : []),
  ]
})

function setString(field: 'typeId' | 'businessStatusId', value: unknown): void {
  draft.value[field] = String(value ?? '')
}

function setNullableIdentifier(
  field: 'categoryId' | 'sessionId' | 'convocationId' | 'responsibleUnitId',
  value: unknown,
): void {
  const normalized = String(value ?? 'none')
  draft.value[field] = normalized === 'none' ? null : normalized
  if (field === 'sessionId' && draft.value.sessionId) {
    const session = initialData.value?.references.sessions.find(
      (candidate) => candidate.id === draft.value.sessionId,
    )
    if (session?.convocation) {
      draft.value.convocationId = session.convocation.id
    }
  }
}

function setNullableText(
  field: 'number' | 'acceptedOn' | 'expiresOn',
  value: unknown,
): void {
  const normalized = String(value ?? '').trim()
  draft.value[field] = normalized || null
}

function toggleIdentifier(
  field: 'tagIds' | 'keywordIds' | 'relatedDocumentIds',
  id: string,
  selected: boolean,
): void {
  const values = draft.value[field]
  draft.value[field] = selected
    ? [...new Set([...values, id])]
    : values.filter((value) => value !== id)
}

function selectUpload(event: Event): void {
  const input = event.target as HTMLInputElement
  selectedUpload.value = input.files?.item(0) ?? null
  uploadError.value = ''
  uploadNotice.value = ''
}

function setUploadRole(value: unknown): void {
  uploadRole.value = value === 'main' ? 'main' : 'attachment'
}

function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1_024) {
    return `${sizeBytes} Б`
  }
  if (sizeBytes < 1_024 * 1_024) {
    return `${(sizeBytes / 1_024).toFixed(1)} КБ`
  }
  return `${(sizeBytes / (1_024 * 1_024)).toFixed(1)} МБ`
}

function storedObjectFor(file: DocumentFileRelationWrite) {
  if (!file.objectId) {
    return null
  }
  const justUploaded = uploadedObjects.value[file.objectId]
  if (justUploaded) {
    return justUploaded
  }
  return (
    initialData.value?.document?.files.find(
      (relation) =>
        relation.id === file.id || relation.object?.id === file.objectId,
    )?.object ?? null
  )
}

function fileDisplayName(file: DocumentFileRelationWrite): string {
  return (
    file.title ??
    storedObjectFor(file)?.originalName ??
    'Міграційний запис без готового файла'
  )
}

function fileDescription(file: DocumentFileRelationWrite): string {
  const object = storedObjectFor(file)
  if (!object) {
    return 'Немає готового об’єкта для завантаження'
  }
  return `${object.originalName} · ${formatFileSize(object.sizeBytes)}`
}

async function uploadSelectedFile(): Promise<void> {
  uploadError.value = ''
  uploadNotice.value = ''
  const file = selectedUpload.value
  if (!file) {
    uploadError.value = 'Спочатку виберіть файл.'
    return
  }

  const mediaType = file.type.split(';', 1)[0]?.trim().toLowerCase()
  if (!mediaType || !supportedUploadMediaTypes.has(mediaType)) {
    uploadError.value = 'Цей тип файла не підтримується.'
    return
  }
  if (file.size < 1 || file.size > maximumStoredObjectUploadBytes) {
    uploadError.value = `Розмір файла має бути від 1 байта до ${formatFileSize(maximumStoredObjectUploadBytes)}.`
    return
  }
  const replacingMain =
    uploadRole.value === 'main' &&
    draft.value.files.some((relation) => relation.role === 'main')
  if (!replacingMain && draft.value.files.length >= 10) {
    uploadError.value = 'Документ може містити не більше десяти файлів.'
    return
  }

  uploading.value = true
  try {
    const object = await client.uploadFile(file)
    draft.value = attachUploadedDocumentFile(
      draft.value,
      object,
      uploadRole.value,
    )
    uploadedObjects.value = {
      ...uploadedObjects.value,
      [object.id]: object,
    }
    uploadNotice.value = `Файл «${object.originalName}» готовий і доданий до чернетки.`
    selectedUpload.value = null
    if (uploadInput.value) {
      uploadInput.value.value = ''
    }
    if (uploadRole.value === 'main') {
      uploadRole.value = 'attachment'
    }
  } catch {
    uploadError.value =
      'Не вдалося завантажити файл. Перевірте формат і спробуйте ще раз.'
  } finally {
    uploading.value = false
  }
}

async function save(): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  if (readonlyMode || uploading.value) {
    return
  }
  const parsed = documentWriteSchema.safeParse(draft.value)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''
      return `${path}${issue.message}`
    })
    return
  }

  saving.value = true
  try {
    if (documentId) {
      await client.admin.update({ id: documentId, ...parsed.data })
    } else {
      await client.admin.create(parsed.data)
    }
    markSaved()
    await navigateTo('/documents')
  } catch {
    saveError.value =
      'Не вдалося зберегти. Перевірте довідники, дати, файли та пов’язані документи.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="document-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Документи / адміністрування</p>
        <h1 class="dv-page-header__title">{{ isCreating ? 'Нова чернетка' : 'Документ' }}</h1>
        <span class="dv-page-header__lead">
          Публікація виконується окремою дією після готовності основного файла.
        </span>
      </div>
      <UButton to="/documents" color="neutral" variant="soft">
        До списку
      </UButton>
    </header>

    <UAlert
      v-if="loadError"
      color="error"
      title="Документ не завантажено"
      description="Перевірте доступ і повторіть."
    />
    <UAlert
      v-if="readonlyMode"
      color="warning"
      variant="subtle"
      title="Редагування призупинено"
      description="Опублікований або архівний документ спочатку потрібно повернути у чернетки."
    />
    <UAlert
      v-if="saveError"
      color="error"
      variant="subtle"
      title="Зміни не збережено"
      :description="saveError"
    />
    <UAlert
      v-if="validationMessages.length"
      color="error"
      variant="subtle"
      title="Перевірте форму"
      :description="validationMessages.join(' · ')"
    />

    <form v-if="initialData" @submit.prevent="save">
      <fieldset :disabled="readonlyMode || saving || uploading">
        <UCard>
          <template #header>
            <div>
              <h2>Основні дані</h2>
              <p>Українська назва, номер і муніципальні дати.</p>
            </div>
          </template>
          <div class="dv-grid document-form__grid">
            <UFormField label="Назва" required class="document-form__wide">
              <UTextarea
                v-model="draft.title"
                :rows="3"
                maxlength="400"
              />
            </UFormField>
            <UFormField label="Номер">
              <UInput
                :model-value="draft.number ?? ''"
                maxlength="35"
                @update:model-value="setNullableText('number', $event)"
              />
            </UFormField>
            <UFormField label="Дата публікації" required>
              <UInput v-model="draft.publicationDate" type="date" />
            </UFormField>
            <UFormField label="Ухвалено">
              <UInput
                :model-value="draft.acceptedOn ?? ''"
                type="date"
                @update:model-value="setNullableText('acceptedOn', $event)"
              />
            </UFormField>
            <UFormField label="Чинний до">
              <UInput
                :model-value="draft.expiresOn ?? ''"
                type="date"
                @update:model-value="setNullableText('expiresOn', $event)"
              />
            </UFormField>
          </div>
        </UCard>

        <UCard>
          <template #header>
            <div>
              <h2>Класифікація</h2>
              <p>Неактивні збережені значення не губляться, але не обираються наново.</p>
            </div>
          </template>
          <div class="dv-grid document-form__grid">
            <UFormField label="Тип" required>
              <USelect
                :model-value="draft.typeId"
                :items="typeOptions"
                value-key="value"
                @update:model-value="setString('typeId', $event)"
              />
            </UFormField>
            <UFormField label="Бізнес-статус" required>
              <USelect
                :model-value="draft.businessStatusId"
                :items="statusOptions"
                value-key="value"
                @update:model-value="setString('businessStatusId', $event)"
              />
            </UFormField>
            <UFormField label="Категорія">
              <USelect
                :model-value="draft.categoryId ?? 'none'"
                :items="categoryOptions"
                value-key="value"
                @update:model-value="setNullableIdentifier('categoryId', $event)"
              />
            </UFormField>
            <UFormField label="Сесія">
              <USelect
                :model-value="draft.sessionId ?? 'none'"
                :items="sessionOptions"
                value-key="value"
                @update:model-value="setNullableIdentifier('sessionId', $event)"
              />
            </UFormField>
            <UFormField label="Скликання">
              <USelect
                :model-value="draft.convocationId ?? 'none'"
                :items="convocationOptions"
                value-key="value"
                @update:model-value="setNullableIdentifier('convocationId', $event)"
              />
            </UFormField>
            <UFormField label="Відповідальний підрозділ">
              <USelect
                :model-value="draft.responsibleUnitId ?? 'none'"
                :items="responsibleUnitOptions"
                value-key="value"
                @update:model-value="
                  setNullableIdentifier('responsibleUnitId', $event)
                "
              />
            </UFormField>
          </div>
        </UCard>

        <UCard>
          <template #header>
            <div>
              <h2>Теги та ключові слова</h2>
            </div>
          </template>
          <div class="document-form__checks">
            <label
              v-for="tag in initialData.references.tags"
              :key="tag.id"
            >
              <input
                type="checkbox"
                :checked="draft.tagIds.includes(tag.id)"
                :disabled="
                  !tag.isActive && !draft.tagIds.includes(tag.id)
                "
                @change="
                  toggleIdentifier(
                    'tagIds',
                    tag.id,
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              <span>{{ tag.title }}</span>
            </label>
            <label
              v-for="keyword in initialData.references.keywords"
              :key="keyword.id"
            >
              <input
                type="checkbox"
                :checked="draft.keywordIds.includes(keyword.id)"
                @change="
                  toggleIdentifier(
                    'keywordIds',
                    keyword.id,
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              <span>{{ keyword.title }}</span>
            </label>
          </div>
        </UCard>

        <UCard>
          <template #header>
            <div>
              <h2>Файли</h2>
              <p>
                Файл спочатку завантажується у спільне сховище, а потім
                додається до цієї чернетки.
              </p>
            </div>
          </template>
          <div class="dv-dropzone document-form__upload">
            <UFormField label="Файл">
              <input
                ref="uploadInput"
                type="file"
                :accept="uploadAccept"
                aria-label="Файл документа"
                @change="selectUpload"
              />
            </UFormField>
            <UFormField label="Роль">
              <USelect
                :model-value="uploadRole"
                :items="uploadRoleOptions"
                value-key="value"
                @update:model-value="setUploadRole"
              />
            </UFormField>
            <UButton
              type="button"
              icon="i-lucide-upload"
              :loading="uploading"
              :disabled="!selectedUpload || uploading"
              @click="uploadSelectedFile"
            >
              Завантажити й додати
            </UButton>
          </div>
          <p
            v-if="
              uploadRole === 'main' &&
              draft.files.some((file) => file.role === 'main')
            "
            class="document-form__upload-hint"
          >
            Новий основний файл замінить файл у чинному основному зв’язку;
            додатки залишаться без змін.
          </p>
          <div v-if="uploading" class="document-form__upload-progress">
            <progress aria-label="Завантаження файла" />
            <span>Завантажуємо файл і перевіряємо готовність…</span>
          </div>
          <UAlert
            v-if="uploadError"
            color="error"
            variant="subtle"
            title="Файл не додано"
            :description="uploadError"
          />
          <UAlert
            v-if="uploadNotice"
            color="success"
            variant="subtle"
            title="Файл завантажено"
            :description="uploadNotice"
          />
          <div v-if="draft.files.length" class="dv-file-list document-form__files">
            <article
              v-for="(file, fileIndex) in draft.files"
              :key="file.id ?? file.objectId ?? fileIndex"
            >
              <UBadge color="neutral" variant="subtle">
                {{ file.role === 'main' ? 'Основний' : 'Додаток' }}
              </UBadge>
              <div>
                <b>{{ fileDisplayName(file) }}</b>
                <small>{{ fileDescription(file) }}</small>
              </div>
              <UButton
                v-if="!readonlyMode"
                type="button"
                color="error"
                variant="ghost"
                icon="i-lucide-trash-2"
                :aria-label="`Прибрати ${fileDisplayName(file)}`"
                @click="removeFile(fileIndex)"
              >
                Прибрати
              </UButton>
            </article>
          </div>
          <UAlert
            v-else
            color="neutral"
            variant="subtle"
            title="Файлів ще немає"
            description="Чернетку можна зберегти. Публікація залишиться заблокованою до завершення shared upload."
          />
        </UCard>

        <UCard>
          <template #header>
            <div>
              <h2>Пов’язані документи</h2>
              <p>Зв’язок зберігається явно у напрямку від цього документа.</p>
            </div>
          </template>
          <div class="document-form__checks">
            <label
              v-for="candidate in initialData.relatedCandidates"
              v-show="candidate.id !== documentId"
              :key="candidate.id"
            >
              <input
                type="checkbox"
                :checked="draft.relatedDocumentIds.includes(candidate.id)"
                @change="
                  toggleIdentifier(
                    'relatedDocumentIds',
                    candidate.id,
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              <span>
                {{ candidate.number ? `№ ${candidate.number} · ` : '' }}
                {{ candidate.title }}
              </span>
            </label>
          </div>
        </UCard>
      </fieldset>

      <footer>
        <UButton
          type="submit"
          size="lg"
          :loading="saving"
          :disabled="readonlyMode || uploading"
        >
          Зберегти чернетку
        </UButton>
        <UButton to="/documents" color="neutral" variant="ghost" size="lg">
          Скасувати
        </UButton>
      </footer>
    </form>
  </main>
</template>

<style scoped>
.document-form {
  display: grid;
  gap: var(--dv-space-5);
}

.document-form > header {
  display: flex;
  gap: var(--dv-space-6);
  justify-content: space-between;
  align-items: end;
}

.document-form header p {
  margin: 0 0 var(--dv-space-2);
  color: var(--ui-primary);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.document-form h1 {
  margin: 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.document-form header span,
.document-form :deep(.u-card-header p) {
  color: var(--ui-text-muted);
}

.document-form form,
.document-form fieldset {
  display: grid;
  gap: var(--dv-space-5);
}

.document-form fieldset {
  min-width: 0;
  padding: 0;
  border: 0;
}

.document-form h2 {
  margin: 0 0 var(--dv-space-1);
  font-size: var(--dv-text-lg);
}

.document-form :deep(.u-card-header p) {
  margin: 0;
  font-size: var(--dv-text-sm);
}

.document-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

.document-form__wide {
  grid-column: 1 / -1;
}

.document-form__checks {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-2);
}

.document-form__checks label {
  display: flex;
  gap: var(--dv-space-2);
  align-items: flex-start;
  padding: var(--dv-space-3) var(--dv-space-3);
  background: var(--ui-bg-muted);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
  font-size: var(--dv-text-sm);
}

.document-form__checks input {
  margin-top: 2px;
}

.document-form__files {
  display: grid;
  gap: var(--dv-space-2);
}

.document-form__upload {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(170px, 0.35fr) auto;
  gap: var(--dv-space-3);
  align-items: end;
  padding: var(--dv-space-4);
  margin-bottom: var(--dv-space-3);
  background: var(--ui-bg-muted);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-md);
}

.document-form__upload input[type='file'] {
  width: 100%;
  min-height: 38px;
  box-sizing: border-box;
  padding: var(--dv-space-1);
  color: var(--ui-text-muted);
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
}

.document-form__upload input[type='file']::file-selector-button {
  padding: var(--dv-space-1) var(--dv-space-2);
  margin-right: var(--dv-space-2);
  color: var(--ui-text);
  font: inherit;
  font-weight: var(--dv-weight-bold);
  background: var(--ui-bg-muted);
  border: 0;
  border-radius: var(--dv-radius-sm);
  cursor: pointer;
}

.document-form__upload-hint {
  margin: 0 0 var(--dv-space-3);
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.document-form__upload-progress {
  display: grid;
  gap: var(--dv-space-2);
  margin-bottom: var(--dv-space-3);
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.document-form__upload-progress progress {
  width: 100%;
  height: 7px;
  accent-color: var(--ui-primary);
}

.document-form__files article {
  display: grid;
  /* Role, name, and — on a draft — the control that detaches the file. */
  grid-template-columns: 92px minmax(0, 1fr) auto;
  gap: var(--dv-space-3);
  align-items: center;
  padding: var(--dv-space-3);
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

.document-form__files small {
  display: block;
  margin-top: var(--dv-space-1);
  color: var(--ui-text-muted);
  font-family: ui-monospace, monospace;
  font-size: var(--dv-text-2xs);
  overflow-wrap: anywhere;
}

.document-form footer {
  display: flex;
  gap: var(--dv-space-2);
  justify-content: end;
  position: sticky;
  bottom: var(--dv-space-4);
  z-index: 2;
  padding: var(--dv-space-3);
  background: color-mix(in srgb, var(--ui-bg) 92%, transparent);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-md);
  backdrop-filter: blur(10px);
}

@media (max-width: 760px) {
  .document-form__grid,
  .document-form__checks,
  .document-form__upload {
    grid-template-columns: 1fr;
  }
}
</style>
