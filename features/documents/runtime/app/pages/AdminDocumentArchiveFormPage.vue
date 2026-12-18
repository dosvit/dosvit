<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  type DocumentArchiveWrite,
  documentArchiveWriteSchema,
} from '@dosvit/contracts/documents'
import {
  maximumStoredObjectUploadBytes,
  type ReadyStoredObject,
  storedObjectUploadMediaTypes,
} from '@dosvit/contracts/stored-objects'
import { navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'

import { useDocumentsClient } from '../../use-documents-client'

const route = useRoute()
const client = useDocumentsClient()
const archiveSlug =
  typeof route.params.archiveSlug === 'string' ? route.params.archiveSlug : null
const isCreating = archiveSlug === null
const { data: existing, error: loadError } = await useAsyncData(
  `documents-admin-archive:${archiveSlug ?? 'new'}`,
  () =>
    archiveSlug
      ? client.admin.archives.get({ slug: archiveSlug, page: 1, pageSize: 500 })
      : Promise.resolve(null),
)

const draft = ref<DocumentArchiveWrite>({
  slug: existing.value?.slug ?? '',
  title: existing.value?.title ?? '',
  year: existing.value?.year ?? null,
  sortOrder: existing.value?.sortOrder ?? 0,
  directories: existing.value?.directories.map((value) => ({ ...value })) ?? [],
  files:
    existing.value?.files.map((value) => ({
      id: value.id,
      directoryId: value.directoryId,
      objectId: value.object?.id ?? null,
      sortOrder: value.sortOrder,
    })) ?? [],
})
const selectedFile = ref<File | null>(null)
const uploadInput = ref<HTMLInputElement | null>(null)
const uploadedObjects = ref<Record<string, ReadyStoredObject>>({})
const uploading = ref(false)
const saving = ref(false)
const message = ref('')
const uploadAccept = storedObjectUploadMediaTypes.join(',')
const readonlyMode = computed(
  () => existing.value !== null && existing.value?.state !== 'draft',
)
const { markSaved } = useUnsavedChanges(draft)

function selectFile(event: Event): void {
  selectedFile.value = (event.target as HTMLInputElement).files?.item(0) ?? null
}

function setNullableYear(value: unknown): void {
  const number = Number(value)
  draft.value.year = Number.isInteger(number) && number > 0 ? number : null
}

function fileName(
  file: DocumentArchiveWrite['files'][number],
  index: number,
): string {
  const existingName = existing.value?.files.find(
    (value) => value.id === file.id,
  )?.object?.originalName
  return (
    existingName ??
    (file.objectId
      ? uploadedObjects.value[file.objectId]?.originalName
      : null) ??
    `Файл ${index + 1}`
  )
}

async function upload(): Promise<void> {
  const file = selectedFile.value
  message.value = ''
  if (!file || draft.value.files.length >= 10) {
    message.value = file
      ? 'За один архів можна додати не більше десяти файлів через цю форму.'
      : 'Оберіть файл.'
    return
  }
  if (file.size < 1 || file.size > maximumStoredObjectUploadBytes) {
    message.value = 'Файл має бути не більшим за 10 МіБ.'
    return
  }
  uploading.value = true
  try {
    const object = await client.uploadFile(file)
    uploadedObjects.value = { ...uploadedObjects.value, [object.id]: object }
    draft.value.files.push({
      objectId: object.id,
      directoryId: null,
      sortOrder: draft.value.files.length * 10,
    })
    selectedFile.value = null
    if (uploadInput.value) uploadInput.value.value = ''
  } catch {
    message.value = 'Файл не завантажено. Перевірте формат і спробуйте ще раз.'
  } finally {
    uploading.value = false
  }
}

async function save(): Promise<void> {
  message.value = ''
  const parsed = documentArchiveWriteSchema.safeParse(draft.value)
  if (!parsed.success) {
    message.value = parsed.error.issues
      .map((issue) => issue.message)
      .join(' · ')
    return
  }
  saving.value = true
  try {
    if (existing.value) {
      await client.admin.archives.update({
        id: existing.value.id,
        ...parsed.data,
      })
    } else {
      await client.admin.archives.create(parsed.data)
    }
    markSaved()
    await navigateTo('/documents/archives')
  } catch {
    message.value = 'Архів не збережено. Перевірте адресу, файли та стан.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy archive-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Документи / архіви</p>
        <h1 class="dv-page-header__title">{{ isCreating ? 'Новий архів' : 'Архів' }}</h1>
      </div>
      <UButton to="/documents/archives" color="neutral" variant="soft">До архівів</UButton>
    </header>
    <UAlert v-if="loadError" color="error" title="Архів не завантажено" />
    <UAlert
      v-if="readonlyMode"
      color="warning"
      title="Архів доступний лише для перегляду"
      description="Поверніть його у чернетки перед редагуванням."
    />
    <UAlert v-if="message" color="error" title="Перевірте форму" :description="message" />

    <form @submit.prevent="save">
      <fieldset :disabled="readonlyMode || saving || uploading">
        <UCard>
          <div class="dv-grid archive-form__grid">
            <UFormField label="Назва" required><UInput v-model="draft.title" maxlength="400" /></UFormField>
            <UFormField label="Адреса" required><UInput v-model="draft.slug" maxlength="160" placeholder="rishennia-2026" /></UFormField>
            <UFormField label="Рік"><UInput :model-value="draft.year ?? ''" type="number" min="1900" max="2200" @update:model-value="setNullableYear" /></UFormField>
            <UFormField label="Порядок"><UInput v-model.number="draft.sortOrder" type="number" min="0" /></UFormField>
          </div>
        </UCard>
        <UCard>
          <template #header><h2>Файли</h2></template>
          <div class="dv-dropzone archive-form__upload">
            <input ref="uploadInput" type="file" :accept="uploadAccept" aria-label="Файл архіву" @change="selectFile" />
            <UButton type="button" :loading="uploading" @click="upload">Завантажити</UButton>
          </div>
          <ol>
            <li v-for="(file, index) in draft.files" :key="file.id ?? file.objectId ?? index">
              <span>{{ fileName(file, index) }}</span>
              <UButton type="button" size="xs" color="error" variant="ghost" @click="draft.files.splice(index, 1)">Прибрати</UButton>
            </li>
          </ol>
        </UCard>
        <div class="dv-actions archive-form__actions">
          <UButton type="submit" :loading="saving">Зберегти чернетку</UButton>
        </div>
      </fieldset>
    </form>
  </main>
</template>

<style scoped>
header, .archive-form__upload, .archive-form__actions, li { display: flex; gap: var(--dv-space-3); align-items: center; justify-content: space-between; }
header p, header h1 { margin: 0; }
fieldset { display: grid; gap: var(--dv-space-5); padding: 0; border: 0; }
.archive-form__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--dv-space-4); }
ol { display: grid; gap: var(--dv-space-2); padding: 0; list-style: none; }
@media (max-width: 720px) { header, .archive-form__upload { align-items: stretch; flex-direction: column; } .archive-form__grid { grid-template-columns: 1fr; } }
</style>
