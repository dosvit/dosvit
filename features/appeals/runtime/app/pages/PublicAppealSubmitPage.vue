<script setup lang="ts">
import {
  type AppealMineDetail,
  type AppealType,
  appealCreateMineSchema,
} from '@dosvit/contracts/appeals'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import RichTextEditor from '@dosvit/rich-text/vue'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@dosvit/ui/components/select'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'

import {
  appealTypeLabels,
  createEmptyAppealDocument,
  formatAppealBytes,
} from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealStatusBadge from '../components/AppealStatusBadge.vue'
import AppealsPublicNav from '../components/AppealsPublicNav.vue'

const client = useAppealsClient()
const {
  data: catalogue,
  error: loadError,
  pending,
  refresh,
} = await useAsyncData('appeals-submit-references', async () => {
  const topics = await client.public.topics({})
  return { topics }
})

type AppealUploadRole = 'cover' | 'gallery' | 'video' | 'document'
type AppealUpload = {
  readonly object: ReadyStoredObject
  readonly role: AppealUploadRole
}

const maximumUploadCount = 5
const maximumUploadBytes = 10 * 1024 * 1024
const acceptedUploadTypes = new Set([
  'image/jpeg',
  'image/png',
  'video/mp4',
  'application/pdf',
])

const type = ref<AppealType>('application')
const topicId = ref('')
const isPublic = ref(false)
const body = ref<TiptapDocument>(createEmptyAppealDocument())
const addressKind = ref<
  'none' | 'profile-registration' | 'profile-living' | 'custom'
>('none')
const customAddress = ref('')
const submitting = ref(false)
const validationMessages = ref<string[]>([])
const submitError = ref('')
const created = ref<AppealMineDetail | null>(null)
const uploads = ref<AppealUpload[]>([])
const uploading = ref(false)

const canSubmit = computed(
  () =>
    Boolean(catalogue.value?.topics.length) &&
    !pending.value &&
    !uploading.value,
)
const uploadedBytes = computed(() =>
  uploads.value.reduce((total, item) => total + item.object.sizeBytes, 0),
)
const canUpload = computed(
  () =>
    !uploading.value &&
    uploads.value.length < maximumUploadCount &&
    uploadedBytes.value < maximumUploadBytes,
)

const roleForObject = (object: ReadyStoredObject): AppealUploadRole | null => {
  if (object.mediaType === 'image/jpeg' || object.mediaType === 'image/png') {
    return uploads.value.some(({ role }) => role === 'cover')
      ? 'gallery'
      : 'cover'
  }
  if (object.mediaType === 'video/mp4') return 'video'
  if (object.mediaType === 'application/pdf') return 'document'
  return null
}

const upload = async (event: Event): Promise<void> => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  submitError.value = ''
  const mediaType = file.type.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  if (!acceptedUploadTypes.has(mediaType)) {
    submitError.value =
      'Цей формат не підтримується. Додайте JPEG, PNG, MP4 або PDF.'
    return
  }
  if (uploads.value.length >= maximumUploadCount) {
    submitError.value = 'До одного звернення можна додати не більше 5 файлів.'
    return
  }
  if (uploadedBytes.value + file.size > maximumUploadBytes) {
    submitError.value = 'Загальний розмір вкладень не може перевищувати 10 МБ.'
    return
  }

  uploading.value = true
  try {
    const object = await client.uploadObject(file)
    const role = roleForObject(object)
    if (
      role === null ||
      uploads.value.length >= maximumUploadCount ||
      uploadedBytes.value + object.sizeBytes > maximumUploadBytes
    ) {
      submitError.value =
        'Сховище повернуло файл, який не відповідає правилам звернень.'
      return
    }
    uploads.value.push({ object, role })
  } catch {
    submitError.value =
      'Файл не завантажено. Увійдіть до кабінету, перевірте формат і загальний розмір до 10 МБ.'
  } finally {
    uploading.value = false
  }
}

const removeUpload = (index: number): void => {
  uploads.value.splice(index, 1)
  submitError.value = ''
}

const submit = async (): Promise<void> => {
  validationMessages.value = []
  submitError.value = ''
  const address =
    addressKind.value === 'custom'
      ? {
          kind: 'custom' as const,
          address: {
            displayLabel: customAddress.value.trim(),
            provider: 'manual' as const,
            providerPlaceId: null,
            country: 'Україна',
            countryCode: 'UA',
            region: null,
            district: null,
            locality: null,
            street: null,
            building: null,
            apartment: null,
            postcode: null,
            latitude: null,
            longitude: null,
            territorialUnitId: null,
          },
        }
      : { kind: addressKind.value }
  const cover = uploads.value.find(({ role }) => role === 'cover')
  const filesFor = (role: Exclude<AppealUploadRole, 'cover'>) =>
    uploads.value
      .filter((item) => item.role === role)
      .map(({ object }, position) => ({
        objectId: object.id,
        title: object.originalName.slice(0, 300),
        position,
      }))
  const parsed = appealCreateMineSchema.safeParse({
    type: type.value,
    topicId: topicId.value,
    isPublic: isPublic.value,
    body: body.value,
    address,
    coverObjectId: cover?.object.id ?? null,
    gallery: filesFor('gallery'),
    videos: filesFor('video'),
    documents: filesFor('document'),
  })
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'форма'}: ${issue.message}`,
    )
    return
  }
  submitting.value = true
  try {
    created.value = await client.member.createMine(parsed.data)
  } catch {
    submitError.value =
      'Звернення не подано. Перевірте вхід до кабінету, профіль, обов’язкові контакти й адресу.'
  } finally {
    submitting.value = false
  }
}

useHead({ title: 'Подати звернення · DOSVIT' })
</script>

<template>
  <main class="appeal-submit">
    <AppealsPublicNav />
    <header>
      <p>Онлайн-приймальня</p>
      <h1>Подати звернення</h1>
      <span>Для подання потрібен вхід і членство в організації вашої громади.</span>
    </header>

    <section v-if="created" class="dv-notice is-success" aria-live="polite">
      <span aria-hidden="true"><Icon name="lucide:check" /></span>
      <div>
        <p>Звернення зареєстровано</p>
        <h2>{{ created.number }}</h2>
        <AppealStatusBadge :behavior="created.status.behavior" :label="created.status.label" />
        <p v-if="created.isPublic">
          Після перевірки публічності звернення доступне у відкритому журналі.
        </p>
        <p v-else>
          Звернення приватне. Його зміст бачите лише ви та уповноважені працівники громади.
        </p>
        <NuxtLink v-if="created.isPublic" class="dv-section-header__action" :to="created.publicPath">Відкрити звернення <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink>
        <NuxtLink v-else class="dv-section-header__action" to="/appeals">До розділу звернень <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink>
      </div>
    </section>

    <p v-else-if="pending" class="dv-state" aria-live="polite">Готуємо форму…</p>
    <section v-else-if="loadError" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Форма недоступна</h2>
      <p class="dv-empty__text">Модуль може бути вимкнений або дані громади не завантажено.</p>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
    </section>

    <form v-else class="dv-form appeal-submit__form" @submit.prevent="submit">
      <aside>
        <strong>Перед початком</strong>
        <ol>
          <li>Перевірте контактні дані у профілі.</li>
          <li>Не публікуйте персональні дані у відкритому зверненні.</li>
          <li>Після подання зміст фіксується в журналі.</li>
        </ol>
        <NuxtLink class="dv-section-header__action" to="/appeals/rules">Правила подання <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink>
      </aside>

      <div class="appeal-submit__fields">
        <section>
          <span class="appeal-submit__step">01 · Класифікація</span>
          <h2>Про що ваше звернення</h2>
          <div class="appeal-submit__columns">
            <div>
              <span>Тип</span>
              <Select v-model="type">
                <SelectTrigger class="w-full" aria-label="Тип">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="(label, value) in appealTypeLabels" :key="value" :value="value">{{ label }}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <span>Тема</span>
              <Select v-model="topicId" :disabled="!catalogue?.topics.length">
                <SelectTrigger class="w-full" aria-label="Тема">
                  <SelectValue placeholder="Оберіть тему" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="topic in catalogue?.topics ?? []" :key="topic.id" :value="topic.id">{{ topic.label }}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <p v-if="!catalogue?.topics.length" class="appeal-submit__warning" role="status">
            Подання призупинено: громада ще не налаштувала активні теми звернень.
          </p>
          <p v-else class="appeal-submit__note">
            Список містить лише активні теми, які громада приймає зараз.
          </p>
        </section>

        <section>
          <span class="appeal-submit__step">02 · Зміст</span>
          <h2>Опишіть питання</h2>
          <RichTextEditor v-model="body" />
        </section>

        <section>
          <span class="appeal-submit__step">03 · Адреса</span>
          <h2>Оберіть джерело адреси</h2>
          <div>
            <span>Адреса, пов’язана зі зверненням</span>
            <Select v-model="addressKind">
              <SelectTrigger class="w-full" aria-label="Адреса, пов’язана зі зверненням">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Без адреси</SelectItem>
                <SelectItem value="profile-registration">З адреси реєстрації у профілі</SelectItem>
                <SelectItem value="profile-living">З адреси проживання у профілі</SelectItem>
                <SelectItem value="custom">Ввести іншу адресу</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label v-if="addressKind === 'custom'">
            <span>Повна адреса</span>
            <input v-model="customAddress" type="text" maxlength="1000" required placeholder="Населений пункт, вулиця, будинок" />
          </label>
          <p class="appeal-submit__note">Якщо громада вимагає адресу або заповнений профіль, сервер перевірить ці умови перед реєстрацією.</p>
        </section>

        <section class="dv-file-list appeal-submit__files">
          <span class="appeal-submit__step">04 · Матеріали</span>
          <h2>Файли</h2>
          <p>
            До 5 файлів і 10 МБ разом: JPEG, PNG, MP4 або PDF. Перше
            зображення стане обкладинкою, наступні — галереєю.
          </p>
          <label class="appeal-submit__file-picker">
            <span>{{ uploading ? 'Завантажуємо…' : 'Додати файл' }}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,video/mp4,application/pdf"
              :disabled="!canUpload"
              @change="upload"
            />
          </label>
          <p class="appeal-submit__file-total">
            {{ uploads.length }} з {{ maximumUploadCount }} ·
            {{ formatAppealBytes(uploadedBytes) }} з 10 МБ
          </p>
          <ul v-if="uploads.length" class="dv-file-list appeal-submit__file-list">
            <li v-for="(item, index) in uploads" :key="item.object.id">
              <span>
                <strong>
                  {{
                    item.role === 'cover'
                      ? 'Обкладинка'
                      : item.role === 'gallery'
                        ? 'Зображення'
                        : item.role === 'video'
                          ? 'Відео'
                          : 'Документ'
                  }}
                </strong>
                {{ item.object.originalName }} ·
                {{ formatAppealBytes(item.object.sizeBytes) }}
              </span>
              <button type="button" @click="removeUpload(index)">Прибрати</button>
            </li>
          </ul>
        </section>

        <section>
          <span class="appeal-submit__step">05 · Приватність</span>
          <h2>Хто бачитиме звернення</h2>
          <label class="appeal-submit__privacy">
            <input v-model="isPublic" type="checkbox" />
            <span>
              <strong>Опублікувати звернення у відкритому журналі</strong>
              У публічній версії немає ваших контактів і повної адреси, але текст, тема, стан та офіційна відповідь будуть видимі всім.
            </span>
          </label>
          <p v-if="!isPublic" class="appeal-submit__private">
            Приватний режим: зміст бачите ви та уповноважені працівники громади.
          </p>
        </section>

        <div v-if="validationMessages.length" class="dv-notice is-danger" role="alert">
          <strong>Перевірте форму</strong>
          <ul><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul>
        </div>
        <p v-if="submitError" class="dv-notice is-danger" role="alert">{{ submitError }}</p>

        <button class="appeal-submit__send" type="submit" :disabled="!canSubmit || submitting">
          {{ submitting ? 'Реєструємо…' : 'Подати звернення' }}
        </button>
      </div>
    </form>
  </main>
</template>

<style scoped>
.appeal-submit {
  display: grid;
  gap: var(--dv-space-8);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-space-5) 0 var(--dv-space-20);
  color: var(--dv-text);
}

.appeal-submit > header {
  max-width: 64rem;
  padding: var(--dv-section-gap) 0 2rem;
}

.appeal-submit > header p,
.appeal-submit__step {
  margin: 0;
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.appeal-submit h1 {
  margin: var(--dv-space-3) 0 var(--dv-space-4);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.appeal-submit > header span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-lg);
}

.appeal-submit__form {
  display: grid;
  grid-template-columns: minmax(13rem, 0.45fr) minmax(0, 1.55fr);
  gap: clamp(2rem, 7vw, 7rem);
  align-items: start;
}

.appeal-submit__form > aside {
  position: sticky;
  top: 1rem;
  padding: var(--dv-space-5);
  border-top: 0.35rem solid var(--dv-accent);
  background: var(--dv-warning-soft);
  border-radius: var(--dv-radius-md);
}

.appeal-submit__form aside ol {
  display: grid;
  gap: var(--dv-space-3);
  padding-left: var(--dv-space-5);
  color: var(--dv-text-subtle);
  line-height: var(--dv-leading-snug);
}

.appeal-submit__form aside a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
}

.appeal-submit__fields {
  display: grid;
  gap: 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.appeal-submit__fields > section {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-8) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.appeal-submit__fields h2 {
  margin: 0;
  font-size: var(--dv-title-section);
  letter-spacing: var(--dv-tracking-tight);
}

.appeal-submit__columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--dv-space-4);
}

.appeal-submit label {
  display: grid;
  gap: var(--dv-space-2);
}

.appeal-submit label > span:first-child {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.appeal-submit input[type='text'],
.appeal-submit select {
  min-height: 2.8rem;
  padding: var(--dv-space-3) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
  font: inherit;
  border-radius: var(--dv-radius-md);
}

.appeal-submit__privacy {
  grid-template-columns: auto 1fr;
  align-items: start;
  padding: var(--dv-space-5);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}

.appeal-submit__privacy input {
  width: 1.15rem;
  height: 1.15rem;
  margin-top: var(--dv-space-1);
}

.appeal-submit__privacy span,
.appeal-submit__privacy strong {
  display: block;
}

.appeal-submit__privacy span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
  line-height: var(--dv-leading-normal);
}

.appeal-submit__privacy strong {
  margin-bottom: var(--dv-space-1);
  color: var(--dv-text);
}

.appeal-submit__private,
.appeal-submit__files,
.appeal-submit__warning,
.appeal-submit__note {
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-normal);
}

.appeal-submit__private,
.appeal-submit__warning {
  padding: var(--dv-space-4);
  background: var(--dv-warning-soft);
  border-radius: var(--dv-radius-md);
}

.appeal-submit__warning {
  color: var(--dv-text);
}

.appeal-submit__note {
  margin: 0;
  font-size: var(--dv-text-sm);
}

.appeal-submit__files {
  padding: var(--dv-space-8) !important;
  border: 1px dashed var(--dv-border-strong) !important;
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}

.appeal-submit__file-picker {
  justify-self: start;
}

.appeal-submit__file-picker > span {
  padding: var(--dv-space-3) var(--dv-space-4);
  color: var(--dv-text-inverse) !important;
  background: var(--dv-surface-inverse);
  cursor: pointer;
}

.appeal-submit__file-picker:has(input:disabled) > span {
  opacity: 0.55;
  cursor: not-allowed;
}

.appeal-submit__file-picker input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  clip-path: inset(50%);
}

.appeal-submit__file-total {
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.appeal-submit__file-list {
  display: grid;
  gap: var(--dv-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.appeal-submit__file-list li {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  justify-content: space-between;
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
  border-radius: var(--dv-radius-md);
}

.appeal-submit__file-list li span,
.appeal-submit__file-list li strong {
  display: block;
}

.appeal-submit__file-list li span {
  overflow-wrap: anywhere;
  font-size: var(--dv-text-xs);
}

.appeal-submit__file-list li strong {
  margin-bottom: var(--dv-space-1);
}

.appeal-submit__file-list button {
  border: 0;
  color: var(--dv-text);
  background: transparent;
  font: inherit;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}


.appeal-submit__send {
  justify-self: start;
  margin-top: var(--dv-space-6);
  padding: var(--dv-space-4) var(--dv-space-5);
  border: 0;
  color: var(--dv-text-inverse);
  background: var(--dv-accent);
  font: inherit;
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.appeal-submit__send:disabled {
  background: var(--dv-border-strong);
  cursor: not-allowed;
}








@media (max-width: 52rem) {
  .appeal-submit__form {
    grid-template-columns: 1fr;
  }

  .appeal-submit__form > aside {
    position: static;
  }
}

@media (max-width: 36rem) {
  .appeal-submit__columns {
    grid-template-columns: 1fr;
  }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
