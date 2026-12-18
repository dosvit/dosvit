<script setup lang="ts">
import {
  createUnsavedChangesBoundary,
  useUnsavedChanges,
} from '@dosvit/admin-forms/unsaved-changes'
import {
  emptyJobDocument,
  type JobApplicationStatus,
  type JobWriteDocument,
} from '@dosvit/contracts/jobs'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  formatJobDate,
  formatJobFileSize,
  jobApplicationSourceLabels,
  jobApplicationStatusLabels,
  jobAvailableApplicationStatuses,
} from '../../jobs-view'
import { useJobsClient } from '../../use-jobs-client'
import JobRichText from '../components/JobRichText.vue'
import JobStatusBadge from '../components/JobStatusBadge.vue'
import JobsAdminNav from '../components/JobsAdminNav.vue'

const client = useJobsClient()
const route = useRoute()
const id =
  typeof route.params.applicationId === 'string'
    ? route.params.applicationId
    : ''
const {
  data: application,
  error,
  pending,
  refresh,
} = await useAsyncData(`jobs-admin-application:${id}`, () =>
  client.admin.applications.get({ id }),
)
const status = ref<JobApplicationStatus>(application.value?.status ?? 'new')
const notes = ref<JobWriteDocument>(
  structuredClone(application.value?.internalNotes ?? emptyJobDocument),
)
const currentRevision = ref(application.value?.revision ?? 0)
const saving = ref(false)
const actionError = ref('')
const actionMessage = ref('')
const statusBoundary = createUnsavedChangesBoundary(status)
const notesBoundary = createUnsavedChangesBoundary(notes)
const { markSaved: markStatusSaved } = statusBoundary
const { markSaved: markNotesSaved } = notesBoundary
useUnsavedChanges(() => ({
  status: statusBoundary.hasChanges.value,
  notes: notesBoundary.hasChanges.value,
}))
markStatusSaved()
markNotesSaved()
const statusOptions = computed(() =>
  jobAvailableApplicationStatuses(
    application.value?.status ?? status.value,
  ).map((value) => ({ value, label: jobApplicationStatusLabels[value] })),
)

const run = async (
  operation: () => Promise<{ readonly revision: number }>,
  message: string,
  markSaved: () => void,
): Promise<void> => {
  saving.value = true
  actionError.value = ''
  actionMessage.value = ''
  try {
    const saved = await operation()
    currentRevision.value = saved.revision
    actionMessage.value = message
    await refresh()
    markSaved()
  } catch {
    actionError.value =
      'Зміни не збережено. Оновіть сторінку після конфлікту або перевірте дозвіл.'
  } finally {
    saving.value = false
  }
}

const saveStatus = (): Promise<void> =>
  run(
    () =>
      client.admin.applications.updateStatus({
        id,
        expectedRevision: currentRevision.value,
        status: status.value,
      }),
    'Стан заявки оновлено.',
    markStatusSaved,
  )

const saveNotes = (): Promise<void> =>
  run(
    () =>
      client.admin.applications.updateNotes({
        id,
        expectedRevision: currentRevision.value,
        internalNotes: notes.value,
      }),
    'Внутрішні нотатки збережено.',
    markNotesSaved,
  )

const downloadResume = async (): Promise<void> => {
  if (!application.value?.resumeFile) return
  actionError.value = ''
  try {
    const result = await client.admin.applications.downloadResume({
      relationId: application.value.resumeFile.relationId,
    })
    globalThis.open?.(result.url, '_blank', 'noopener,noreferrer')
  } catch {
    actionError.value = 'Файл резюме тимчасово недоступний.'
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy job-application-detail">
    <JobsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Картка кандидата</p><h1 class="dv-page-header__title">{{ application?.applicant.displayName ?? 'Заявка' }}</h1><span class="dv-page-header__lead" v-if="application">{{ application.vacancy.title }} · подано {{ formatJobDate(application.submittedAt) }}</span></div><div class="dv-page-header__aside"><UButton to="/jobs/applications" color="neutral" variant="outline" leading-icon="i-lucide-arrow-left">До заявок</UButton></div></header>
    <UAlert v-if="error || actionError" color="error" title="Дію не виконано" :description="actionError || 'Заявку не завантажено.'"><template #actions><UButton v-if="error" size="sm" @click="refresh()">Повторити</UButton></template></UAlert>
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />
    <p v-if="pending && !application" aria-live="polite">Завантажуємо заявку…</p>

    <template v-if="application">
      <section class="job-application-detail__summary"><UCard><span class="job-application-detail__label">Стан</span><JobStatusBadge kind="application" :value="application.status" /></UCard><UCard><span class="job-application-detail__label">Джерело</span><b>{{ jobApplicationSourceLabels[application.source] }}</b></UCard><UCard><span class="job-application-detail__label">Подано</span><b>{{ formatJobDate(application.submittedAt) }}</b></UCard></section>
      <div class="dv-layout job-application-detail__layout">
        <div>
          <UCard><template #header><h2>Профіль на момент подання</h2></template><dl class="job-application-detail__profile"><div><dt>ПІБ</dt><dd>{{ application.applicant.displayName }}</dd></div><div><dt>Дата народження</dt><dd>{{ application.applicant.birthDate ?? 'Не вказано' }}</dd></div><div><dt>Вік</dt><dd>{{ application.applicant.ageAtSubmission ?? 'Не вказано' }}</dd></div><div><dt>Email</dt><dd>{{ application.applicant.email ?? 'Не вказано' }}</dd></div><div><dt>Телефон</dt><dd>{{ application.applicant.phone ?? 'Не вказано' }}</dd></div><div><dt>Адреса реєстрації</dt><dd>{{ application.applicant.registrationAddress?.displayLabel ?? 'Не вказано' }}</dd></div><div><dt>Адреса проживання</dt><dd>{{ application.applicant.livingAddress?.displayLabel ?? 'Не вказано' }}</dd></div></dl></UCard>
          <UCard><template #header><h2>Резюме</h2></template><JobRichText v-if="application.resumeHtml" :html="application.resumeHtml" /><button v-else-if="application.resumeFile" type="button" class="job-application-detail__file" @click="downloadResume"><span aria-hidden="true"><UIcon name="i-lucide-download" /></span><div><b>{{ application.resumeFile.originalName }}</b><small>PDF · {{ formatJobFileSize(application.resumeFile.byteSize) }}</small></div></button></UCard>
          <UCard v-if="application.accompanyingText"><template #header><h2>Супровідний текст</h2></template><p class="job-application-detail__text">{{ application.accompanyingText }}</p></UCard>
        </div>
        <aside>
          <UCard><template #header><h2>Рішення</h2></template><form class="dv-form job-application-detail__form" @submit.prevent="saveStatus"><UFormField label="Стан заявки"><USelect v-model="status" value-key="value" :items="statusOptions" /></UFormField><UButton type="submit" :loading="saving" :disabled="status === application.status">Оновити стан</UButton></form></UCard>
          <UCard><template #header><h2>Внутрішні нотатки</h2></template><form class="dv-form job-application-detail__form" @submit.prevent="saveNotes"><p>Цей текст не бачить кандидат.</p><RichTextEditor v-model="notes" /><UButton type="submit" :loading="saving">Зберегти нотатки</UButton></form></UCard>
          <UCard><template #header><h2>Вакансія</h2></template><b>{{ application.vacancy.title }}</b><p>{{ application.vacancy.category.name }}</p><UButton :to="`/jobs/vacancies/${application.vacancy.id}`" color="neutral" variant="soft">Відкрити вакансію</UButton></UCard>
        </aside>
      </div>
    </template>
  </main>
</template>

<style scoped>
.job-application-detail > header { display: flex; gap: var(--dv-space-6); align-items: end; justify-content: space-between; }
.job-application-detail > header p,.job-application-detail > header h1,.job-application-detail > header span,.job-application-detail h2 { margin: 0; }
.job-application-detail > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.job-application-detail > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.job-application-detail > header span { color: var(--ui-text-muted); }
.job-application-detail__summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--dv-space-3); }
.job-application-detail__summary :deep(.rounded-lg) { display: grid; gap: var(--dv-space-2); border-top: .25rem solid var(--ui-primary); }
/* A class, not a bare `span`: the scoped selector would also restyle the badge root. */
.job-application-detail__label { display: block; margin-bottom: var(--dv-space-2); color: var(--ui-text-muted); font-size: var(--dv-text-2xs); text-transform: uppercase; }
.job-application-detail__summary b { display: block; }

.job-application-detail__layout > div,.job-application-detail__layout > aside { display: grid; gap: var(--dv-space-3); }
.job-application-detail__profile { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--dv-space-3); margin: 0; }
.job-application-detail__profile div { padding: var(--dv-space-3); background: var(--ui-bg-elevated); }
.job-application-detail__profile dt,.job-application-detail__profile dd { margin: 0; }
.job-application-detail__profile dt { color: var(--ui-text-muted); font-size: var(--dv-text-2xs); }
.job-application-detail__profile dd { margin-top: var(--dv-space-1); font-weight: var(--dv-weight-bold); overflow-wrap: anywhere; }
.job-application-detail__file { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--dv-space-3); width: 100%; padding: var(--dv-space-3); text-align: left; background: var(--ui-bg-elevated); border: 0; }
.job-application-detail__file > span { display: grid; place-items: center; width: 2.5rem; height: 2.5rem; color: var(--dv-text-inverse); background: var(--ui-primary); }
.job-application-detail__file div { display: grid; gap: var(--dv-space-1); }
.job-application-detail__file small { color: var(--ui-text-muted); }
.job-application-detail__text { line-height: var(--dv-leading-normal); white-space: pre-wrap; }
.job-application-detail__form { display: grid; gap: var(--dv-space-3); }
.job-application-detail__form > p { margin: 0; color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
@media (max-width: 850px) { .job-application-detail__summary { grid-template-columns: repeat(2, minmax(0, 1fr)); } .job-application-detail__layout { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) { .job-application-detail > header { align-items: start; flex-direction: column; } .job-application-detail__profile { grid-template-columns: minmax(0, 1fr); } }
</style>
