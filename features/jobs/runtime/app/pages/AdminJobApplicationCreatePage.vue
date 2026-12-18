<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  emptyJobDocument,
  type JobApplicationStatus,
  type JobWriteDocument,
  jobAdminApplicationCreateSchema,
} from '@dosvit/contracts/jobs'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'

import { jobDocumentHasVisibleText } from '../../jobs-form'
import { jobApplicationStatusLabels } from '../../jobs-view'
import { useJobsClient } from '../../use-jobs-client'
import JobsAdminNav from '../components/JobsAdminNav.vue'

const client = useJobsClient()
const memberProfileId = ref('')
const vacancyId = ref('')
const initialStatus = ref<JobApplicationStatus>('new')
const resumeDocument = ref<JobWriteDocument>(structuredClone(emptyJobDocument))
const accompanyingText = ref('')
const saving = ref(false)
const validationMessages = ref<string[]>([])
const actionError = ref('')
const { markSaved } = useUnsavedChanges(
  computed(() => ({
    memberProfileId: memberProfileId.value,
    vacancyId: vacancyId.value,
    initialStatus: initialStatus.value,
    resumeDocument: resumeDocument.value,
    accompanyingText: accompanyingText.value,
  })),
)

const { data: vacancies, error: loadError } = await useAsyncData(
  'jobs-admin-application-create-vacancies',
  () =>
    client.admin.vacancies.list({
      query: '',
      categoryIds: [],
      employmentTypes: [],
      territorialUnitIds: [],
      ownerIds: [],
      salaryMin: null,
      salaryMax: null,
      applicationsCloseFrom: null,
      applicationsCloseTo: null,
      states: ['published'],
      acceptingApplications: true,
      page: 1,
      pageSize: 50,
      view: 'list',
    }),
)

const create = async (): Promise<void> => {
  validationMessages.value = []
  actionError.value = ''
  if (!jobDocumentHasVisibleText(resumeDocument.value)) {
    validationMessages.value = ['resume: додайте текст резюме.']
    return
  }
  const parsed = jobAdminApplicationCreateSchema.safeParse({
    memberProfileId: memberProfileId.value,
    vacancyId: vacancyId.value,
    initialStatus: initialStatus.value,
    resume: { kind: 'text', document: resumeDocument.value },
    accompanyingText: accompanyingText.value.trim() || null,
  })
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'форма'}: ${issue.message}`,
    )
    return
  }

  saving.value = true
  try {
    const application = await client.admin.applications.create(parsed.data)
    markSaved()
    await navigateTo(`/jobs/applications/${application.id}`)
  } catch {
    actionError.value =
      'Заявку не зареєстровано. Перевірте профіль, вимоги вакансії та відсутність попередньої заявки.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Зареєструвати заявку · Вакансії' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy jobs-admin-application-create">
    <JobsAdminNav />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Від імені мешканця</p>
        <h1 class="dv-page-header__title">Нова заявка</h1>
        <span class="dv-page-header__lead">Працівник реєструє заявку, а система окремо фіксує кандидата й виконавця.</span>
      </div>
      <UButton to="/jobs/applications" color="neutral" variant="ghost">Скасувати</UButton>
    </header>

    <UAlert v-if="loadError" color="error" title="Вакансії не завантажено" description="Оновіть сторінку або перевірте доступ." />
    <form v-else @submit.prevent="create">
      <UCard>
        <template #header><strong>Кандидат і вакансія</strong></template>
        <div class="jobs-admin-application-create__fields">
          <MemberPicker v-model="memberProfileId" />
          <UFormField label="Вакансія" required>
            <USelect v-model="vacancyId" value-key="value" :items="(vacancies?.items ?? []).map((vacancy) => ({ value: vacancy.id, label: vacancy.title }))" placeholder="Оберіть відкриту вакансію" />
          </UFormField>
          <UFormField label="Початковий стан" required>
            <USelect v-model="initialStatus" value-key="value" :items="Object.entries(jobApplicationStatusLabels).map(([value, label]) => ({ value, label }))" />
          </UFormField>
        </div>
      </UCard>

      <UCard>
        <template #header><strong>Резюме кандидата</strong></template>
        <RichTextEditor v-model="resumeDocument" />
      </UCard>

      <UCard>
        <template #header><strong>Супровідний текст</strong></template>
        <UTextarea v-model="accompanyingText" class="w-full" :rows="7" :maxlength="1000" placeholder="Необов’язкове повідомлення від кандидата" />
      </UCard>

      <UAlert v-if="validationMessages.length" color="warning" title="Перевірте форму" :description="validationMessages.join(' ')" />
      <UAlert v-if="actionError" color="error" title="Не вдалося зареєструвати" :description="actionError" />
      <UButton type="submit" class="jobs-admin-application-create__submit" :loading="saving">Зареєструвати заявку</UButton>
    </form>
  </main>
</template>

<style scoped>
.jobs-admin-application-create > header { display: flex; gap: var(--dv-space-4); align-items: end; justify-content: space-between; }
.jobs-admin-application-create > header p,.jobs-admin-application-create > header h1,.jobs-admin-application-create > header span { margin: 0; }
.jobs-admin-application-create > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.jobs-admin-application-create > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.jobs-admin-application-create > header span { color: var(--ui-text-muted); }
.jobs-admin-application-create form { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--dv-space-4); }
.jobs-admin-application-create__submit { justify-self: end; }
.jobs-admin-application-create__fields { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr) minmax(180px, .55fr); gap: var(--dv-space-3); align-items: end; }
@media (max-width: 800px) { .jobs-admin-application-create > header { align-items: start; flex-direction: column; } .jobs-admin-application-create__fields { grid-template-columns: minmax(0, 1fr); } }
</style>
