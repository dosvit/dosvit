<script setup lang="ts">
import {
  type CommunityStructureUnitWrite,
  communityStructureUnitWriteSchema,
} from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import { navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

import { communityStructureFeatureDefinition } from '../../../definition'
import {
  copyCommonFields,
  createEmptyDepartment,
  createEmptyPerson,
  detailToWrite,
} from '../../community-structure-form'
import { useCommunityStructureClient } from '../../use-community-structure-client'
import CommunityStructureTermsEditor from '../components/CommunityStructureTermsEditor.vue'
import PairRowsEditor, { type PairRow } from '../components/PairRowsEditor.vue'

const route = useRoute()
const client = useCommunityStructureClient()
const unitId =
  typeof route.params.unitId === 'string' ? route.params.unitId : null
const isCreating = unitId === null

const { data: initialData, error: loadError } = await useAsyncData(
  `community-structure-admin-form:${unitId ?? 'new'}`,
  async () => {
    const [references, parties, commissions, unit] = await Promise.all([
      client.references({}),
      client.admin.dictionaries.list({ kind: 'party' }),
      client.admin.dictionaries.list({ kind: 'commission' }),
      unitId ? client.admin.get({ id: unitId }) : Promise.resolve(null),
    ])
    return { references, parties, commissions, unit }
  },
)

const draft = ref<CommunityStructureUnitWrite>(
  initialData.value?.unit
    ? detailToWrite(initialData.value.unit)
    : createEmptyPerson(),
)
const phonesText = ref(draft.value.phones.join('\n'))
const emailsText = ref(draft.value.emails.join('\n'))
const websitesText = ref(draft.value.websites.join('\n'))
const scheduleRows = ref<PairRow[]>(scheduleToRows())
const activitiesRows = ref<PairRow[]>(activitiesToRows())
const authoritiesText = ref(
  draft.value.kind === 'person' ? draft.value.authorities.join('\n') : '',
)
const validationMessages = ref<string[]>([])
const saveError = ref('')
const saving = ref(false)
const uploading = ref(false)
const uploadError = ref('')
const objectNames = ref<Record<string, string>>(
  initialData.value?.unit
    ? Object.fromEntries(
        [
          initialData.value.unit.photo,
          ...initialData.value.unit.files.map((item) => item.object),
          ...initialData.value.unit.reports.map((item) => item.object),
        ]
          .filter((value) => value !== null)
          .map((value) => [value.id, value.originalName]),
      )
    : {},
)
const documentSearch = ref('')
const documentResults = ref<DocumentReference[]>([])
const selectedDocuments = ref<DocumentReference[]>(
  initialData.value?.unit?.relatedDocuments.map((value) => ({ ...value })) ??
    [],
)
const searchingDocuments = ref(false)

const kindOptions = [
  { label: 'Посадова особа', value: 'person' },
  { label: 'Підрозділ', value: 'department' },
]
const statusOptions = [
  { label: 'Активний', value: 'active' },
  { label: 'Неактивний', value: 'inactive' },
]
const officeStatusOptions = [
  { label: 'Обіймає посаду', value: 'current' },
  { label: 'Залишив / залишила посаду', value: 'former' },
]
const materialTargets = ['file', 'report'] as const
const parentOptions = computed(() => [
  { label: 'Верхній рівень', value: 'none' },
  ...(initialData.value?.references ?? [])
    .filter((reference) => reference.id !== unitId)
    .map((reference) => ({
      label: reference.position
        ? `${reference.label} · ${reference.position}`
        : reference.label,
      value: reference.id,
    })),
])
const managerOptions = computed(() => [
  { label: 'Не призначено', value: 'none' },
  ...(initialData.value?.references ?? [])
    .filter(
      (reference) => reference.kind === 'person' && reference.id !== unitId,
    )
    .map((reference) => ({
      label: reference.position
        ? `${reference.label} · ${reference.position}`
        : reference.label,
      value: reference.id,
    })),
])

function snapshot(): string {
  return JSON.stringify({
    draft: draft.value,
    phonesText: phonesText.value,
    emailsText: emailsText.value,
    websitesText: websitesText.value,
    scheduleRows: scheduleRows.value,
    activitiesRows: activitiesRows.value,
    authoritiesText: authoritiesText.value,
  })
}

const savedSnapshot = ref(snapshot())
const hasChanges = computed(() => snapshot() !== savedSnapshot.value)

function splitLines(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

function scheduleToRows(): PairRow[] {
  return draft.value.schedule.map(({ label, hours }) => ({
    title: label,
    description: hours,
  }))
}

function activitiesToRows(): PairRow[] {
  return draft.value.kind === 'person'
    ? draft.value.activities.map(({ title, description }) => ({
        title,
        description,
      }))
    : []
}

/*
 * Rows left entirely blank are dropped; a row with only one half filled in is
 * the one thing that can still be wrong, and it is named by row.
 */
function completeRows(
  rows: readonly PairRow[],
  fieldName: string,
): PairRow[] | null {
  const complete: PairRow[] = []
  for (const [index, row] of rows.entries()) {
    const title = row.title.trim()
    const description = row.description.trim()
    if (!title && !description) {
      continue
    }
    if (!title || !description) {
      validationMessages.value.push(
        `${fieldName}, рядок ${index + 1}: заповніть обидва поля.`,
      )
      return null
    }
    complete.push({ title, description })
  }
  return complete
}

/*
 * A site address typed the way people type it — `gromada.gov.ua`,
 * `www.gromada.gov.ua` — is taken to mean its HTTPS address rather than
 * rejected for lacking a scheme.
 */
function withScheme(address: string): string {
  return /^[a-z][a-z0-9+.-]*:\/\//iu.test(address)
    ? address
    : `https://${address}`
}

const issueFieldNames: Readonly<Record<string, string>> = {
  websites: 'Вебсайти',
  emails: 'Email',
  phones: 'Телефони',
  schedule: 'Графік',
  activities: 'Напрями роботи',
  authorities: 'Повноваження',
}

/** `websites.0` reads as «Вебсайти, рядок 1». */
function describeIssue(issue: {
  path: PropertyKey[]
  message: string
}): string {
  const [field, index] = issue.path
  const name =
    typeof field === 'string' ? (issueFieldNames[field] ?? field) : ''
  const where =
    typeof index === 'number' && name ? `${name}, рядок ${index + 1}` : name
  const message =
    field === 'websites'
      ? 'вкажіть адресу сайту, наприклад https://gromada.gov.ua.'
      : issue.message
  return where ? `${where}: ${message}` : message
}

function nullableText(value: unknown): string | null {
  const text = String(value ?? '').trim()
  return text || null
}

function changeKind(value: unknown): void {
  if (!isCreating || (value !== 'person' && value !== 'department')) {
    return
  }
  const next =
    value === 'person' ? createEmptyPerson() : createEmptyDepartment()
  draft.value = copyCommonFields(next, draft.value)
}

function setStatus(value: unknown): void {
  if (value === 'active' || value === 'inactive') {
    draft.value.status = value
  }
}

function setOfficeStatus(value: unknown): void {
  if (
    draft.value.kind !== 'person' ||
    (value !== 'current' && value !== 'former')
  ) {
    return
  }
  draft.value.officeStatus = value
  if (value === 'current') {
    draft.value.departedOn = null
    draft.value.displayAfterDeparture = false
  }
}

function setParent(value: unknown): void {
  draft.value.parentId = value === 'none' ? null : String(value)
}

function setManager(value: unknown): void {
  if (draft.value.kind === 'department') {
    draft.value.managerId = value === 'none' ? null : String(value)
  }
}

function setAddress(value: unknown): void {
  const address = nullableText(value)
  if (address !== draft.value.address) {
    draft.value.addressData = null
  }
  draft.value.address = address
}

function syncTextFields(): boolean {
  draft.value.phones = splitLines(phonesText.value)
  draft.value.emails = splitLines(emailsText.value)
  draft.value.websites = splitLines(websitesText.value).map(withScheme)
  draft.value.files = draft.value.files.map((file, index) => ({
    ...file,
    sortOrder: index * 10,
  }))
  draft.value.reports = draft.value.reports.map((report, index) => ({
    ...report,
    sortOrder: index * 10,
  }))

  const schedule = completeRows(scheduleRows.value, 'Графік')
  if (!schedule) {
    return false
  }
  draft.value.schedule = schedule.map(({ title, description }) => ({
    label: title,
    hours: description,
  }))

  if (draft.value.kind === 'person') {
    const activities = completeRows(activitiesRows.value, 'Напрями роботи')
    if (!activities) {
      return false
    }
    draft.value.activities = activities
    draft.value.authorities = splitLines(authoritiesText.value)
  }
  return true
}

async function uploadObject(
  event: Event,
  target: 'photo' | 'file' | 'report',
): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  uploading.value = true
  uploadError.value = ''
  try {
    const object = await client.uploadObject(file)
    objectNames.value = {
      ...objectNames.value,
      [object.id]: object.originalName,
    }
    if (target === 'photo') {
      draft.value.photoObjectId = object.id
      return
    }
    const values = target === 'file' ? draft.value.files : draft.value.reports
    values.push({
      objectId: object.id,
      title: null,
      sortOrder: values.length * 10,
    })
  } catch {
    uploadError.value = 'Файл не завантажено. Перевірте тип і розмір до 10 МБ.'
  } finally {
    uploading.value = false
  }
}

function objectName(objectId: string): string {
  return objectNames.value[objectId] ?? objectId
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
  selectedDocuments.value.push({ ...document })
}

function removeDocument(id: string): void {
  draft.value.relatedDocumentIds = draft.value.relatedDocumentIds.filter(
    (value) => value !== id,
  )
  selectedDocuments.value = selectedDocuments.value.filter(
    (value) => value.id !== id,
  )
}

function resetTextFields(): void {
  phonesText.value = draft.value.phones.join('\n')
  emailsText.value = draft.value.emails.join('\n')
  websitesText.value = draft.value.websites.join('\n')
  scheduleRows.value = scheduleToRows()
  activitiesRows.value = activitiesToRows()
  authoritiesText.value =
    draft.value.kind === 'person' ? draft.value.authorities.join('\n') : ''
}

async function save(): Promise<void> {
  validationMessages.value = []
  saveError.value = ''
  if (!syncTextFields()) {
    return
  }

  const parsed = communityStructureUnitWriteSchema.safeParse(draft.value)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(describeIssue)
    return
  }

  saving.value = true
  try {
    const saved = isCreating
      ? await client.admin.create(parsed.data)
      : await client.admin.update({ id: unitId, unit: parsed.data })
    draft.value = detailToWrite(saved)
    resetTextFields()
    savedSnapshot.value = snapshot()
    await navigateTo('/community-structure')
  } catch {
    saveError.value =
      'Не вдалося зберегти запис. Перевірте унікальність slug, підпорядкування, активний стан і каденції.'
  } finally {
    saving.value = false
  }
}

function shouldLeave(): boolean {
  return (
    !hasChanges.value ||
    globalThis.confirm('Є незбережені зміни. Залишити форму без збереження?')
  )
}

function beforeUnload(event: BeforeUnloadEvent): void {
  if (hasChanges.value) {
    event.preventDefault()
  }
}

onBeforeRouteLeave(() => shouldLeave())
onMounted(() => globalThis.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() =>
  globalThis.removeEventListener('beforeunload', beforeUnload),
)
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy structure-form">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ communityStructureFeatureDefinition.label }}</p>
        <h1 class="dv-page-header__title">{{ isCreating ? 'Нова одиниця структури' : 'Редагування' }}</h1>
        <span class="dv-page-header__lead">
          Ієрархія, публічні контакти та виборні каденції громади.
        </span>
      </div>
      <UButton to="/community-structure" color="neutral" variant="ghost" leading-icon="i-lucide-arrow-left">
        До списку
      </UButton>
    </header>

    <UAlert
      v-if="loadError || !initialData"
      color="error"
      variant="subtle"
      title="Форму не завантажено"
      description="Не вдалося отримати запис або довідник структури."
    />

    <form v-else class="structure-form__body" @submit.prevent="save">
      <section>
        <div class="section-heading">
          <span>01</span>
          <div>
            <h2>Тип і місце в дереві</h2>
            <p>
              Тип не змінюється після створення. Активний запис не може бути
              підпорядкований неактивному.
            </p>
          </div>
        </div>
        <div class="section-fields">
          <UFormField label="Тип" required>
            <USelect
              :model-value="draft.kind"
              :items="kindOptions"
              value-key="value"
              :disabled="!isCreating"
              @update:model-value="changeKind"
            />
          </UFormField>
          <UFormField label="Стан" required>
            <USelect
              :model-value="draft.status"
              :items="statusOptions"
              value-key="value"
              @update:model-value="setStatus"
            />
          </UFormField>
          <UFormField
            label="Slug"
            hint="Стабільна адреса: латиниця, цифри, дефіс або підкреслення"
            required
          >
            <UInput v-model="draft.slug" maxlength="120" />
          </UFormField>
          <UFormField label="Батьківська одиниця">
            <USelect
              :model-value="draft.parentId ?? 'none'"
              :items="parentOptions"
              value-key="value"
              @update:model-value="setParent"
            />
          </UFormField>
          <UFormField label="Позиція в дереві">
            <UInput
              v-model.number="draft.sortOrder"
              type="number"
              min="0"
              max="1000000"
            />
          </UFormField>
          <UFormField label="Публічне дерево">
            <USwitch
              v-model="draft.displayInStructure"
              label="Показувати у структурі"
            />
          </UFormField>
        </div>
      </section>

      <section>
        <div class="section-heading">
          <span>02</span>
          <div>
            <h2>
              {{ draft.kind === 'person' ? 'Посадова особа' : 'Підрозділ' }}
            </h2>
            <p>
              Основні відомості публічної картки. Порожні необов’язкові поля не
              показуються мешканцям.
            </p>
          </div>
        </div>
        <div v-if="draft.kind === 'person'" class="section-fields">
          <UFormField label="Прізвище" required>
            <UInput v-model="draft.familyName" maxlength="100" />
          </UFormField>
          <UFormField label="Ім’я" required>
            <UInput v-model="draft.givenName" maxlength="100" />
          </UFormField>
          <UFormField label="По батькові">
            <UInput
              :model-value="draft.patronymic ?? ''"
              maxlength="100"
              @update:model-value="draft.patronymic = nullableText($event)"
            />
          </UFormField>
          <UFormField label="Посада" required>
            <UInput v-model="draft.position" maxlength="300" />
          </UFormField>
          <UFormField label="Стан посади" required>
            <USelect
              :model-value="draft.officeStatus"
              :items="officeStatusOptions"
              value-key="value"
              @update:model-value="setOfficeStatus"
            />
          </UFormField>
          <UFormField
            v-if="draft.officeStatus === 'former'"
            label="Дата завершення"
          >
            <UInput
              :model-value="draft.departedOn ?? ''"
              type="date"
              @update:model-value="draft.departedOn = nullableText($event)"
            />
          </UFormField>
          <UFormField
            v-if="draft.officeStatus === 'former'"
            label="Історичний запис"
          >
            <USwitch
              v-model="draft.displayAfterDeparture"
              label="Показувати після завершення"
            />
          </UFormField>
          <UFormField label="Дата народження">
            <UInput
              :model-value="draft.birthDate ?? ''"
              type="date"
              @update:model-value="draft.birthDate = nullableText($event)"
            />
          </UFormField>
          <UFormField label="Публічність дати">
            <USwitch
              v-model="draft.showBirthDate"
              label="Показувати дату народження"
            />
          </UFormField>
          <UFormField label="Освіта" class="field-wide">
            <UTextarea
              :model-value="draft.education ?? ''"
              :rows="5"
              @update:model-value="draft.education = nullableText($event)"
            />
          </UFormField>
          <UFormField label="Напрями роботи" class="field-wide">
            <PairRowsEditor
              v-model:rows="activitiesRows"
              title-label="Напрям"
              description-label="Опис"
              title-placeholder="Наприклад, Освіта"
              description-placeholder="Що саме входить у цей напрям"
              add-label="Додати напрям"
              :max="100"
              multiline-description
            />
          </UFormField>
          <UFormField
            label="Повноваження"
            hint="Одне повноваження в кожному рядку"
            class="field-wide"
          >
            <UTextarea v-model="authoritiesText" :rows="5" />
          </UFormField>
        </div>
        <div v-else class="section-fields">
          <UFormField label="Назва підрозділу" required class="field-wide">
            <UInput v-model="draft.title" maxlength="300" />
          </UFormField>
          <UFormField label="Підпис чисельності">
            <UInput
              :model-value="draft.staffLabel ?? ''"
              maxlength="200"
              placeholder="12 працівників"
              @update:model-value="draft.staffLabel = nullableText($event)"
            />
          </UFormField>
          <UFormField label="ЄДРПОУ">
            <UInput
              :model-value="draft.edrpou ?? ''"
              maxlength="8"
              inputmode="numeric"
              @update:model-value="draft.edrpou = nullableText($event)"
            />
          </UFormField>
          <UFormField label="Керівник" class="field-wide">
            <USelect
              :model-value="draft.managerId ?? 'none'"
              :items="managerOptions"
              value-key="value"
              @update:model-value="setManager"
            />
          </UFormField>
          <UFormField label="Опис" class="field-wide">
            <UTextarea
              :model-value="draft.description ?? ''"
              :rows="7"
              @update:model-value="draft.description = nullableText($event)"
            />
          </UFormField>
        </div>
      </section>

      <section>
        <div class="section-heading">
          <span>03</span>
          <div>
            <h2>Контакти та прийом</h2>
            <p>
              Телефони, email і сайти — по одному в рядку. Графік додається
              окремими рядками: дні та години.
            </p>
          </div>
        </div>
        <div class="section-fields">
          <UFormField label="Адреса" class="field-wide">
            <UInput
              :model-value="draft.address ?? ''"
              maxlength="500"
              @update:model-value="setAddress"
            />
          </UFormField>
          <UFormField label="Телефони" hint="Один у рядку">
            <UTextarea v-model="phonesText" :rows="5" />
          </UFormField>
          <UFormField label="Email" hint="Один у рядку">
            <UTextarea v-model="emailsText" :rows="5" />
          </UFormField>
          <UFormField label="Вебсайти" hint="Одна адреса в рядку, наприклад gromada.gov.ua">
            <UTextarea v-model="websitesText" :rows="5" />
          </UFormField>
          <UFormField label="Графік" class="field-wide">
            <PairRowsEditor
              v-model:rows="scheduleRows"
              title-label="Дні"
              description-label="Години"
              title-placeholder="Пн–Пт"
              description-placeholder="09:00–18:00"
              add-label="Додати рядок графіка"
              :max="50"
            />
          </UFormField>
        </div>
      </section>

      <section>
        <div class="section-heading">
          <span>04</span>
          <div>
            <h2>Фото, файли та документи</h2>
            <p>
              Файли зберігаються в об’єктному сховищі. Пов’язані документи
              залишаються в модулі «Документи» й тут лише вибираються.
            </p>
          </div>
        </div>
        <div class="materials-editor">
          <div class="material-block">
            <h3>Фото</h3>
            <div class="upload-row">
              <label class="file-button">
                {{ uploading ? 'Завантаження…' : 'Обрати зображення' }}
                <input
                  type="file"
                  accept="image/*"
                  :disabled="uploading"
                  @change="uploadObject($event, 'photo')"
                />
              </label>
              <span v-if="draft.photoObjectId">
                {{ objectName(draft.photoObjectId) }}
              </span>
              <UButton
                v-if="draft.photoObjectId"
                type="button"
                color="neutral"
                variant="ghost"
                @click="draft.photoObjectId = null"
              >
                Прибрати
              </UButton>
            </div>
          </div>

          <div
            v-for="target in materialTargets"
            :key="target"
            class="material-block"
          >
            <h3>{{ target === 'file' ? 'Файли' : 'Звіти' }}</h3>
            <label class="file-button">
              + {{ target === 'file' ? 'Додати файл' : 'Додати звіт' }}
              <input
                type="file"
                :disabled="uploading"
                @change="uploadObject($event, target)"
              />
            </label>
            <ol class="material-list">
              <li
                v-for="(item, index) in
                  target === 'file' ? draft.files : draft.reports"
                :key="item.id ?? `${item.objectId}:${index}`"
              >
                <span>{{ objectName(item.objectId) }}</span>
                <UInput
                  :model-value="item.title ?? ''"
                  maxlength="300"
                  placeholder="Публічна назва (необов’язково)"
                  @update:model-value="item.title = nullableText($event)"
                />
                <UButton
                  type="button"
                  color="error"
                  variant="ghost"
                  @click="
                    (target === 'file' ? draft.files : draft.reports).splice(
                      index,
                      1,
                    )
                  "
                >
                  Прибрати
                </UButton>
              </li>
            </ol>
          </div>

          <div class="material-block">
            <h3>Пов’язані документи</h3>
            <div class="document-search" role="search">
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
            <ol class="material-list material-list--documents">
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
            </ol>
          </div>

          <UAlert
            v-if="uploadError"
            color="error"
            variant="subtle"
            title="Завантаження не виконано"
            :description="uploadError"
          />
        </div>
      </section>

      <section v-if="draft.kind === 'person'" class="terms-section">
        <div class="section-heading">
          <span>05</span>
          <div>
            <h2>Виборні каденції</h2>
            <p>
              Історія голови та депутатів з явними датами. Завершена каденція
              публікується лише за окремою позначкою.
            </p>
          </div>
        </div>
        <CommunityStructureTermsEditor
          v-model="draft.electedTerms"
          :parties="initialData.parties"
          :commissions="initialData.commissions"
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
          <UButton to="/community-structure" color="neutral" variant="ghost">
            Скасувати
          </UButton>
          <UButton
            type="submit"
            :loading="saving"
            :disabled="!hasChanges || saving"
          >
            {{ isCreating ? 'Створити' : 'Зберегти зміни' }}
          </UButton>
        </div>
      </footer>
    </form>
  </main>
</template>

<style scoped>
.structure-form__heading span,
.section-heading p,
footer p {
  color: var(--ui-text-muted);
}

.structure-form__body {
  overflow: hidden;
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-md);
  box-shadow: var(--dv-shadow-lg);
}

section {
  display: grid;
  grid-template-columns: minmax(220px, 0.75fr) minmax(0, 1.7fr);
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
  align-content: start;
}

.section-heading > span {
  padding-top: var(--dv-space-1);
  color: var(--ui-primary);
  font-size: var(--dv-text-xs);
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
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
}

.section-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

.field-wide {
  grid-column: 1 / -1;
}

.terms-section {
  grid-template-columns: minmax(220px, 0.75fr) minmax(0, 1.7fr);
}

.materials-editor,
.material-block,
.material-list {
  display: grid;
  gap: var(--dv-space-3);
}

.material-block {
  padding: var(--dv-space-4);
  background: var(--ui-bg-muted);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
}

.material-block h3 {
  margin: 0;
  font-size: var(--dv-text-md);
}

.upload-row,
.document-search,
.material-list li {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
}

.file-button {
  display: inline-flex;
  width: fit-content;
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--ui-text);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
}

.file-button input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.material-list {
  padding: 0;
  margin: 0;
  list-style: none;
}

.material-list li {
  padding-top: var(--dv-space-2);
  border-top: var(--dv-border-width) solid var(--ui-border);
}

.material-list li > span,
.material-list li > :deep(input) {
  min-width: 0;
  flex: 1 1 0;
}

.document-search > :first-child {
  flex: 1 1 auto;
}

.document-results {
  display: grid;
  max-height: 260px;
  overflow: auto;
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
}

.document-results button {
  display: grid;
  gap: var(--dv-space-1);
  padding: var(--dv-space-2) var(--dv-space-3);
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: var(--ui-bg);
  border: 0;
}

.document-results button + button {
  border-top: var(--dv-border-width) solid var(--ui-border);
}

.document-results button:disabled {
  cursor: default;
  opacity: 0.5;
}

.document-results span,
.material-list--documents span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
}

footer {
  display: flex;
  gap: var(--dv-space-6);
  align-items: center;
  justify-content: space-between;
  padding: 20px clamp(28px, 5vw, 48px);
  background: var(--ui-bg-muted);
  border-top: var(--dv-border-width) solid var(--ui-border);
}

footer > div:first-child {
  min-width: 0;
  flex: 1 1 auto;
}

footer p {
  margin: 0;
  font-size: var(--dv-text-xs);
}

.form-actions {
  display: flex;
  gap: var(--dv-space-2);
  flex: 0 0 auto;
}

@media (max-width: 820px) {
  section,
  .terms-section {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 620px) {
  .structure-form {
    padding-inline: var(--dv-space-3);
  }

  .structure-form__heading,
  footer {
    align-items: stretch;
    flex-direction: column;
  }

  .section-fields {
    grid-template-columns: 1fr;
  }

  .upload-row,
  .document-search,
  .material-list li {
    align-items: stretch;
    flex-direction: column;
  }

  .field-wide {
    grid-column: auto;
  }

  .form-actions {
    justify-content: flex-end;
  }
}
</style>
