<script setup lang="ts">
import { useRegisteredUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type {
  LandingAdminAppearance,
  LandingAdminGalleryItem,
  LandingAppearanceWrite,
  LandingGalleryItemWrite,
} from '@dosvit/contracts/landing'
import { computed, reactive, ref, watch } from 'vue'

import { useLandingClient } from '../../use-landing-client'

const props = defineProps<{
  appearance: LandingAdminAppearance
  gallery: readonly LandingAdminGalleryItem[]
}>()
const emit = defineEmits<{ saved: [] }>()
const client = useLandingClient()
const isSavingAppearance = ref(false)
const isSavingGallery = ref(false)
const uploading = ref<'cover' | 'gallery' | null>(null)
const actionError = ref<string | null>(null)
const uploadedObjectNames = reactive<Record<string, string>>({})

const appearanceForm = reactive<LandingAppearanceWrite>({
  emblemSize: 'large',
  titleSize: 'large',
  emblemAlignment: 'left',
  identitySurface: 'cover',
  informersSurface: 'separate',
  coverMode: 'single',
  coverObjectId: null,
  showCommunityHead: false,
  informerSize: 'medium',
  informerCardsHaveBackground: true,
  welcomeEnabled: false,
  welcomeText: null,
  shortcutCorner: 'medium',
  shortcutShape: 'square',
  shortcutSize: 'large',
  youtubeVideoId: null,
})
const galleryForm = ref<LandingGalleryItemWrite[]>([])
const appearanceDraft = useRegisteredUnsavedChanges(
  'landing-appearance',
  appearanceForm,
)
const galleryDraft = useRegisteredUnsavedChanges('landing-gallery', galleryForm)

const coverLabel = computed(() => {
  const objectId = appearanceForm.coverObjectId
  if (!objectId) return null
  return (
    uploadedObjectNames[objectId] ??
    (props.appearance.cover?.id === objectId
      ? props.appearance.cover.originalName
      : 'Завантажена обкладинка')
  )
})

const resetAppearance = (): void => {
  Object.assign(appearanceForm, {
    emblemSize: props.appearance.emblemSize,
    titleSize: props.appearance.titleSize,
    emblemAlignment: props.appearance.emblemAlignment,
    identitySurface: props.appearance.identitySurface,
    informersSurface: props.appearance.informersSurface,
    coverMode: props.appearance.coverMode,
    coverObjectId: props.appearance.cover?.id ?? null,
    showCommunityHead: props.appearance.showCommunityHead,
    informerSize: props.appearance.informerSize,
    informerCardsHaveBackground: props.appearance.informerCardsHaveBackground,
    welcomeEnabled: props.appearance.welcomeEnabled,
    welcomeText: props.appearance.welcomeText,
    shortcutCorner: props.appearance.shortcutCorner,
    shortcutShape: props.appearance.shortcutShape,
    shortcutSize: props.appearance.shortcutSize,
    youtubeVideoId: props.appearance.youtubeVideoId,
  })
  appearanceDraft.markSaved()
}

const resetGallery = (): void => {
  galleryForm.value = props.gallery.map((item) => ({
    id: item.id,
    objectId: item.object.id,
    altText: item.altText,
  }))
  galleryDraft.markSaved()
}

watch(
  () => props.appearance,
  () => {
    if (!appearanceDraft.hasChanges.value) {
      resetAppearance()
    }
  },
  { immediate: true, deep: true },
)
watch(
  () => props.gallery,
  () => {
    if (!galleryDraft.hasChanges.value) {
      resetGallery()
    }
  },
  { immediate: true, deep: true },
)

const errorMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : 'Не вдалося зберегти зміни.'

const nullableText = (value: string | null): string | null => {
  const normalized = value?.trim() ?? ''
  return normalized || null
}

const saveAppearance = async (): Promise<void> => {
  isSavingAppearance.value = true
  actionError.value = null
  try {
    await client.admin.updateAppearance({
      ...appearanceForm,
      coverObjectId: nullableText(appearanceForm.coverObjectId),
      welcomeText: nullableText(appearanceForm.welcomeText),
      youtubeVideoId: nullableText(appearanceForm.youtubeVideoId),
    })
    appearanceDraft.markSaved()
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    isSavingAppearance.value = false
  }
}

const selectedFile = (event: Event): File | null => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  return file
}

const uploadImage = async (
  event: Event,
  target: 'cover' | 'gallery',
): Promise<void> => {
  const file = selectedFile(event)
  if (!file) return
  if (!file.type.startsWith('image/')) {
    actionError.value = 'Оберіть файл зображення.'
    return
  }
  if (target === 'gallery' && galleryForm.value.length >= 4) return

  uploading.value = target
  actionError.value = null
  try {
    const object = await client.uploadImage(file)
    if (!object.mediaType.startsWith('image/')) {
      throw new Error('Сховище повернуло файл, який не є зображенням.')
    }
    uploadedObjectNames[object.id] = object.originalName
    if (target === 'cover') {
      appearanceForm.coverObjectId = object.id
    } else {
      galleryForm.value.push({
        id: crypto.randomUUID(),
        objectId: object.id,
        altText: object.originalName.replace(/\.[^.]+$/u, '').slice(0, 300),
      })
    }
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    uploading.value = null
  }
}

const galleryObjectLabel = (objectId: string): string =>
  uploadedObjectNames[objectId] ??
  props.gallery.find((item) => item.object.id === objectId)?.object
    .originalName ??
  'Збережене зображення'

const saveGallery = async (): Promise<void> => {
  isSavingGallery.value = true
  actionError.value = null
  try {
    await client.admin.gallery.replace({
      items: galleryForm.value.map((item) => ({
        ...item,
        altText: nullableText(item.altText),
      })),
    })
    galleryDraft.markSaved()
    emit('saved')
  } catch (cause) {
    actionError.value = errorMessage(cause)
  } finally {
    isSavingGallery.value = false
  }
}
</script>

<template>
  <div class="landing-admin-grid">
    <p v-if="actionError" class="landing-admin-alert" role="alert">
      {{ actionError }}
    </p>

    <form class="landing-admin-card" @submit.prevent="saveAppearance">
      <header>
        <span>01</span>
        <div>
          <h2>Герб і обкладинка</h2>
          <p>Налаштування головного візуального блоку.</p>
        </div>
      </header>
      <div class="landing-admin-fields">
        <label>
          <span>Розмір герба</span>
          <select v-model="appearanceForm.emblemSize">
            <option value="hidden">Не показувати</option>
            <option value="small">Малий</option>
            <option value="medium">Середній</option>
            <option value="large">Великий</option>
          </select>
        </label>
        <label>
          <span>Розмір назви</span>
          <select v-model="appearanceForm.titleSize">
            <option value="small">Малий</option>
            <option value="medium">Середній</option>
            <option value="large">Великий</option>
          </select>
        </label>
        <label>
          <span>Вирівнювання</span>
          <select v-model="appearanceForm.emblemAlignment">
            <option value="left">Ліворуч</option>
            <option value="center">По центру</option>
          </select>
        </label>
        <label>
          <span>Тип обкладинки</span>
          <select v-model="appearanceForm.coverMode">
            <option value="single">Одне зображення</option>
            <option value="slider">Галерея</option>
            <option value="video">YouTube-відео</option>
          </select>
        </label>
        <div class="is-wide landing-admin-upload">
          <span>Обкладинка</span>
          <p v-if="coverLabel">{{ coverLabel }}</p>
          <p v-else>Зображення не вибрано.</p>
          <div>
            <label class="landing-admin-file-button">
              <span>{{ uploading === 'cover' ? 'Завантажуємо…' : 'Завантажити зображення' }}</span>
              <input type="file" accept="image/avif,image/gif,image/jpeg,image/png,image/webp" :disabled="uploading !== null" @change="uploadImage($event, 'cover')" />
            </label>
            <button v-if="appearanceForm.coverObjectId" type="button" class="is-secondary" @click="appearanceForm.coverObjectId = null">Прибрати</button>
          </div>
        </div>
        <label>
          <span>YouTube video ID</span>
          <input
            v-model="appearanceForm.youtubeVideoId"
            type="text"
            maxlength="11"
            placeholder="11 символів"
          />
        </label>
        <label class="is-check">
          <input
            v-model="appearanceForm.showCommunityHead"
            type="checkbox"
          />
          <span>Показувати голову громади</span>
        </label>
      </div>

      <header>
        <span>02</span>
        <div>
          <h2>Інформери й плитки</h2>
          <p>Розміщення та форма елементів.</p>
        </div>
      </header>
      <div class="landing-admin-fields">
        <label>
          <span>Назва громади</span>
          <select v-model="appearanceForm.identitySurface">
            <option value="cover">На обкладинці</option>
            <option value="separate">Окремим блоком</option>
          </select>
        </label>
        <label>
          <span>Інформери</span>
          <select v-model="appearanceForm.informersSurface">
            <option value="cover">На обкладинці</option>
            <option value="separate">Окремим блоком</option>
          </select>
        </label>
        <label>
          <span>Розмір інформерів</span>
          <select v-model="appearanceForm.informerSize">
            <option value="small">Малий</option>
            <option value="medium">Середній</option>
            <option value="large">Великий</option>
          </select>
        </label>
        <label class="is-check">
          <input
            v-model="appearanceForm.informerCardsHaveBackground"
            type="checkbox"
          />
          <span>Підкладка інформерів</span>
        </label>
        <label>
          <span>Кути плиток</span>
          <select v-model="appearanceForm.shortcutCorner">
            <option value="sharp">Прямі</option>
            <option value="medium">Середні</option>
            <option value="rounded">Заокруглені</option>
          </select>
        </label>
        <label>
          <span>Форма плиток</span>
          <select v-model="appearanceForm.shortcutShape">
            <option value="square">Квадратна</option>
            <option value="rectangular">Прямокутна</option>
          </select>
        </label>
        <label>
          <span>Розмір плиток</span>
          <select v-model="appearanceForm.shortcutSize">
            <option value="small">Малий</option>
            <option value="large">Великий</option>
          </select>
        </label>
      </div>

      <header>
        <span>03</span>
        <div>
          <h2>Вітальний текст</h2>
          <p>Звичайний текст без HTML-розмітки.</p>
        </div>
      </header>
      <label class="is-check">
        <input v-model="appearanceForm.welcomeEnabled" type="checkbox" />
        <span>Показувати вітання</span>
      </label>
      <label class="landing-admin-textarea">
        <span>Текст, до 300 символів</span>
        <textarea
          v-model="appearanceForm.welcomeText"
          maxlength="300"
          rows="4"
        />
      </label>

      <button type="submit" :disabled="isSavingAppearance || uploading !== null">
        {{
          isSavingAppearance
            ? 'Зберігаємо…'
            : 'Зберегти зовнішній вигляд'
        }}
      </button>
    </form>

    <form class="landing-admin-card" @submit.prevent="saveGallery">
      <header>
        <span>04</span>
        <div>
          <h2>Галерея обкладинки</h2>
          <p>До чотирьох зображень для слайдера.</p>
        </div>
      </header>
      <div
        v-for="(item, index) in galleryForm"
        :key="item.id"
        class="landing-admin-gallery-row"
      >
        <strong>{{ index + 1 }}</strong>
        <div class="landing-admin-gallery-file"><span>Зображення</span><strong>{{ galleryObjectLabel(item.objectId) }}</strong></div>
        <label>
          <span>Альтернативний текст</span>
          <input v-model="item.altText" type="text" maxlength="300" />
        </label>
        <button
          type="button"
          class="is-secondary"
          @click="galleryForm.splice(index, 1)"
        >
          Прибрати
        </button>
      </div>
      <div class="landing-admin-actions">
        <label class="landing-admin-file-button">
          <span>{{ uploading === 'gallery' ? 'Завантажуємо…' : 'Додати зображення' }}</span>
          <input type="file" accept="image/avif,image/gif,image/jpeg,image/png,image/webp" :disabled="uploading !== null || galleryForm.length >= 4" @change="uploadImage($event, 'gallery')" />
        </label>
        <button type="submit" :disabled="isSavingGallery || uploading !== null">
          {{ isSavingGallery ? 'Зберігаємо…' : 'Зберегти галерею' }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.landing-admin-grid {
  display: grid;
  gap: var(--dv-space-6);
}

.landing-admin-alert {
  padding: var(--dv-space-3) var(--dv-space-4);
  margin: 0;
  border-left: 4px solid var(--dv-accent);
  color: var(--dv-text);
  background: var(--dv-accent-soft);
}

.landing-admin-card {
  display: grid;
  gap: var(--dv-space-6);
  padding: var(--dv-space-6);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.landing-admin-card header {
  display: flex;
  gap: var(--dv-space-3);
  align-items: start;
}

.landing-admin-card header > span {
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.landing-admin-card h2,
.landing-admin-card p {
  margin: 0;
}

.landing-admin-card header p {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.landing-admin-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

label {
  display: grid;
  gap: var(--dv-space-2);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

label.is-wide {
  grid-column: 1 / -1;
}

.landing-admin-upload {
  display: grid;
  gap: var(--dv-space-2);
}

.landing-admin-upload > p {
  color: var(--dv-text-muted);
}

.landing-admin-upload > div {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
}

.landing-admin-file-button {
  width: fit-content;
}

.landing-admin-file-button > span {
  padding: var(--dv-space-3) var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-accent);
  color: var(--dv-accent-contrast);
  background: var(--dv-accent);
  cursor: pointer;
}

.landing-admin-file-button:has(input:disabled) > span {
  cursor: not-allowed;
  opacity: 0.55;
}

.landing-admin-file-button input {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  opacity: 0;
}

label.is-check {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
}

input,
select,
textarea {
  min-width: 0;
  padding: var(--dv-space-3) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 0;
  color: inherit;
  background: var(--dv-surface);
}

label.is-check input {
  width: 18px;
  height: 18px;
}

.landing-admin-textarea {
  display: grid;
}

button {
  width: fit-content;
  padding: var(--dv-space-3) var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-accent);
  color: var(--dv-accent-contrast);
  font-weight: var(--dv-weight-bold);
  background: var(--dv-accent);
  cursor: pointer;
}

button.is-secondary {
  color: var(--dv-text);
  background: transparent;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.landing-admin-gallery-row {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: var(--dv-space-3);
  align-items: end;
  padding-top: var(--dv-space-3);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.landing-admin-gallery-file {
  display: grid;
  gap: var(--dv-space-2);
}

.landing-admin-gallery-file > span {
  font-size: var(--dv-text-xs);
}

.landing-admin-gallery-file > strong {
  overflow-wrap: anywhere;
}

.landing-admin-gallery-row > strong {
  align-self: center;
  color: var(--dv-accent);
}

.landing-admin-actions {
  display: flex;
  gap: var(--dv-space-2);
  justify-content: space-between;
}

@media (max-width: 720px) {
  .landing-admin-fields,
  .landing-admin-gallery-row {
    grid-template-columns: 1fr;
  }

  label.is-wide {
    grid-column: auto;
  }
}
</style>
