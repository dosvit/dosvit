<script setup lang="ts">
import {
  emptyTiptapDocument,
  type StaticPageWrite,
  staticPageWriteSchema,
} from '@dosvit/contracts/static-pages'
import {
  maximumStoredObjectUploadBytes,
  type ReadyStoredObject,
  storedObjectUploadMediaTypes,
} from '@dosvit/contracts/stored-objects'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import { staticPagesFeatureDefinition } from '../../../definition'
import { useStaticPagesClient } from '../../use-static-pages-client'

const route = useRoute()
const client = useStaticPagesClient()
const pageId =
  typeof route.params.pageId === 'string' ? route.params.pageId : null
const isCreating = pageId === null
const { data: initialData, error: loadError } = await useAsyncData(
  `static-page-admin-form:${pageId ?? 'new'}`,
  async () => {
    const [groups, page] = await Promise.all([
      client.groups.list({}),
      pageId ? client.admin.get({ id: pageId }) : Promise.resolve(null),
    ])
    return { groups, page }
  },
)

const initialPage = initialData.value?.page
const attachmentObjects = ref<Record<string, ReadyStoredObject>>({})
const draft = reactive<StaticPageWrite>({
  slug: initialPage?.slug ?? '',
  title: initialPage?.title ?? '',
  groupId: initialPage?.group?.id ?? null,
  body: initialPage?.body ?? structuredClone(emptyTiptapDocument),
  inMenu: initialPage?.inMenu ?? false,
  menuIcon: initialPage?.menuIcon ?? null,
  sort: initialPage?.sort ?? 0,
  gallery:
    initialPage?.gallery.map((item) => ({
      id: item.id,
      objectId: item.object.id,
      altText: item.altText,
      sort: item.sort,
    })) ?? [],
  documents:
    initialPage?.documents.map((item) => ({
      id: item.id,
      objectId: item.object.id,
      title: item.title,
      sort: item.sort,
    })) ?? [],
})
const savedSnapshot = ref(JSON.stringify(draft))
const validationMessages = ref<string[]>([])
const saveError = ref('')
const saving = ref(false)
const uploadingKind = ref<'gallery' | 'document' | null>(null)
const uploadError = ref('')
const hasChanges = computed(() => JSON.stringify(draft) !== savedSnapshot.value)
const supportedUploadMediaTypes = new Set<string>(storedObjectUploadMediaTypes)
const uploadAccept = storedObjectUploadMediaTypes.join(',')
const groupOptions = computed(() => [
  { label: 'Без групи', value: 'none' },
  ...(initialData.value?.groups ?? []).map((group) => ({
    label: group.isActive ? group.title : `${group.title} · неактивна`,
    value: group.id,
  })),
])
function syncGroup(value: string): void {
  draft.groupId = value === 'none' ? null : value
}

function nextAttachmentSort(
  items: readonly { readonly sort: number }[],
): number {
  return items.reduce((highest, item) => Math.max(highest, item.sort), -1) + 1
}

function removeGalleryItem(index: number): void {
  draft.gallery.splice(index, 1)
}

function removeDocument(index: number): void {
  draft.documents.splice(index, 1)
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

function attachmentObject(objectId: string) {
  const uploaded = attachmentObjects.value[objectId]
  if (uploaded) {
    return uploaded
  }
  return (
    initialPage?.gallery.find((item) => item.object.id === objectId)?.object ??
    initialPage?.documents.find((item) => item.object.id === objectId)
      ?.object ??
    null
  )
}

async function uploadAttachment(
  kind: 'gallery' | 'document',
  event: Event,
): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.item(0) ?? null
  input.value = ''
  uploadError.value = ''
  if (!file) {
    return
  }

  const mediaType = file.type.split(';', 1)[0]?.trim().toLowerCase()
  if (!mediaType || !supportedUploadMediaTypes.has(mediaType)) {
    uploadError.value = 'Цей тип файла не підтримується.'
    return
  }
  if (kind === 'gallery' && !mediaType.startsWith('image/')) {
    uploadError.value = 'До галереї можна додати лише зображення.'
    return
  }
  if (file.size < 1 || file.size > maximumStoredObjectUploadBytes) {
    uploadError.value = `Розмір файла має бути від 1 байта до ${formatFileSize(maximumStoredObjectUploadBytes)}.`
    return
  }
  if (
    (kind === 'gallery' && draft.gallery.length >= 24) ||
    (kind === 'document' && draft.documents.length >= 24)
  ) {
    uploadError.value = 'До одного розділу можна додати не більше 24 файлів.'
    return
  }

  uploadingKind.value = kind
  try {
    const object = await client.uploadFile(file)
    attachmentObjects.value = {
      ...attachmentObjects.value,
      [object.id]: object,
    }
    if (kind === 'gallery') {
      draft.gallery.push({
        objectId: object.id,
        altText: null,
        sort: nextAttachmentSort(draft.gallery),
      })
    } else {
      draft.documents.push({
        objectId: object.id,
        title: object.originalName,
        sort: nextAttachmentSort(draft.documents),
      })
    }
  } catch {
    uploadError.value =
      'Не вдалося завантажити файл. Перевірте формат і спробуйте ще раз.'
  } finally {
    uploadingKind.value = null
  }
}

async function save(): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  const parsed = staticPageWriteSchema.safeParse(draft)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) => issue.message)
    return
  }

  saving.value = true
  try {
    const page = isCreating
      ? await client.admin.create(parsed.data)
      : await client.admin.update({ id: pageId, ...parsed.data })
    Object.assign(draft, {
      slug: page.slug,
      title: page.title,
      groupId: page.group?.id ?? null,
      body: page.body,
      inMenu: page.inMenu,
      menuIcon: page.menuIcon,
      sort: page.sort,
      gallery: page.gallery.map((item) => ({
        id: item.id,
        objectId: item.object.id,
        altText: item.altText,
        sort: item.sort,
      })),
      documents: page.documents.map((item) => ({
        id: item.id,
        objectId: item.object.id,
        title: item.title,
        sort: item.sort,
      })),
    })
    savedSnapshot.value = JSON.stringify(draft)
    await navigateTo('/static-pages')
  } catch {
    saveError.value =
      'Не вдалося зберегти сторінку. Перевірте права, slug та ліміт меню.'
  } finally {
    saving.value = false
  }
}

function shouldLeave(): boolean {
  return (
    !hasChanges.value ||
    globalThis.confirm('Є незбережені зміни. Залишити сторінку без збереження?')
  )
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (!hasChanges.value) {
    return
  }
  event.preventDefault()
}

onBeforeRouteLeave(() => shouldLeave())
onMounted(() => globalThis.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() =>
  globalThis.removeEventListener('beforeunload', beforeUnload),
)
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy static-page-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ staticPagesFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">
          {{ isCreating ? 'Нова сторінка' : 'Редагування сторінки' }}
        </h1>
        <span class="dv-page-header__lead">
          Український матеріал для публічного розділу
          <code>/useful-info</code>.
        </span>
      </div>
      <UButton
        to="/static-pages"
        color="neutral"
        variant="ghost"
        leading-icon="i-lucide-arrow-left"
      >
        До списку
      </UButton>
    </header>

    <UAlert
      v-if="loadError || !initialData"
      color="error"
      variant="subtle"
      title="Форму не завантажено"
      description="Не вдалося отримати сторінку або перелік груп."
    />

    <form v-else class="static-page-form__body" @submit.prevent="save">
      <section>
        <div class="section-heading">
          <span>01</span>
          <div>
            <h2>Назва та маршрут</h2>
            <p>Slug утворює стабільну публічну адресу сторінки.</p>
          </div>
        </div>
        <div class="section-fields">
          <UFormField label="Назва сторінки" required>
            <UInput
              v-model="draft.title"
              maxlength="200"
              class="field-wide"
            />
          </UFormField>
          <UFormField
            label="Slug"
            hint="Латинські літери, цифри, дефіс або підкреслення"
            required
          >
            <UInput
              v-model="draft.slug"
              maxlength="120"
              placeholder="testova-storinka"
              class="field-wide"
            />
          </UFormField>
          <UFormField label="Група">
            <USelect
              :model-value="draft.groupId ?? 'none'"
              :items="groupOptions"
              value-key="value"
              class="field-wide"
              @update:model-value="syncGroup"
            />
          </UFormField>
          <UFormField label="Позиція">
            <UInput
              v-model.number="draft.sort"
              type="number"
              min="0"
              max="1000000"
            />
          </UFormField>
        </div>
      </section>

      <section>
        <div class="section-heading">
          <span>02</span>
          <div>
            <h2>Меню та стан</h2>
            <p>
              Публікація, архів і видалення виконуються окремими діями у списку.
            </p>
          </div>
        </div>
        <div class="section-fields">
          <div v-if="initialPage" class="lifecycle-note">
            <span>Поточний стан</span>
            <strong>
              {{
                initialPage.state === 'published'
                  ? 'Опубліковано'
                  : initialPage.state === 'archived'
                    ? 'Архів'
                    : 'Чернетка'
              }}
            </strong>
            <small>
              Збереження цієї форми не змінює публічну видимість.
            </small>
          </div>
          <div v-else class="lifecycle-note">
            <span>Початковий стан</span>
            <strong>Чернетка</strong>
            <small>
              Після створення опублікуйте сторінку зі списку.
            </small>
          </div>
          <UFormField label="Розширене меню">
            <USwitch v-model="draft.inMenu" label="Показувати в меню" />
          </UFormField>
          <UFormField label="Іконка меню">
            <UInput
              :model-value="draft.menuIcon ?? ''"
              maxlength="80"
              placeholder="info"
              @update:model-value="
                draft.menuIcon = String($event).trim() || null
              "
            />
          </UFormField>
        </div>
      </section>

      <section class="content-section">
        <div class="section-heading">
          <span>03</span>
          <div>
            <h2>Повний текст</h2>
            <p>
              Редактор зберігає структурований документ; HTML створює сервер.
            </p>
          </div>
        </div>
        <RichTextEditor v-model="draft.body" />
      </section>

      <section class="attachments-section">
        <div class="section-heading">
          <span>04</span>
          <div>
            <h2>Галерея та файли</h2>
            <p>
              Завантажені об’єкти стають частиною сторінки лише після
              збереження форми.
            </p>
          </div>
        </div>

        <div class="attachment-columns">
          <div class="attachment-panel">
            <div class="attachment-panel__heading">
              <div>
                <h3>Галерея</h3>
                <p>До 24 зображень.</p>
              </div>
              <label class="attachment-upload">
                <input
                  type="file"
                  accept="image/avif,image/gif,image/jpeg,image/png,image/webp"
                  :disabled="uploadingKind !== null"
                  @change="uploadAttachment('gallery', $event)"
                />
                <span>
                  {{
                    uploadingKind === 'gallery'
                      ? 'Завантаження…'
                      : 'Додати зображення'
                  }}
                </span>
              </label>
            </div>

            <article
              v-for="(item, index) in draft.gallery"
              :key="item.id ?? item.objectId"
              class="attachment-card"
            >
              <div class="attachment-card__summary">
                <strong>
                  {{
                    attachmentObject(item.objectId)?.originalName ??
                    'Зображення'
                  }}
                </strong>
                <small>
                  {{
                    attachmentObject(item.objectId)
                      ? formatFileSize(
                          attachmentObject(item.objectId)?.sizeBytes ?? 0,
                        )
                      : 'Збережений об’єкт'
                  }}
                </small>
              </div>
              <UFormField label="Опис зображення">
                <UInput
                  :model-value="item.altText ?? ''"
                  maxlength="400"
                  placeholder="Коротко опишіть зображення"
                  @update:model-value="
                    item.altText = String($event).trim() || null
                  "
                />
              </UFormField>
              <UFormField label="Позиція">
                <UInput
                  v-model.number="item.sort"
                  type="number"
                  min="0"
                  max="1000000"
                />
              </UFormField>
              <UButton
                type="button"
                color="error"
                variant="ghost"
                @click="removeGalleryItem(index)"
              >
                Прибрати
              </UButton>
            </article>
            <p v-if="draft.gallery.length === 0" class="attachment-empty">
              Зображень ще немає.
            </p>
          </div>

          <div class="attachment-panel">
            <div class="attachment-panel__heading">
              <div>
                <h3>Документи</h3>
                <p>До 24 вкладень.</p>
              </div>
              <label class="attachment-upload">
                <input
                  type="file"
                  :accept="uploadAccept"
                  :disabled="uploadingKind !== null"
                  @change="uploadAttachment('document', $event)"
                />
                <span>
                  {{
                    uploadingKind === 'document'
                      ? 'Завантаження…'
                      : 'Додати файл'
                  }}
                </span>
              </label>
            </div>

            <article
              v-for="(item, index) in draft.documents"
              :key="item.id ?? item.objectId"
              class="attachment-card"
            >
              <div class="attachment-card__summary">
                <strong>
                  {{
                    attachmentObject(item.objectId)?.originalName ?? 'Документ'
                  }}
                </strong>
                <small>
                  {{
                    attachmentObject(item.objectId)
                      ? formatFileSize(
                          attachmentObject(item.objectId)?.sizeBytes ?? 0,
                        )
                      : 'Збережений об’єкт'
                  }}
                </small>
              </div>
              <UFormField label="Назва посилання">
                <UInput
                  :model-value="item.title ?? ''"
                  maxlength="400"
                  placeholder="Назва для відвідувача"
                  @update:model-value="
                    item.title = String($event).trim() || null
                  "
                />
              </UFormField>
              <UFormField label="Позиція">
                <UInput
                  v-model.number="item.sort"
                  type="number"
                  min="0"
                  max="1000000"
                />
              </UFormField>
              <UButton
                type="button"
                color="error"
                variant="ghost"
                @click="removeDocument(index)"
              >
                Прибрати
              </UButton>
            </article>
            <p v-if="draft.documents.length === 0" class="attachment-empty">
              Вкладень ще немає.
            </p>
          </div>
        </div>

        <UAlert
          v-if="uploadError"
          color="error"
          variant="subtle"
          title="Файл не додано"
          :description="uploadError"
        />
      </section>

      <footer>
        <div aria-live="polite">
          <UAlert
            v-if="validationMessages.length > 0"
            color="warning"
            variant="subtle"
            title="Перевірте поля"
            :description="validationMessages.join(' ')"
          />
          <UAlert
            v-else-if="saveError"
            color="error"
            variant="subtle"
            title="Збереження не виконано"
            :description="saveError"
          />
          <p v-else-if="hasChanges">Є незбережені зміни.</p>
          <p v-else>Усі зміни збережено.</p>
        </div>
        <div class="form-actions">
          <UButton to="/static-pages" color="neutral" variant="ghost">
            Скасувати
          </UButton>
          <UButton
            type="submit"
            :loading="saving"
            :disabled="!hasChanges || saving"
          >
            {{ isCreating ? 'Створити сторінку' : 'Зберегти зміни' }}
          </UButton>
        </div>
      </footer>
    </form>
  </main>
</template>

<style scoped>
code {
  padding: 0.12em 0.35em;
  color: var(--dv-text);
  background: var(--dv-warning-soft);
  border-radius: var(--dv-radius-xs);
}

.static-page-form__body {
  overflow: hidden;
  background: white;
  border: var(--dv-border-width) solid var(--dv-border);
  box-shadow: var(--dv-shadow-md);
}

section {
  display: grid;
  grid-template-columns: minmax(210px, 0.72fr) minmax(0, 1.65fr);
  gap: clamp(30px, 6vw, 72px);
  padding: clamp(28px, 5vw, 48px);
}

section + section {
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.section-heading {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr);
  gap: var(--dv-space-2);
}

.section-heading > span {
  padding-top: var(--dv-space-1);
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.section-heading h2,
.section-heading p {
  margin: 0;
}

.section-heading h2 {
  font-size: var(--dv-text-lg);
}

.section-heading p {
  margin-top: var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
}

.section-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-5);
}

.section-fields > :nth-child(1),
.section-fields > :nth-child(2) {
  grid-column: 1 / -1;
}

.field-wide {
  width: 100%;
}

.lifecycle-note {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: auto 1fr;
  gap: var(--dv-space-1) var(--dv-space-3);
  align-items: baseline;
  padding: var(--dv-space-4) var(--dv-space-4);
  background: var(--dv-surface);
  border-left: 3px solid var(--dv-warning);
}

.lifecycle-note span,
.lifecycle-note small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.lifecycle-note strong {
  font-size: var(--dv-text-sm);
}

.lifecycle-note small {
  grid-column: 1 / -1;
}

.content-section {
  grid-template-columns: 1fr;
  gap: var(--dv-space-6);
}

.attachments-section {
  grid-template-columns: 1fr;
  gap: var(--dv-space-6);
}

.attachment-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

.attachment-panel {
  min-width: 0;
  padding: var(--dv-space-4);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
}

.attachment-panel__heading {
  display: flex;
  gap: var(--dv-space-4);
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: var(--dv-space-4);
}

.attachment-panel h3,
.attachment-panel p {
  margin: 0;
}

.attachment-panel h3 {
  font-size: var(--dv-text-md);
}

.attachment-panel__heading p,
.attachment-empty {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.attachment-upload {
  position: relative;
  display: inline-flex;
  flex: 0 0 auto;
  cursor: pointer;
}

.attachment-upload input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.attachment-upload span {
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-link);
  background: white;
  border: var(--dv-border-width) solid currentColor;
  border-radius: var(--dv-radius-xs);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.attachment-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 100px auto;
  gap: var(--dv-space-2);
  align-items: end;
  padding: var(--dv-space-3) 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.attachment-card__summary {
  display: grid;
  grid-column: 1 / -1;
  gap: 2px;
  min-width: 0;
}

.attachment-card__summary strong {
  overflow: hidden;
  font-size: var(--dv-text-sm);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-card__summary small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

footer {
  display: flex;
  gap: var(--dv-space-6);
  align-items: center;
  justify-content: space-between;
  padding: 20px clamp(28px, 5vw, 48px);
  background: var(--dv-surface-sunken);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

footer > div:first-child {
  min-width: 0;
  flex: 1 1 auto;
}

footer p {
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.form-actions {
  display: flex;
  gap: var(--dv-space-2);
  flex: 0 0 auto;
}

@media (max-width: 800px) {
  section {
    grid-template-columns: 1fr;
  }

  .attachment-columns {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 600px) {
  .static-page-form__heading,
  footer {
    align-items: stretch;
    flex-direction: column;
  }

  .section-fields {
    grid-template-columns: 1fr;
  }

  .section-fields > :nth-child(1),
  .section-fields > :nth-child(2) {
    grid-column: auto;
  }

  .form-actions {
    justify-content: flex-end;
  }

  .attachment-panel__heading,
  .attachment-card {
    align-items: stretch;
    grid-template-columns: 1fr;
  }
}
</style>
