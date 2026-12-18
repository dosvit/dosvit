<script setup lang="ts">
import {
  emptyJobDocument,
  type JobWriteDocument,
  jobApplicationCreateSchema,
} from '@dosvit/contracts/jobs'
import RichTextEditor from '@dosvit/rich-text/vue'
import { navigateTo, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { ref } from 'vue'
import { jobDocumentHasVisibleText, validateJobPdf } from '../../jobs-form'
import { formatJobDate, jobOrganizationLabel } from '../../jobs-view'
import { useJobsClient } from '../../use-jobs-client'
import JobsPublicNav from '../components/JobsPublicNav.vue'

const client = useJobsClient()
const route = useRoute()
const id = typeof route.params.id === 'string' ? route.params.id : ''
const { data: vacancy, error: loadError } = await useAsyncData(
  `jobs-public-apply:${id}`,
  () => client.vacancies.get({ id }),
)

const resumeKind = ref<'text' | 'file'>('text')
const resumeDocument = ref<JobWriteDocument>(structuredClone(emptyJobDocument))
const resumeObjectId = ref<string | null>(null)
const resumeFileName = ref('')
const accompanyingText = ref('')
const uploading = ref(false)
const saving = ref(false)
const validationMessages = ref<string[]>([])
const actionError = ref('')

const uploadResume = async (event: Event): Promise<void> => {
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
    resumeObjectId.value = object.id
    resumeFileName.value = file.name
  } catch {
    actionError.value =
      'Резюме не завантажено. Перевірте PDF, розмір до 10 МБ і повторіть.'
  } finally {
    uploading.value = false
  }
}

const submit = async (): Promise<void> => {
  validationMessages.value = []
  actionError.value = ''
  if (
    resumeKind.value === 'text' &&
    !jobDocumentHasVisibleText(resumeDocument.value)
  ) {
    validationMessages.value = ['resume: додайте текст резюме.']
    return
  }
  const parsed = jobApplicationCreateSchema.safeParse({
    vacancyId: id,
    resume:
      resumeKind.value === 'text'
        ? { kind: 'text', document: resumeDocument.value }
        : { kind: 'file', objectId: resumeObjectId.value ?? '' },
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
    const application = await client.applications.create(parsed.data)
    await navigateTo(`/user/jobs?id=${application.id}`)
  } catch {
    actionError.value =
      'Заявку не подано. Увійдіть до організації громади та перевірте профіль, дедлайн і чи не подавали ви заявку раніше.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Подати заявку на вакансію · DOSVIT' })
</script>

<template>
  <main class="job-apply">
    <JobsPublicNav />
    <header><div><p>Участь у конкурсі</p><h1>Подати<br />заявку</h1></div><aside v-if="vacancy"><b>{{ vacancy.title }}</b><span>{{ jobOrganizationLabel(vacancy.owner) }}</span><span>Документи до {{ formatJobDate(vacancy.applicationsCloseAt) }}</span><NuxtLink :to="vacancy.publicPath">Переглянути вакансію <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink></aside></header>

    <section v-if="loadError || !vacancy" class="dv-notice" role="alert"><b>Форма не готова</b><span>Вакансію не знайдено або розділ вимкнено.</span></section>
    <section v-else-if="!vacancy.acceptingApplications || vacancy.hasApplied" class="dv-notice" role="alert"><b>{{ vacancy.hasApplied ? 'Заявку вже подано' : 'Прийом заявок завершено' }}</b><NuxtLink :to="vacancy.hasApplied ? '/user/jobs' : vacancy.publicPath">{{ vacancy.hasApplied ? 'Перейти до моїх заявок' : 'Повернутися до вакансії' }} <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink></section>
    <section v-if="validationMessages.length" class="dv-notice" role="alert"><b>Перевірте форму</b><ul><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul></section>
    <section v-if="actionError" class="dv-notice" role="alert"><b>Не вдалося продовжити</b><span>{{ actionError }}</span></section>

    <form v-if="vacancy?.acceptingApplications && !vacancy.hasApplied" @submit.prevent="submit">
      <section><header><b>01</b><div><p>Резюме</p><h2>Розкажіть про досвід</h2></div></header><div class="job-apply__resume"><fieldset><legend>Формат резюме</legend><label><input v-model="resumeKind" type="radio" value="text" /> Заповнити на сайті</label><label><input v-model="resumeKind" type="radio" value="file" /> Додати PDF</label></fieldset><div v-if="resumeKind === 'text'"><span>Текст резюме</span><RichTextEditor v-model="resumeDocument" /></div><div v-else class="dv-dropzone job-apply__upload"><label><span>PDF, до 10 МБ</span><input type="file" accept="application/pdf,.pdf" :disabled="uploading" @change="uploadResume" /></label><p v-if="uploading">Завантажуємо…</p><p v-else-if="resumeObjectId"><b>{{ resumeFileName }}</b> готовий до подання.</p></div></div></section>

      <section><header><b>02</b><div><p>Супровід</p><h2>Додайте повідомлення</h2></div></header><label class="job-apply__note"><span>Супровідний текст, необов’язково</span><textarea v-model="accompanyingText" maxlength="1000" rows="8" placeholder="Коротко поясніть мотивацію та важливі деталі" /><small>{{ accompanyingText.length }} / 1000</small></label></section>

      <section><header><b>03</b><div><p>Підтвердження</p><h2>Надішліть заявку</h2></div></header><div class="job-apply__confirm"><p>Ім’я та контактні дані буде взято з вашого профілю громади. Після подання резюме побачать лише уповноважені працівники.</p><button type="submit" :disabled="saving || uploading">{{ saving ? 'Надсилаємо…' : 'Подати заявку' }}</button></div></section>
    </form>
  </main>
</template>

<style scoped>
.job-apply { width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-section-gap) 0 6rem; color: var(--dv-text); }
.job-apply > header { display: grid; grid-template-columns: 1.35fr .65fr; gap: var(--dv-space-12); align-items: end; padding: var(--dv-section-gap) 0 3rem; }
.job-apply > header p,.job-apply > header h1 { margin: 0; }
.job-apply > header p,.job-apply form section > header p { color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.job-apply > header h1 { margin-top: var(--dv-space-3); font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.job-apply > header aside { display: grid; gap: var(--dv-space-2); padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-top: .3rem solid var(--dv-accent); border-radius: var(--dv-radius-md); }
.job-apply > header aside span { color: var(--dv-text-muted); font-size: var(--dv-text-xs); }
.job-apply > header aside a { color: var(--dv-accent); font-weight: var(--dv-weight-bold); }


.job-apply form { display: grid; gap: var(--dv-space-4); }
.job-apply form > section { display: grid; grid-template-columns: minmax(180px, .45fr) minmax(0, 1.55fr); gap: var(--dv-space-8); padding: var(--dv-space-8) 0; border-top: var(--dv-border-width) solid var(--dv-border); }
.job-apply form section > header { display: grid; min-width: 0; grid-template-columns: auto minmax(0, 1fr); gap: var(--dv-space-3); align-content: start; }
.job-apply form section > header > b { color: var(--dv-accent); font-size: 2rem; }
.job-apply form section > header p,.job-apply form section > header h2 { min-width: 0; overflow-wrap: break-word; margin: 0; }
.job-apply form section > header h2 { min-width: 0; overflow-wrap: break-word; margin-top: var(--dv-space-1); font-size: 1.7rem; letter-spacing: var(--dv-tracking-tight); }
.job-apply__resume,.job-apply__confirm { display: grid; gap: var(--dv-space-4); }
.job-apply__resume fieldset { display: flex; gap: var(--dv-space-4); margin: 0; padding: var(--dv-space-4); background: var(--dv-surface-sunken); border: 0; border-radius: var(--dv-radius-md); }
.job-apply__resume legend,.job-apply__resume > div > span,.job-apply__upload span,.job-apply__note > span { font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.job-apply__resume > div { display: grid; gap: var(--dv-space-2); }
.job-apply__upload { padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-top: .25rem solid var(--dv-accent); border-radius: var(--dv-radius-md); }
.job-apply__upload p { margin: 0; font-size: var(--dv-text-xs); }
.job-apply__note { display: grid; gap: var(--dv-space-2); }
.job-apply__note textarea { resize: vertical; padding: var(--dv-space-3); border: var(--dv-border-width) solid var(--dv-border); border-radius: var(--dv-radius-sm); font: inherit; }
.job-apply__note small { justify-self: end; color: var(--dv-text-muted); }
.job-apply__confirm { padding: var(--dv-space-5); background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}
.job-apply__confirm p { margin: 0; line-height: var(--dv-leading-normal); }
.job-apply__confirm button { justify-self: start; padding: .9rem var(--dv-space-5); color: var(--dv-text-inverse); background: var(--dv-accent); border: 0; font: inherit; font-weight: var(--dv-weight-bold); }
.job-apply__confirm button:disabled { opacity: .55; }
@media (max-width: 750px) { .job-apply > header,.job-apply form > section { grid-template-columns: 1fr; } .job-apply__resume fieldset { align-items: start; flex-direction: column; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
