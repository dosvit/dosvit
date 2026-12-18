<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import {
  type JobOrganizationReferenceWrite,
  type JobVacancyCreate,
  type JobVacancyUpdate,
  jobVacancyCreateSchema,
  jobVacancyUpdateSchema,
} from '@dosvit/contracts/jobs'
import GeocodingAddressSearch from '@dosvit/geocoding-ui/vue'
import { ukrainianPlural } from '@dosvit/localization'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useRoute } from 'nuxt/app'
import { computed, nextTick, ref, watch } from 'vue'
import {
  createEmptyJobVacancy,
  jobVacancyToUpdate,
  reorderJobRows,
  validateJobPdf,
} from '../../jobs-form'
import {
  jobAppointmentTypeLabels,
  jobCivilServiceCategoryLabels,
  jobEmploymentTypeLabels,
  jobIsoDateTime,
  jobLocalDateTime,
} from '../../jobs-view'
import { useJobsClient } from '../../use-jobs-client'
import JobStatusBadge from '../components/JobStatusBadge.vue'
import JobsAdminNav from '../components/JobsAdminNav.vue'

const client = useJobsClient()
const applicationForms = {
  one: 'заявка',
  few: 'заявки',
  many: 'заявок',
} as const
const route = useRoute()
const vacancyId =
  typeof route.params.vacancyId === 'string' ? route.params.vacancyId : ''
const isNew = !vacancyId
const { data: initial, error: loadError } = await useAsyncData(
  `jobs-admin-vacancy-editor:${vacancyId || 'new'}`,
  async () => {
    const [references, vacancy] = await Promise.all([
      client.admin.references({}),
      vacancyId ? client.admin.vacancies.get({ id: vacancyId }) : null,
    ])
    return { references, vacancy }
  },
)

const defaultCategory = initial.value?.references.categories.find(
  ({ isActive }) => isActive,
)?.id
const defaultOwner = initial.value?.references.communityStructureUnits[0]?.id
const initialDraft: JobVacancyCreate | JobVacancyUpdate = initial.value?.vacancy
  ? jobVacancyToUpdate(initial.value.vacancy)
  : createEmptyJobVacancy(defaultCategory, defaultOwner)
const draft = ref<JobVacancyCreate | JobVacancyUpdate>(initialDraft)

const noOrganizationValue = 'none'
const organizationValue = (
  organization: JobOrganizationReferenceWrite | null,
): string =>
  organization ? `${organization.kind}:${organization.id}` : noOrganizationValue
const parseOrganization = (value: string): JobOrganizationReferenceWrite => {
  const separator = value.indexOf(':')
  const kind = value.slice(0, separator)
  const id = value.slice(separator + 1)
  return kind === 'enterprise'
    ? { kind: 'enterprise', id }
    : { kind: 'community-structure-unit', id }
}

const owner = ref(organizationValue(draft.value.owner))
const contact = ref(organizationValue(draft.value.contact))
const applicationsCloseAt = ref(
  jobLocalDateTime(draft.value.applicationsCloseAt),
)
const competitionAt = ref(jobLocalDateTime(draft.value.competitionAt))
const hasCompetitionAddress = ref(initialDraft.competitionAddress !== null)
const competitionAddress = ref(
  initialDraft.competitionAddress
    ? { ...initialDraft.competitionAddress }
    : {
        displayLabel: '',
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
      },
)
const addressTouched = ref(false)
watch(
  competitionAddress,
  () => {
    addressTouched.value = true
  },
  { deep: true },
)

const selectCompetitionAddress = async (
  suggestion: GeocodingSuggestion,
): Promise<void> => {
  competitionAddress.value = {
    displayLabel: suggestion.displayLabel,
    provider: 'photon',
    providerPlaceId: suggestion.reference,
    country: suggestion.country,
    countryCode: suggestion.countryCode,
    region: suggestion.region,
    district: suggestion.district,
    locality: suggestion.locality,
    street: suggestion.street,
    building: suggestion.building,
    apartment: null,
    postcode: suggestion.postcode,
    latitude: suggestion.latitude,
    longitude: suggestion.longitude,
  }
  await nextTick()
  addressTouched.value = false
}

const useManualCompetitionAddress = (): void => {
  addressTouched.value = true
  competitionAddress.value.provider = 'manual'
  competitionAddress.value.providerPlaceId = null
}
const uploadedResultName = ref('')
const currentResult = ref(initial.value?.vacancy?.competitionResult ?? null)
const resultRemoved = ref(false)
const uploading = ref(false)
const saving = ref(false)
const actionError = ref('')
const actionMessage = ref('')
const validationMessages = ref<string[]>([])
const { markSaved } = useUnsavedChanges(
  computed(() => ({
    draft: draft.value,
    owner: owner.value,
    contact: contact.value,
    applicationsCloseAt: applicationsCloseAt.value,
    competitionAt: competitionAt.value,
    hasCompetitionAddress: hasCompetitionAddress.value,
    competitionAddress: competitionAddress.value,
    addressTouched: addressTouched.value,
  })),
)

const organizationOptions = computed(() => [
  ...(initial.value?.references.communityStructureUnits ?? []).map((item) => ({
    value: `community-structure-unit:${item.id}`,
    label: item.label,
  })),
  ...(initial.value?.references.enterprises ?? []).map((item) => ({
    value: `enterprise:${item.id}`,
    label: item.title,
  })),
])

type RowKind =
  | 'additionalRequirements'
  | 'responsibilities'
  | 'requiredDocuments'

const addRow = (kind: RowKind): void => {
  draft.value[kind] = [
    ...draft.value[kind],
    { text: '', position: draft.value[kind].length * 10 },
  ]
}

const removeRow = (kind: RowKind, index: number): void => {
  draft.value[kind] = reorderJobRows(
    draft.value[kind].filter((_, rowIndex) => rowIndex !== index),
  )
}

const uploadResult = async (event: Event): Promise<void> => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const validation = validateJobPdf(file)
  if (!validation.valid) {
    actionError.value = validation.message
    return
  }
  uploading.value = true
  actionError.value = ''
  try {
    const object = await client.uploadObject(file)
    draft.value.competitionResultObjectId = object.id
    uploadedResultName.value = file.name
    resultRemoved.value = false
  } catch {
    actionError.value =
      'Результат не завантажено. Перевірте PDF і розмір до 10 МБ.'
  } finally {
    uploading.value = false
  }
}

const removeResult = (): void => {
  if (uploadedResultName.value) {
    if ('expectedRevision' in draft.value) {
      delete draft.value.competitionResultObjectId
    } else {
      draft.value.competitionResultObjectId = null
    }
    uploadedResultName.value = ''
    resultRemoved.value = false
    return
  }
  draft.value.competitionResultObjectId = null
  uploadedResultName.value = ''
  resultRemoved.value = true
}

const save = async (): Promise<void> => {
  actionError.value = ''
  actionMessage.value = ''
  validationMessages.value = []
  draft.value.owner = parseOrganization(owner.value)
  draft.value.contact =
    contact.value === noOrganizationValue
      ? null
      : parseOrganization(contact.value)
  draft.value.applicationsCloseAt = jobIsoDateTime(applicationsCloseAt.value)
  draft.value.competitionAt = jobIsoDateTime(competitionAt.value)
  draft.value.competitionAddress = hasCompetitionAddress.value
    ? {
        ...competitionAddress.value,
        provider: addressTouched.value
          ? 'manual'
          : competitionAddress.value.provider,
        providerPlaceId: addressTouched.value
          ? null
          : competitionAddress.value.providerPlaceId,
      }
    : null
  draft.value.additionalRequirements = reorderJobRows(
    draft.value.additionalRequirements,
  )
  draft.value.responsibilities = reorderJobRows(draft.value.responsibilities)
  draft.value.requiredDocuments = reorderJobRows(draft.value.requiredDocuments)

  const parsed = isNew
    ? jobVacancyCreateSchema.safeParse(draft.value)
    : jobVacancyUpdateSchema.safeParse(draft.value)
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'форма'}: ${issue.message}`,
    )
    return
  }

  saving.value = true
  try {
    const saved = isNew
      ? await client.admin.vacancies.create(parsed.data as JobVacancyCreate)
      : await client.admin.vacancies.update(parsed.data as JobVacancyUpdate)
    if (isNew) {
      markSaved()
      await navigateTo(`/jobs/vacancies/${saved.id}`)
      return
    }
    draft.value = jobVacancyToUpdate(saved)
    owner.value = organizationValue(draft.value.owner)
    contact.value = organizationValue(draft.value.contact)
    currentResult.value = saved.competitionResult
    uploadedResultName.value = ''
    resultRemoved.value = false
    addressTouched.value = false
    markSaved()
    actionMessage.value = 'Вакансію збережено.'
  } catch {
    actionError.value =
      'Вакансію не збережено. Перевірте посилання, дати, PDF і актуальність редакції.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy job-vacancy-editor">
    <JobsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">{{ isNew ? 'Новий запис' : 'Редагування' }}</p><h1 class="dv-page-header__title">{{ isNew ? 'Створити вакансію' : draft.title || 'Вакансія' }}</h1><span class="dv-page-header__lead" v-if="initial?.vacancy">{{ initial.vacancy.applicationCount }} {{ ukrainianPlural(initial.vacancy.applicationCount, applicationForms) }}</span></div><div class="dv-page-header__aside"><div><JobStatusBadge v-if="initial?.vacancy" kind="vacancy" :value="initial.vacancy.state" /><UButton to="/jobs" color="neutral" variant="outline" leading-icon="i-lucide-arrow-left">До списку</UButton></div></div></header>
    <UAlert v-if="loadError || actionError" color="error" title="Вакансію не збережено" :description="actionError || 'Дані для форми не завантажено.'" />
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />
    <UAlert v-if="validationMessages.length" color="warning" title="Перевірте форму"><template #description><ul><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul></template></UAlert>

    <form v-if="initial" @submit.prevent="save">
      <UCard><template #header><div class="job-vacancy-editor__section"><b>01</b><div><p>Основне</p><h2>Посада та роботодавець</h2></div></div></template><div class="dv-grid job-vacancy-editor__grid"><UFormField class="job-vacancy-editor__wide" label="Назва вакансії" required><UInput v-model="draft.title" maxlength="300" /></UFormField><UFormField label="Категорія" required><USelect v-model="draft.categoryId" value-key="value" :items="initial.references.categories.filter((item) => item.isActive || item.id === draft.categoryId).map((item) => ({ value: item.id, label: item.name }))" /></UFormField><UFormField label="Територія"><USelect v-model="draft.territorialUnitId" value-key="value" :items="[{ value: null, label: 'Уся громада' }, ...initial.references.territorialUnits.map((item) => ({ value: item.id, label: item.label }))]" /></UFormField><UFormField label="Роботодавець" required><USelect v-model="owner" value-key="value" :items="organizationOptions" /></UFormField><UFormField label="Контактна організація"><USelect v-model="contact" value-key="value" :items="[{ value: noOrganizationValue, label: 'Не вказано' }, ...organizationOptions]" /></UFormField></div></UCard>

      <UCard><template #header><div class="job-vacancy-editor__section"><b>02</b><div><p>Умови</p><h2>Кваліфікація та зайнятість</h2></div></div></template><div class="dv-grid job-vacancy-editor__grid"><UFormField label="Освіта"><UInput v-model="draft.education" maxlength="300" /></UFormField><UFormField label="Знання мов"><UInput v-model="draft.languageProficiency" maxlength="300" /></UFormField><UFormField label="Тип зайнятості"><USelect v-model="draft.employmentType" value-key="value" :items="Object.entries(jobEmploymentTypeLabels).map(([value, label]) => ({ value, label }))" /></UFormField><UFormField label="Категорія посади"><USelect v-model="draft.civilServiceCategory" value-key="value" :items="Object.entries(jobCivilServiceCategoryLabels).map(([value, label]) => ({ value, label }))" /></UFormField><UFormField label="Тип призначення"><USelect v-model="draft.appointmentType" value-key="value" :items="Object.entries(jobAppointmentTypeLabels).map(([value, label]) => ({ value, label }))" /></UFormField><UFormField label="Уточнення призначення"><UInput v-model="draft.appointmentNote" maxlength="200" /></UFormField><UFormField label="Оплата, грн" required><UInput v-model="draft.salaryAmount" inputmode="numeric" /></UFormField><UFormField label="Уточнення оплати"><UInput v-model="draft.salaryNote" maxlength="300" /></UFormField><div class="job-vacancy-editor__wide job-vacancy-editor__editor"><span>Досвід</span><RichTextEditor v-model="draft.experience" /></div><div class="job-vacancy-editor__wide job-vacancy-editor__editor"><span>Знання законодавства</span><RichTextEditor v-model="draft.legislationKnowledge" /></div></div></UCard>

      <UCard><template #header><div class="job-vacancy-editor__section"><b>03</b><div><p>Переліки</p><h2>Обов’язки та документи</h2></div></div></template><div class="job-vacancy-editor__rows"><section><header><h3>Обов’язки</h3><UButton type="button" size="sm" color="neutral" variant="ghost" leading-icon="i-lucide-plus" @click="addRow('responsibilities')">Додати</UButton></header><div v-for="(row, index) in draft.responsibilities" :key="row.id ?? index"><UInput v-model="row.text" maxlength="500" :aria-label="`Обов’язок ${index + 1}`" /><UButton type="button" :aria-label="`Видалити обов’язок ${index + 1}`" icon="i-lucide-x" color="error" variant="ghost" :disabled="draft.responsibilities.length === 1" @click="removeRow('responsibilities', index)" /></div></section><section><header><h3>Додаткові вимоги</h3><UButton type="button" size="sm" color="neutral" variant="ghost" leading-icon="i-lucide-plus" @click="addRow('additionalRequirements')">Додати</UButton></header><div v-for="(row, index) in draft.additionalRequirements" :key="row.id ?? index"><UInput v-model="row.text" maxlength="500" :aria-label="`Додаткова вимога ${index + 1}`" /><UButton type="button" :aria-label="`Видалити додаткову вимогу ${index + 1}`" icon="i-lucide-x" color="error" variant="ghost" @click="removeRow('additionalRequirements', index)" /></div></section><section><header><h3>Документи кандидата</h3><UButton type="button" size="sm" color="neutral" variant="ghost" leading-icon="i-lucide-plus" @click="addRow('requiredDocuments')">Додати</UButton></header><div v-for="(row, index) in draft.requiredDocuments" :key="row.id ?? index"><UInput v-model="row.text" maxlength="500" :aria-label="`Документ кандидата ${index + 1}`" /><UButton type="button" :aria-label="`Видалити документ кандидата ${index + 1}`" icon="i-lucide-x" color="error" variant="ghost" @click="removeRow('requiredDocuments', index)" /></div></section></div></UCard>

      <UCard><template #header><div class="job-vacancy-editor__section"><b>04</b><div><p>Строки</p><h2>Подання та конкурс</h2></div></div></template><div class="dv-grid job-vacancy-editor__grid"><UFormField label="Приймати документи до"><UInput v-model="applicationsCloseAt" type="datetime-local" /></UFormField><UFormField label="Дата конкурсу"><UInput v-model="competitionAt" type="datetime-local" /></UFormField><div class="job-vacancy-editor__wide"><UCheckbox v-model="hasCompetitionAddress" label="Вказати місце проведення конкурсу" /></div><template v-if="hasCompetitionAddress"><GeocodingAddressSearch class="job-vacancy-editor__wide" :selected-label="competitionAddress.provider === 'photon' ? 'Обрано з адресного пошуку' : null" @select="selectCompetitionAddress" @manual="useManualCompetitionAddress" /><UFormField class="job-vacancy-editor__wide" label="Адреса одним рядком" required><UInput v-model="competitionAddress.displayLabel" maxlength="1000" /></UFormField><UFormField label="Населений пункт"><UInput v-model="competitionAddress.locality" /></UFormField><UFormField label="Вулиця"><UInput v-model="competitionAddress.street" /></UFormField><UFormField label="Будинок"><UInput v-model="competitionAddress.building" /></UFormField><UFormField label="Поштовий індекс"><UInput v-model="competitionAddress.postcode" /></UFormField></template><div class="dv-dropzone job-vacancy-editor__wide job-vacancy-editor__upload"><label><span>Результат конкурсу, PDF до 10 МБ</span><input type="file" accept="application/pdf,.pdf" :disabled="uploading" @change="uploadResult" /></label><p v-if="uploading">Завантажуємо…</p><p v-else-if="uploadedResultName"><b>{{ uploadedResultName }}</b> буде прив’язано після збереження. <button type="button" @click="removeResult">Скасувати</button></p><p v-else-if="currentResult && !resultRemoved">Наявний файл: <b>{{ currentResult.originalName }}</b> <button type="button" @click="removeResult">Прибрати</button></p><p v-else-if="resultRemoved">Файл буде відв’язано після збереження.</p></div></div></UCard>

      <footer><span>Спочатку збережіть чернетку, потім опублікуйте її зі списку вакансій.</span><UButton type="submit" :loading="saving || uploading">{{ isNew ? 'Створити чернетку' : 'Зберегти вакансію' }}</UButton></footer>
    </form>
  </main>
</template>

<style scoped>
.job-vacancy-editor > header { display: flex; gap: var(--dv-space-6); align-items: end; justify-content: space-between; }
.job-vacancy-editor > header p,.job-vacancy-editor > header h1,.job-vacancy-editor > header span,.job-vacancy-editor h2,.job-vacancy-editor h3 { margin: 0; }
.job-vacancy-editor > header p,.job-vacancy-editor__section p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.job-vacancy-editor > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.job-vacancy-editor > header span { color: var(--ui-text-muted); }
.job-vacancy-editor > header > div:last-child { display: flex; gap: var(--dv-space-2); align-items: center; }
.job-vacancy-editor > form { display: grid; gap: var(--dv-space-4); }
.job-vacancy-editor__section { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--dv-space-3); align-items: start; }
.job-vacancy-editor__section > b { color: var(--ui-primary); font-size: 2rem; }
.job-vacancy-editor__section h2 { margin-top: var(--dv-space-1); }
.job-vacancy-editor__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--dv-space-4); align-items: end; }
.job-vacancy-editor__wide { grid-column: 1 / -1; }
.job-vacancy-editor__editor { display: grid; gap: var(--dv-space-2); }
.job-vacancy-editor__editor > span,.job-vacancy-editor__upload span { font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); }
.job-vacancy-editor__rows { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--dv-space-3); }
.job-vacancy-editor__rows section { display: grid; gap: var(--dv-space-2); align-content: start; padding: var(--dv-space-3); background: var(--ui-bg-elevated); }
.job-vacancy-editor__rows section > header { display: flex; gap: var(--dv-space-2); align-items: center; justify-content: space-between; }
.job-vacancy-editor__rows section > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--dv-space-1); }
.job-vacancy-editor__upload { display: grid; gap: var(--dv-space-2); padding: var(--dv-space-4); background: var(--ui-bg-elevated); border-top: .25rem solid var(--ui-primary); }
.job-vacancy-editor__upload label { display: grid; gap: var(--dv-space-2); }
.job-vacancy-editor__upload p { margin: 0; color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
.job-vacancy-editor__upload p button { padding: 0; color: var(--ui-primary); background: transparent; border: 0; font: inherit; font-weight: var(--dv-weight-bold); cursor: pointer; }
.job-vacancy-editor > form > footer { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: space-between; }
.job-vacancy-editor > form > footer span { color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
@media (max-width: 850px) { .job-vacancy-editor__rows { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 650px) { .job-vacancy-editor > header,.job-vacancy-editor > form > footer { align-items: start; flex-direction: column; } .job-vacancy-editor__grid { grid-template-columns: minmax(0, 1fr); } .job-vacancy-editor__wide { grid-column: auto; } }
</style>
