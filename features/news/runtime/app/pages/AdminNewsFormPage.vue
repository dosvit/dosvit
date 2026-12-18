<script setup lang="ts">
import { describeMutationFailure } from '@dosvit/admin-forms/mutation-failure'
import {
  emptyNewsTiptapDocument,
  type NewsArticleWrite,
  newsArticleWriteSchema,
} from '@dosvit/contracts/news'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import { newsFeatureDefinition } from '../../../definition'
import { useNewsClient } from '../../use-news-client'

const route = useRoute()
const client = useNewsClient()
const articleId =
  typeof route.params.articleId === 'string' ? route.params.articleId : null
const isCreating = articleId === null
type GalleryWrite = NewsArticleWrite['gallery'][number]
const { data: initialData, error: loadError } = await useAsyncData(
  `news-admin-form:${articleId ?? 'new'}`,
  async () => {
    const [references, article] = await Promise.all([
      client.admin.references({}),
      articleId ? client.admin.get({ id: articleId }) : Promise.resolve(null),
    ])
    return { references, article }
  },
)

const initialArticle = initialData.value?.article
const fallbackCategory =
  initialData.value?.references.categories.find((category) => category.isActive)
    ?.id ?? ''
const draft = reactive<NewsArticleWrite>({
  slug: initialArticle?.slug ?? '',
  title: initialArticle?.title ?? '',
  teaser: initialArticle?.teaser ?? '',
  categoryId: initialArticle?.category.id ?? fallbackCategory,
  tagIds: initialArticle?.tags.map((tag) => tag.id) ?? [],
  body: initialArticle?.body ?? structuredClone(emptyNewsTiptapDocument),
  coverObjectId: initialArticle?.cover?.id ?? null,
  gallery:
    initialArticle?.gallery.map((item) => ({
      id: item.id,
      objectId: item.object.id,
      caption: item.caption,
      sortOrder: item.sortOrder,
    })) ?? [],
  documentIds: initialArticle?.documents.map((document) => document.id) ?? [],
  isPinned: initialArticle?.isPinned ?? false,
  isHighlighted: initialArticle?.isHighlighted ?? false,
})
const savedSnapshot = ref(JSON.stringify(draft))
const validationMessages = ref<string[]>([])
const saveError = ref('')
const saving = ref(false)
const uploading = ref(false)
const uploadedObjectNames = reactive<Record<string, string>>(
  Object.fromEntries([
    ...(initialArticle?.cover
      ? [[initialArticle.cover.id, initialArticle.cover.originalName]]
      : []),
    ...(initialArticle?.gallery.map((item) => [
      item.object.id,
      item.object.originalName,
    ]) ?? []),
  ]),
)
const canEdit = computed(() => isCreating || initialArticle?.state === 'draft')

/*
 * The read-only notice used to tell the editor to unpublish first and leave
 * them to find the list to do it. The transition it names is offered here;
 * the page then reloads so the form starts again from the draft.
 */
const reopening = ref(false)
const reopenError = ref('')
async function reopenForEditing(): Promise<void> {
  if (!articleId || !initialArticle) {
    return
  }
  const archived = initialArticle.state === 'archived'
  if (
    !archived &&
    !globalThis.confirm(
      `Зняти «${initialArticle.title}» з публікації? Матеріал зникне з сайту до повторної публікації.`,
    )
  ) {
    return
  }
  reopening.value = true
  reopenError.value = ''
  try {
    await (archived
      ? client.admin.restore({ id: articleId })
      : client.admin.unpublish({ id: articleId }))
    window.location.reload()
  } catch (error) {
    reopenError.value = describeMutationFailure(error, {
      conflict: 'Стан матеріалу вже змінився. Оновіть сторінку.',
      fallback:
        'Не вдалося відкрити матеріал для редагування. Спробуйте ще раз.',
    })
    reopening.value = false
  }
}
const hasChanges = computed(
  () => canEdit.value && JSON.stringify(draft) !== savedSnapshot.value,
)
const categoryOptions = computed(() =>
  (initialData.value?.references.categories ?? [])
    .filter(
      (category) =>
        category.isActive || category.id === initialArticle?.category.id,
    )
    .map((category) => ({
      label: category.isActive
        ? category.label
        : `${category.label} · неактивна`,
      value: category.id,
    })),
)

function toggleTag(tagId: string, checked: boolean): void {
  draft.tagIds = checked
    ? [...new Set([...draft.tagIds, tagId])]
    : draft.tagIds.filter((id) => id !== tagId)
}

function toggleDocument(documentId: string, checked: boolean): void {
  draft.documentIds = checked
    ? [...new Set([...draft.documentIds, documentId])]
    : draft.documentIds.filter((id) => id !== documentId)
}

function selectedFile(event: Event): File | null {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  return file
}

async function uploadCover(event: Event): Promise<void> {
  const file = selectedFile(event)
  if (!file) return
  uploading.value = true
  saveError.value = ''
  try {
    const object = await client.uploadObject(file)
    if (!object.mediaType.startsWith('image/')) {
      saveError.value = 'Обкладинка має бути зображенням.'
      return
    }
    draft.coverObjectId = object.id
    uploadedObjectNames[object.id] = object.originalName
  } catch {
    saveError.value = 'Зображення не завантажено.'
  } finally {
    uploading.value = false
  }
}

async function uploadGalleryImage(event: Event): Promise<void> {
  const file = selectedFile(event)
  if (!file) return
  uploading.value = true
  saveError.value = ''
  try {
    const object = await client.uploadObject(file)
    if (!object.mediaType.startsWith('image/')) {
      saveError.value = 'До галереї можна додавати лише зображення.'
      return
    }
    const item: GalleryWrite = {
      objectId: object.id,
      caption: null,
      sortOrder: draft.gallery.length,
    }
    draft.gallery.push(item)
    uploadedObjectNames[object.id] = object.originalName
  } catch {
    saveError.value = 'Зображення галереї не завантажено.'
  } finally {
    uploading.value = false
  }
}

function removeGalleryItem(index: number): void {
  draft.gallery.splice(index, 1)
  draft.gallery.forEach((item, position) => {
    item.sortOrder = position
  })
}

function setPinned(value: boolean): void {
  draft.isPinned = value
  if (value) {
    draft.isHighlighted = false
  }
}

function setHighlighted(value: boolean): void {
  draft.isHighlighted = value
  if (value) {
    draft.isPinned = false
  }
}

async function save(): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  const parsed = newsArticleWriteSchema.safeParse(draft)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map((issue) => issue.message)
    return
  }

  saving.value = true
  try {
    const article = isCreating
      ? await client.admin.create(parsed.data)
      : await client.admin.update({ id: articleId, ...parsed.data })
    Object.assign(draft, {
      slug: article.slug,
      title: article.title,
      teaser: article.teaser,
      categoryId: article.category.id,
      tagIds: article.tags.map((tag) => tag.id),
      body: article.body,
      coverObjectId: article.cover?.id ?? null,
      gallery: article.gallery.map((item) => ({
        id: item.id,
        objectId: item.object.id,
        caption: item.caption,
        sortOrder: item.sortOrder,
      })),
      documentIds: article.documents.map((document) => document.id),
      isPinned: article.isPinned,
      isHighlighted: article.isHighlighted,
    })
    savedSnapshot.value = JSON.stringify(draft)
    await navigateTo('/news')
  } catch {
    saveError.value =
      'Не вдалося зберегти матеріал. Перевірте slug, категорію, права та стан.'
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
  <main class="dv-page is-wide dv-stack is-cozy news-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ newsFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">{{ isCreating ? 'Нова новина' : 'Матеріал новини' }}</h1>
        <span class="dv-page-header__lead">
          Український матеріал для публічної адреси
          <code>/news/:slug</code>.
        </span>
      </div>
      <UButton
        to="/news"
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
      description="Не вдалося отримати матеріал або довідники."
    />

    <form v-else class="news-form__body" @submit.prevent="save">
      <UAlert
        v-if="!canEdit"
        class="news-form__readonly"
        color="warning"
        variant="subtle"
        title="Матеріал доступний лише для перегляду"
        :description="
          reopenError ||
          (initialArticle?.state === 'archived'
            ? 'Архівний матеріал можна змінити, відновивши його як чернетку.'
            : 'Опублікований матеріал можна змінити, повернувши його в чернетки. До повторної публікації він не показуватиметься на сайті.')
        "
      >
        <template #actions>
          <UButton
            type="button"
            size="sm"
            icon="i-lucide-pencil"
            :loading="reopening"
            @click="reopenForEditing"
          >
            {{
              initialArticle?.state === 'archived'
                ? 'Відновити й редагувати'
                : 'Зняти з публікації й редагувати'
            }}
          </UButton>
        </template>
      </UAlert>

      <section>
        <div class="section-heading">
          <span>01</span>
          <div>
            <h2>Заголовок і маршрут</h2>
            <p>Slug є стабільною адресою; дата не додається автоматично.</p>
          </div>
        </div>
        <div class="section-fields">
          <UFormField label="Заголовок" required>
            <UInput
              v-model="draft.title"
              maxlength="300"
              :disabled="!canEdit"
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
              maxlength="160"
              placeholder="testova-novyna"
              :disabled="!canEdit"
              class="field-wide"
            />
          </UFormField>
          <UFormField label="Короткий анонс" required>
            <UTextarea
              v-model="draft.teaser"
              maxlength="600"
              :rows="4"
              :disabled="!canEdit"
              class="field-wide"
            />
          </UFormField>
        </div>
      </section>

      <section>
        <div class="section-heading">
          <span>02</span>
          <div>
            <h2>Класифікація</h2>
            <p>Категорія обов’язкова; теги пов’язують тематичні матеріали.</p>
          </div>
        </div>
        <div class="section-fields">
          <UFormField label="Категорія" required>
            <USelect
              v-model="draft.categoryId"
              :items="categoryOptions"
              value-key="value"
              :disabled="!canEdit"
              class="field-wide"
            />
          </UFormField>
          <fieldset class="tag-picker" :disabled="!canEdit">
            <legend>Теги</legend>
            <label
              v-for="tag in initialData.references.tags"
              :key="tag.id"
            >
              <input
                type="checkbox"
                :checked="draft.tagIds.includes(tag.id)"
                @change="
                  toggleTag(
                    tag.id,
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              <i :style="{ background: tag.color ?? '#9ca3af' }" />
              <span>{{ tag.label }}</span>
            </label>
          </fieldset>
        </div>
      </section>

      <section>
        <div class="section-heading">
          <span>03</span>
          <div>
            <h2>Редакційний акцент</h2>
            <p>
              У громаді може бути лише одна закріплена новина. Закріплення та
              виділення взаємовиключні.
            </p>
          </div>
        </div>
        <div class="section-fields section-fields--switches">
          <UFormField label="Закріплення">
            <USwitch
              :model-value="draft.isPinned"
              label="Показувати першою"
              :disabled="!canEdit"
              @update:model-value="setPinned"
            />
          </UFormField>
          <UFormField label="Виділення">
            <USwitch
              :model-value="draft.isHighlighted"
              label="Візуально виділити"
              :disabled="!canEdit"
              @update:model-value="setHighlighted"
            />
          </UFormField>
          <div v-if="initialArticle" class="lifecycle-note">
            <span>Поточний стан</span>
            <strong>
              {{
                initialArticle.state === 'published'
                  ? 'Опубліковано'
                  : initialArticle.state === 'archived'
                    ? 'Архів'
                    : 'Чернетка'
              }}
            </strong>
            <small>
              {{
                initialArticle.publishedAt
                  ? new Intl.DateTimeFormat('uk-UA', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone: 'Europe/Kyiv',
                    }).format(new Date(initialArticle.publishedAt))
                  : 'Ще не публікувалася'
              }}
            </small>
          </div>
        </div>
      </section>

      <section class="content-section">
        <div class="section-heading">
          <span>04</span>
          <div>
            <h2>Повний текст</h2>
            <p>Вміст безпечно підготується для публікації після збереження.</p>
          </div>
        </div>
        <RichTextEditor
          v-if="canEdit"
          v-model="draft.body"
          managed-images
          :upload-image="client.uploadObject"
        />
        <div
          v-else-if="initialArticle"
          class="news-form__preview"
          v-html="initialArticle.bodyHtml"
        />
      </section>

      <section>
        <div class="section-heading">
          <span>05</span>
          <div>
            <h2>Медіа й документи</h2>
            <p>
              Зображення зберігаються у спільному S3-сумісному сховищі, а
              документи приєднуються стабільними ідентифікаторами.
            </p>
          </div>
        </div>
        <div class="section-fields media-fields">
          <fieldset :disabled="!canEdit || uploading" class="media-picker">
            <legend>Обкладинка</legend>
            <p v-if="draft.coverObjectId">
              {{ uploadedObjectNames[draft.coverObjectId] ?? draft.coverObjectId }}
            </p>
            <p v-else>Обкладинку не вибрано.</p>
            <label v-if="canEdit" class="file-control">
              <span>{{ uploading ? 'Завантаження…' : 'Вибрати зображення' }}</span>
              <input
                type="file"
                accept="image/avif,image/gif,image/jpeg,image/png,image/webp"
                :disabled="uploading"
                @change="uploadCover"
              />
            </label>
            <UButton
              v-if="canEdit && draft.coverObjectId"
              type="button"
              color="neutral"
              variant="ghost"
              size="xs"
              @click="draft.coverObjectId = null"
            >
              Прибрати обкладинку
            </UButton>
          </fieldset>

          <fieldset :disabled="!canEdit || uploading" class="media-picker">
            <legend>Галерея</legend>
            <label v-if="canEdit" class="file-control">
              <span>{{ uploading ? 'Завантаження…' : 'Додати зображення' }}</span>
              <input
                type="file"
                accept="image/avif,image/gif,image/jpeg,image/png,image/webp"
                :disabled="uploading"
                @change="uploadGalleryImage"
              />
            </label>
            <ol v-if="draft.gallery.length" class="gallery-editor">
              <li v-for="(item, index) in draft.gallery" :key="item.id ?? item.objectId">
                <strong>{{ uploadedObjectNames[item.objectId] ?? item.objectId }}</strong>
                <UInput
                  v-model="item.caption"
                  maxlength="300"
                  placeholder="Підпис до фото"
                  :disabled="!canEdit"
                />
                <UButton
                  v-if="canEdit"
                  type="button"
                  color="error"
                  variant="ghost"
                  size="xs"
                  @click="removeGalleryItem(index)"
                >
                  Вилучити
                </UButton>
              </li>
            </ol>
            <p v-else>Галерея порожня.</p>
          </fieldset>

          <fieldset class="tag-picker document-picker" :disabled="!canEdit">
            <legend>Пов’язані документи</legend>
            <label
              v-for="document in initialData.references.documents"
              :key="document.id"
            >
              <input
                type="checkbox"
                :checked="draft.documentIds.includes(document.id)"
                @change="
                  toggleDocument(
                    document.id,
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              <span>
                <strong>{{ document.title }}</strong>
                <small>{{ document.number ?? 'Без номера' }}</small>
              </span>
            </label>
          </fieldset>
        </div>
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
          <p v-else-if="canEdit">Усі зміни збережено.</p>
          <p v-else>Публікація та архів керуються зі списку.</p>
        </div>
        <div class="form-actions">
          <UButton to="/news" color="neutral" variant="ghost">
            {{ canEdit ? 'Скасувати' : 'Закрити' }}
          </UButton>
          <UButton
            v-if="canEdit"
            type="submit"
            :loading="saving"
            :disabled="!hasChanges || saving"
          >
            {{ isCreating ? 'Створити чернетку' : 'Зберегти зміни' }}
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

.news-form__body {
  overflow: hidden;
  background: white;
  border: var(--dv-border-width) solid var(--ui-border);
  box-shadow: var(--dv-shadow-md);
}

.news-form__readonly {
  margin: var(--dv-space-6) var(--dv-space-6) 0;
}

section {
  display: grid;
  grid-template-columns: minmax(210px, 0.72fr) minmax(0, 1.65fr);
  gap: clamp(30px, 6vw, 72px);
  padding: clamp(28px, 5vw, 48px);
}

section + section {
  border-top: var(--dv-border-width) solid var(--ui-border);
}

.section-heading {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr);
  gap: var(--dv-space-2);
}

.section-heading > span {
  padding-top: var(--dv-space-1);
  color: var(--ui-primary);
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
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
}

.section-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-5);
}

.section-fields > :first-child,
.section-fields > :nth-child(3),
.field-wide,
.tag-picker,
.lifecycle-note {
  grid-column: 1 / -1;
}

.section-fields--switches > :first-child,
.section-fields--switches > :nth-child(2) {
  grid-column: auto;
}

.tag-picker {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-2);
  margin: 0;
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--ui-border);
}

.tag-picker legend {
  padding: 0 var(--dv-space-1);
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.tag-picker label {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  padding: var(--dv-space-2);
  font-size: var(--dv-text-sm);
  cursor: pointer;
}

.tag-picker i {
  width: 8px;
  height: 8px;
}

.media-fields,
.media-picker,
.document-picker {
  grid-column: 1 / -1;
}

.media-picker {
  display: grid;
  gap: var(--dv-space-3);
  margin: 0;
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--ui-border);
}

.media-picker legend {
  padding: 0 var(--dv-space-1);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.media-picker p {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.file-control {
  display: inline-flex;
  width: fit-content;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: white;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
  background: var(--ui-primary);
}

.file-control input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

.gallery-editor {
  display: grid;
  gap: var(--dv-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.gallery-editor li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(180px, 1fr) auto;
  gap: var(--dv-space-2);
  align-items: center;
  padding: var(--dv-space-2);
  background: var(--ui-bg-muted);
}

.gallery-editor strong,
.document-picker strong,
.document-picker small {
  display: block;
}

.gallery-editor strong {
  overflow: hidden;
  font-size: var(--dv-text-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.document-picker small {
  margin-top: var(--dv-space-1);
  color: var(--ui-text-muted);
}

.lifecycle-note {
  padding: var(--dv-space-4) var(--dv-space-4);
  background: var(--ui-bg-muted);
}

.lifecycle-note span,
.lifecycle-note strong,
.lifecycle-note small {
  display: block;
}

.lifecycle-note span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
  text-transform: uppercase;
}

.lifecycle-note strong {
  margin-top: var(--dv-space-1);
}

.lifecycle-note small {
  margin-top: var(--dv-space-1);
  color: var(--ui-text-muted);
}

.content-section {
  grid-template-columns: 1fr;
}

.news-form__preview {
  padding: var(--dv-space-6);
  color: var(--ui-text);
  line-height: var(--dv-leading-relaxed);
  background: var(--ui-bg-muted);
  border: var(--dv-border-width) solid var(--ui-border);
}

.news-form__preview :deep(p:first-child) {
  margin-top: 0;
}

footer {
  display: flex;
  gap: var(--dv-space-6);
  align-items: center;
  justify-content: space-between;
  padding: 24px clamp(28px, 5vw, 48px);
  background: var(--ui-bg-muted);
  border-top: var(--dv-border-width) solid var(--ui-border);
}

footer p {
  margin: 0;
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

.form-actions {
  display: flex;
  gap: var(--dv-space-2);
}

@media (max-width: 760px) {


  section {
    grid-template-columns: 1fr;
  }

  .section-fields,
  .tag-picker {
    grid-template-columns: 1fr;
  }

  .gallery-editor li {
    grid-template-columns: 1fr;
  }

  .section-fields--switches > :first-child,
  .section-fields--switches > :nth-child(2) {
    grid-column: 1 / -1;
  }

  footer {
    align-items: stretch;
    flex-direction: column;
  }

  .form-actions {
    justify-content: flex-end;
  }
}
</style>
