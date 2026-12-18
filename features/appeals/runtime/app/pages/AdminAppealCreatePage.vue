<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  type AppealType,
  appealCreateForMemberSchema,
} from '@dosvit/contracts/appeals'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'

import {
  appealTypeLabels,
  createEmptyAppealDocument,
  formatAppealBytes,
} from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealsAdminNav from '../components/AppealsAdminNav.vue'

const client = useAppealsClient()
const {
  data: references,
  error: loadError,
  pending,
  refresh,
} = await useAsyncData('appeals-admin-create-references', () =>
  client.admin.references({}),
)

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

const memberProfileId = ref('')
const type = ref<AppealType>('application')
const topicId = ref('')
const isPublic = ref(false)
const body = ref<TiptapDocument>(createEmptyAppealDocument())
const addressKind = ref<
  'none' | 'profile-registration' | 'profile-living' | 'custom'
>('none')
const customAddress = ref('')
const saving = ref(false)
const uploading = ref(false)
const uploads = ref<AppealUpload[]>([])
const uploadError = ref('')
const validationMessages = ref<string[]>([])
const actionError = ref('')
const { markSaved } = useUnsavedChanges(() => ({
  memberProfileId: memberProfileId.value,
  type: type.value,
  topicId: topicId.value,
  isPublic: isPublic.value,
  body: body.value,
  addressKind: addressKind.value,
  customAddress: customAddress.value,
  uploads: uploads.value.map(({ object, role }) => ({ id: object.id, role })),
}))
markSaved()

const typeItems = (
  Object.entries(appealTypeLabels) as [AppealType, string][]
).map(([value, label]) => ({ value, label }))
const topicItems = computed(() =>
  (references.value?.topics ?? [])
    .filter((item) => item.isActive)
    .map((item) => ({ value: item.id, label: item.label })),
)
const addressItems = [
  { value: 'none' as const, label: 'Без адреси' },
  { value: 'profile-registration' as const, label: 'Реєстрація з профілю' },
  { value: 'profile-living' as const, label: 'Проживання з профілю' },
  { value: 'custom' as const, label: 'Інша адреса' },
]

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

  uploadError.value = ''
  const mediaType = file.type.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  if (!acceptedUploadTypes.has(mediaType)) {
    uploadError.value =
      'Цей формат не підтримується. Додайте JPEG, PNG, MP4 або PDF.'
    return
  }
  if (uploads.value.length >= maximumUploadCount) {
    uploadError.value = 'До одного звернення можна додати не більше 5 файлів.'
    return
  }
  if (uploadedBytes.value + file.size > maximumUploadBytes) {
    uploadError.value = 'Загальний розмір вкладень не може перевищувати 10 МБ.'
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
      uploadError.value = 'Завантажений файл не відповідає правилам звернень.'
      return
    }
    uploads.value.push({ object, role })
  } catch {
    uploadError.value =
      'Файл не завантажено. Перевірте формат і загальний розмір вкладень.'
  } finally {
    uploading.value = false
  }
}

const removeUpload = (index: number): void => {
  uploads.value.splice(index, 1)
  uploadError.value = ''
}

const create = async (): Promise<void> => {
  validationMessages.value = []
  actionError.value = ''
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
  const parsed = appealCreateForMemberSchema.safeParse({
    memberProfileId: memberProfileId.value,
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
  saving.value = true
  try {
    const appeal = await client.admin.createForMember(parsed.data)
    markSaved()
    await navigateTo(`/appeals/${appeal.id}`)
  } catch {
    actionError.value =
      'Звернення не зареєстровано. Перевірте членство, профіль, активність теми та вимоги до адреси.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Зареєструвати звернення · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy appeal-admin-create">
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Від імені мешканця</p><h1 class="dv-page-header__title">Нове звернення</h1><span class="dv-page-header__lead">Службова реєстрація зберігає автора та працівника, який виконав подання.</span></div><div class="dv-page-header__aside"><UButton to="/appeals/list" color="neutral" variant="ghost">Скасувати</UButton></div></header>
    <AppealsAdminNav />

    <p v-if="pending" class="dv-state" aria-live="polite">Завантажуємо довідники…</p>
    <section v-else-if="loadError || !references" class="dv-state" role="alert"><h2>Форму не підготовлено</h2><UButton color="neutral" @click="refresh()">Повторити</UButton></section>

    <form v-else @submit.prevent="create">
      <section>
        <span class="appeal-admin-create__step">01 · Автор</span><h2>Кого представляє працівник</h2>
        <MemberPicker v-model="memberProfileId" />
      </section>
      <section>
        <span class="appeal-admin-create__step">02 · Класифікація</span><h2>Тип і тема</h2>
        <div class="appeal-admin-create__columns">
          <UFormField label="Тип"><USelect v-model="type" :items="typeItems" value-key="value" class="w-full" /></UFormField>
          <UFormField label="Тема" required><USelect v-model="topicId" :items="topicItems" value-key="value" placeholder="Оберіть тему" class="w-full" /></UFormField>
        </div>
      </section>
      <section>
        <span class="appeal-admin-create__step">03 · Зміст</span><h2>Текст звернення</h2>
        <RichTextEditor v-model="body" />
      </section>
      <section>
        <span class="appeal-admin-create__step">04 · Адреса</span><h2>Джерело адреси</h2>
        <UFormField label="Адреса"><USelect v-model="addressKind" :items="addressItems" value-key="value" class="w-full" /></UFormField>
        <UFormField v-if="addressKind === 'custom'" label="Повна адреса" required><UInput v-model="customAddress" maxlength="1000" required class="w-full" /></UFormField>
      </section>
      <section class="appeal-admin-create__attachments">
        <span class="appeal-admin-create__step">05 · Вкладення</span>
        <h2>Файли</h2>
        <p>До 5 файлів і 10 МБ разом: JPEG, PNG, MP4 або PDF. Перше зображення стане обкладинкою, наступні — галереєю.</p>
        <label class="appeal-admin-create__file-picker">
          <span>{{ uploading ? 'Завантажуємо…' : 'Додати файл' }}</span>
          <input type="file" accept="image/jpeg,image/png,video/mp4,application/pdf" :disabled="!canUpload" @change="upload" />
        </label>
        <p>{{ uploads.length }} з {{ maximumUploadCount }} · {{ formatAppealBytes(uploadedBytes) }} з 10 МБ</p>
        <ul v-if="uploads.length" class="dv-file-list appeal-admin-create__file-list">
          <li v-for="(item, index) in uploads" :key="item.object.id">
            <span><strong>{{ item.role === 'cover' ? 'Обкладинка' : item.role === 'gallery' ? 'Зображення' : item.role === 'video' ? 'Відео' : 'Документ' }}</strong>{{ item.object.originalName }} · {{ formatAppealBytes(item.object.sizeBytes) }}</span>
            <UButton color="neutral" variant="ghost" size="sm" @click="removeUpload(index)">Прибрати</UButton>
          </li>
        </ul>
        <p v-if="uploadError" class="dv-notice is-danger" role="alert">{{ uploadError }}</p>
      </section>
      <section>
        <span class="appeal-admin-create__step">06 · Публічність</span><h2>Режим видимості</h2>
        <UCheckbox v-model="isPublic" class="appeal-admin-create__privacy" label="Публічне звернення" description="Текст, тема, стан і відповідь з’являться у відкритому журналі. Контакти й повна адреса залишаються службовими." />
        <p v-if="!isPublic" class="appeal-admin-create__private">Приватне: доступне лише автору й уповноваженим працівникам.</p>
      </section>
      <div v-if="validationMessages.length" class="dv-notice is-danger" role="alert"><strong>Перевірте форму</strong><ul><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul></div>
      <p v-if="actionError" class="dv-notice is-danger" role="alert">{{ actionError }}</p>
      <UButton class="appeal-admin-create__save" type="submit" size="lg" :loading="saving" :disabled="saving || uploading">{{ saving ? 'Реєструємо…' : 'Зареєструвати звернення' }}</UButton>
    </form>
  </main>
</template>

<style scoped>
.appeal-admin-create__step {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.appeal-admin-create form {
  display: grid;
  gap: 0;
  width: 100%;
  max-width: 58rem;
  margin: var(--dv-space-4) auto 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.appeal-admin-create form > section {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-8) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.appeal-admin-create h2 {
  margin: 0;
  font-size: 1.65rem;
}

.appeal-admin-create__columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

.appeal-admin-create__privacy {
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-sm);
  background: var(--dv-surface);
}

.appeal-admin-create__attachments,
.appeal-admin-create__private {
  padding: var(--dv-space-5) !important;
  background: var(--dv-surface-sunken);
}

.appeal-admin-create__attachments > p {
  margin: 0;
}

.appeal-admin-create__file-picker {
  justify-self: start;
}

.appeal-admin-create__file-picker > span {
  display: inline-block;
  padding: var(--dv-space-2) var(--dv-space-4);
  border-radius: var(--dv-radius-sm);
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-semibold);
  cursor: pointer;
}

.appeal-admin-create__file-picker:focus-within > span {
  outline: 2px solid var(--dv-accent);
  outline-offset: 2px;
}

.appeal-admin-create__file-picker input {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  opacity: 0;
}

.appeal-admin-create__file-list {
  display: grid;
  gap: var(--dv-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.appeal-admin-create__file-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dv-space-4);
  padding: var(--dv-space-3);
  background: var(--dv-surface);
}

.appeal-admin-create__file-list span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.appeal-admin-create__file-list span,
.appeal-admin-create__file-list strong {
  display: block;
}

.appeal-admin-create__private {
  margin: 0;
  color: var(--dv-text);
  background: var(--dv-warning-soft);
}

.appeal-admin-create__save {
  justify-self: start;
  margin-top: var(--dv-space-6);
}

@media (max-width: 42rem) {
  .appeal-admin-create__columns {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
