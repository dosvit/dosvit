<script setup lang="ts">
import type { DocumentReference } from '@dosvit/contracts/documents'
import type {
  EnterpriseAsset,
  EnterpriseDetail,
  EnterpriseWrite,
} from '@dosvit/contracts/enterprises-registry'
import { computed, onBeforeUnmount, ref } from 'vue'

import { useEnterprisesRegistryClient } from '../../use-enterprises-registry-client'

const props = defineProps<{
  initialEnterprise: EnterpriseDetail | null
}>()

const draft = defineModel<EnterpriseWrite>({ required: true })
const client = useEnterprisesRegistryClient()
const uploading = ref(false)
const uploadError = ref('')
const documentSearch = ref('')
const searchingDocuments = ref(false)
const documentResults = ref<DocumentReference[]>([])
const selectedDocuments = ref<DocumentReference[]>(
  props.initialEnterprise?.relatedDocuments.map((document) => ({
    ...document,
    type: { ...document.type },
  })) ?? [],
)

const initialAssets: EnterpriseAsset[] = props.initialEnterprise
  ? [
      ...(props.initialEnterprise.mainImage
        ? [props.initialEnterprise.mainImage]
        : []),
      ...props.initialEnterprise.gallery,
      ...props.initialEnterprise.attachments,
    ]
  : []
const objectNames = ref<Record<string, string>>(
  Object.fromEntries(
    initialAssets.map((asset) => [asset.object.id, asset.object.originalName]),
  ),
)
const objectImageUrls = ref<Record<string, string>>(
  Object.fromEntries(
    initialAssets.flatMap((asset) =>
      asset.object.imageUrl
        ? [[asset.object.id, asset.object.imageUrl] as const]
        : [],
    ),
  ),
)
const localPreviewUrls = new Set<string>()
const unavailableDocumentIds = computed(() => {
  const visible = new Set(
    selectedDocuments.value.map((document) => document.id),
  )
  return draft.value.relatedDocumentIds.filter((id) => !visible.has(id))
})

function nullableText(value: unknown): string | null {
  const text = String(value ?? '').trim()
  return text || null
}

function objectName(objectId: string): string {
  return objectNames.value[objectId] ?? 'Раніше завантажений файл недоступний'
}

function normalizeAssetOrder(target: 'gallery' | 'attachments'): void {
  draft.value[target].forEach((asset, index) => {
    asset.sortOrder = (index + 1) * 10
  })
}

function moveAsset(
  target: 'gallery' | 'attachments',
  index: number,
  direction: -1 | 1,
): void {
  const destination = index + direction
  const assets = draft.value[target]
  if (destination < 0 || destination >= assets.length) return
  const [asset] = assets.splice(index, 1)
  if (!asset) return
  assets.splice(destination, 0, asset)
  normalizeAssetOrder(target)
}

function removeAsset(target: 'gallery' | 'attachments', index: number): void {
  draft.value[target].splice(index, 1)
  normalizeAssetOrder(target)
}

async function uploadObject(
  event: Event,
  target: 'main-image' | 'gallery' | 'attachment',
): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (target !== 'attachment' && !file.type.startsWith('image/')) {
    uploadError.value =
      'Для головного зображення й галереї оберіть файл зображення.'
    return
  }

  uploading.value = true
  uploadError.value = ''
  try {
    const object = await client.uploadObject(file)
    objectNames.value = {
      ...objectNames.value,
      [object.id]: object.originalName,
    }
    if (file.type.startsWith('image/')) {
      const previewUrl = URL.createObjectURL(file)
      localPreviewUrls.add(previewUrl)
      objectImageUrls.value = {
        ...objectImageUrls.value,
        [object.id]: previewUrl,
      }
    }
    if (target === 'main-image') {
      draft.value.mainImage = {
        objectId: object.id,
        caption: null,
        sortOrder: 0,
      }
      return
    }
    const destination =
      target === 'gallery' ? draft.value.gallery : draft.value.attachments
    destination.push({
      objectId: object.id,
      caption: null,
      sortOrder: (destination.length + 1) * 10,
    })
  } catch {
    uploadError.value =
      'Файл не завантажено. Перевірте формат і розмір до 10 МБ.'
  } finally {
    uploading.value = false
  }
}

async function searchDocuments(): Promise<void> {
  searchingDocuments.value = true
  try {
    documentResults.value = await client.searchDocuments({
      search: documentSearch.value,
      limit: 20,
    })
  } finally {
    searchingDocuments.value = false
  }
}

function addDocument(document: DocumentReference): void {
  if (draft.value.relatedDocumentIds.includes(document.id)) return
  draft.value.relatedDocumentIds.push(document.id)
  selectedDocuments.value.push({ ...document, type: { ...document.type } })
}

function removeDocument(id: string): void {
  draft.value.relatedDocumentIds = draft.value.relatedDocumentIds.filter(
    (value) => value !== id,
  )
  selectedDocuments.value = selectedDocuments.value.filter(
    (document) => document.id !== id,
  )
}

onBeforeUnmount(() => {
  for (const url of localPreviewUrls) URL.revokeObjectURL(url)
})
</script>

<template>
  <div class="materials-editor">
    <article class="material-block material-block--main">
      <div class="material-heading">
        <div>
          <h3>Головне зображення</h3>
          <p>Використовується у каталозі та на сторінці підприємства.</p>
        </div>
        <label class="file-button">
          {{ uploading ? 'Завантаження…' : 'Обрати зображення' }}
          <input
            type="file"
            accept="image/*"
            :disabled="uploading"
            @change="uploadObject($event, 'main-image')"
          />
        </label>
      </div>
      <div v-if="draft.mainImage" class="material-row">
        <img
          v-if="objectImageUrls[draft.mainImage.objectId]"
          class="material-preview material-preview--main"
          :src="objectImageUrls[draft.mainImage.objectId]"
          alt=""
        />
        <span class="material-name">
          {{ objectName(draft.mainImage.objectId) }}
        </span>
        <UInput
          :model-value="draft.mainImage.caption ?? ''"
          maxlength="1000"
          placeholder="Підпис (необов’язково)"
          @update:model-value="draft.mainImage!.caption = nullableText($event)"
        />
        <UButton
          type="button"
          color="error"
          variant="ghost"
          @click="draft.mainImage = null"
        >
          Прибрати
        </UButton>
      </div>
      <p v-else class="dv-empty">Головне зображення не вибрано.</p>
    </article>

    <article
      v-for="target in (['gallery', 'attachments'] as const)"
      :key="target"
      class="material-block"
    >
      <div class="material-heading">
        <div>
          <h3>{{ target === 'gallery' ? 'Галерея' : 'Файли' }}</h3>
          <p>
            {{
              target === 'gallery'
                ? 'Додаткові фотографії у визначеному порядку.'
                : 'Публічні вкладення для завантаження.'
            }}
          </p>
        </div>
        <label class="file-button">
          + {{ target === 'gallery' ? 'Додати зображення' : 'Додати файл' }}
          <input
            type="file"
            :accept="target === 'gallery' ? 'image/*' : undefined"
            :disabled="uploading"
            @change="
              uploadObject(
                $event,
                target === 'gallery' ? 'gallery' : 'attachment',
              )
            "
          />
        </label>
      </div>
      <ol v-if="draft[target].length" class="material-list">
        <li
          v-for="(asset, index) in draft[target]"
          :key="asset.id ?? `${asset.objectId}:${index}`"
          class="material-row material-row--ordered"
        >
          <span class="material-order">{{ String(index + 1).padStart(2, '0') }}</span>
          <img
            v-if="objectImageUrls[asset.objectId]"
            class="material-preview"
            :src="objectImageUrls[asset.objectId]"
            alt=""
          />
          <span class="material-name">{{ objectName(asset.objectId) }}</span>
          <UInput
            :model-value="asset.caption ?? ''"
            maxlength="1000"
            placeholder="Публічний підпис (необов’язково)"
            @update:model-value="asset.caption = nullableText($event)"
          />
          <div class="material-actions">
            <UButton
              type="button"
              color="neutral"
              variant="ghost"
              :disabled="index === 0"
              aria-label="Перемістити вище"
              @click="moveAsset(target, index, -1)"
            >
              <UIcon name="i-lucide-arrow-up" aria-hidden="true" />
            </UButton>
            <UButton
              type="button"
              color="neutral"
              variant="ghost"
              :disabled="index === draft[target].length - 1"
              aria-label="Перемістити нижче"
              @click="moveAsset(target, index, 1)"
            >
              <UIcon name="i-lucide-arrow-down" aria-hidden="true" />
            </UButton>
            <UButton
              type="button"
              color="error"
              variant="ghost"
              @click="removeAsset(target, index)"
            >
              Прибрати
            </UButton>
          </div>
        </li>
      </ol>
      <p v-else class="dv-empty">
        {{ target === 'gallery' ? 'Галерея порожня.' : 'Файлів немає.' }}
      </p>
    </article>

    <article class="material-block">
      <div class="material-heading">
        <div>
          <h3>Пов’язані документи</h3>
          <p>Документ лишається в модулі «Документи»; тут зберігається зв’язок.</p>
        </div>
      </div>
      <div class="document-search">
        <UInput
          v-model="documentSearch"
          placeholder="Номер або назва документа"
          @keydown.enter.prevent="searchDocuments"
        />
        <UButton
          type="button"
          color="neutral"
          :loading="searchingDocuments"
          @click="searchDocuments"
        >
          Знайти
        </UButton>
      </div>
      <div v-if="documentResults.length" class="document-results">
        <button
          v-for="document in documentResults"
          :key="document.id"
          type="button"
          :disabled="draft.relatedDocumentIds.includes(document.id)"
          @click="addDocument(document)"
        >
          <b>{{ document.number ?? 'Без номера' }}</b>
          <span>{{ document.title }}</span>
        </button>
      </div>
      <ol v-if="selectedDocuments.length || unavailableDocumentIds.length" class="document-list">
        <li v-for="document in selectedDocuments" :key="document.id">
          <span>
            <b>{{ document.number ?? 'Без номера' }}</b>
            {{ document.title }}
          </span>
          <UButton
            type="button"
            color="error"
            variant="ghost"
            @click="removeDocument(document.id)"
          >
            Відв’язати
          </UButton>
        </li>
        <li v-for="id in unavailableDocumentIds" :key="id" class="document-unavailable">
          <span>
            <b>Недоступний документ</b>
            Раніше збережений зв’язок можна лишити або видалити.
          </span>
          <UButton
            type="button"
            color="error"
            variant="ghost"
            @click="removeDocument(id)"
          >
            Відв’язати
          </UButton>
        </li>
      </ol>
      <p v-else class="dv-empty">Пов’язаних документів немає.</p>
    </article>

    <UAlert
      v-if="uploadError"
      color="error"
      variant="subtle"
      title="Завантаження не виконано"
      :description="uploadError"
    />
  </div>
</template>

<style scoped>
.materials-editor,
.material-list,
.document-list {
  display: grid;
  gap: var(--dv-space-3);
}

.material-block {
  padding: var(--dv-space-5);
  background: var(--ui-bg-muted);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--ui-radius);
}

.material-heading,
.material-row,
.document-list li {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  justify-content: space-between;
}
.material-heading h3,
.material-heading p {
  margin: 0;
}
.material-heading p,
.document-unavailable {
  color: var(--ui-text-muted);
}

.material-heading p {
  margin-top: var(--dv-space-1);
  font-size: var(--dv-text-sm);
}

.file-button {
  flex: none;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--ui-text-highlighted);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: calc(var(--ui-radius) * 0.75);
}

.file-button input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.material-row,
.document-list li {
  margin-top: var(--dv-space-3);
  padding: var(--dv-space-3);
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: calc(var(--ui-radius) * 0.75);
}

.material-row--ordered {
  display: grid;
  grid-template-columns: 28px 54px minmax(160px, 0.8fr) minmax(220px, 1fr) auto;
  margin-top: 0;
}

.material-preview {
  width: 54px;
  height: 54px;
  object-fit: cover;
  border-radius: calc(var(--ui-radius) * 0.5);
}

.material-preview--main {
  width: 76px;
  height: 76px;
}

.material-order {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.material-name {
  min-width: 0;
  overflow: hidden;
  font-weight: var(--dv-weight-bold);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.material-actions {
  display: flex;
  gap: 2px;
}

.document-search {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--dv-space-2);
  margin-top: var(--dv-space-4);
}

.document-results {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-2);
  margin-top: var(--dv-space-2);
}

.document-results button {
  display: grid;
  gap: var(--dv-space-1);
  padding: var(--dv-space-3);
  color: inherit;
  text-align: left;
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: calc(var(--ui-radius) * 0.75);
  cursor: pointer;
}

.document-results button:hover:not(:disabled) {
  border-color: var(--ui-primary);
}

.document-results button:disabled {
  cursor: default;
  opacity: 0.5;
}

.document-list {
  margin: var(--dv-space-3) 0 0;
  padding: 0;
  list-style: none;
}

.document-list li {
  margin-top: 0;
}

.document-list span {
  display: grid;
  gap: var(--dv-space-1);
}

@media (max-width: 760px) {
  .material-heading,
  .material-row,
  .document-list li {
    align-items: stretch;
    flex-direction: column;
  }

  .material-row--ordered,
  .document-results {
    grid-template-columns: 1fr;
  }

  .material-actions {
    justify-content: flex-end;
  }
}
</style>
