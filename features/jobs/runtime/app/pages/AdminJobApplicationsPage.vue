<script setup lang="ts">
import type {
  JobApplicationSource,
  JobApplicationStatus,
  JobVacancyState,
} from '@dosvit/contracts/jobs'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  formatJobDate,
  jobApplicationSourceLabels,
  jobApplicationStatusLabels,
  jobVacancyStateLabels,
} from '../../jobs-view'
import { useJobsClient } from '../../use-jobs-client'
import JobStatusBadge from '../components/JobStatusBadge.vue'
import JobsAdminNav from '../components/JobsAdminNav.vue'

const client = useJobsClient()
const yearForms = {
  one: 'рік',
  few: 'роки',
  many: 'років',
} as const
const route = useRoute()
const router = useRouter()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const statuses = ref<JobApplicationStatus[]>([])
const sources = ref<JobApplicationSource[]>([])
const vacancyStates = ref<JobVacancyState[]>([])
const sort = ref<
  'submitted-desc' | 'submitted-asc' | 'applicant-asc' | 'applicant-desc'
>('submitted-desc')
const page = ref(Math.max(1, Number(route.query.page) || 1))

const request = () => ({
  query: query.value.trim(),
  vacancyIds: [],
  vacancyStates: vacancyStates.value,
  statuses: statuses.value,
  sources: sources.value,
  submittedFrom: null,
  submittedTo: null,
  page: page.value,
  pageSize: 50,
  sort: sort.value,
})

const { data, error, pending, refresh } = await useAsyncData(
  'jobs-admin-applications',
  () => client.admin.applications.list(request()),
)

const pageCount = computed(() =>
  data.value
    ? Math.max(1, Math.ceil(data.value.total / data.value.pageSize))
    : 1,
)

const apply = async (): Promise<void> => {
  page.value = 1
  await router.replace({ query: query.value.trim() ? { q: query.value } : {} })
  await refresh()
}

const reset = async (): Promise<void> => {
  query.value = ''
  statuses.value = []
  sources.value = []
  vacancyStates.value = []
  sort.value = 'submitted-desc'
  await apply()
}

const changePage = async (next: number): Promise<void> => {
  page.value = next
  await router.replace({ query: { ...route.query, page: String(next) } })
  await refresh()
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy jobs-admin-applications">
    <JobsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Кандидати</p><h1 class="dv-page-header__title">Заявки на вакансії</h1><span class="dv-page-header__lead">Персональні дані й резюме доступні лише уповноваженим працівникам.</span></div><div class="dv-page-header__aside"><UButton to="/jobs/applications/new">Зареєструвати заявку</UButton></div></header>
    <UAlert v-if="error" color="error" title="Заявки не завантажено" description="Перевірте дозвіл або повторіть спробу." />
    <form class="dv-filter-bar jobs-admin-applications__filters" @submit.prevent="apply"><UFormField label="Пошук"><UInput v-model="query" type="search" maxlength="200" placeholder="Кандидат або вакансія" /></UFormField><UFormField label="Стан заявки"><USelect v-model="statuses" multiple value-key="value" placeholder="Усі стани" :items="Object.entries(jobApplicationStatusLabels).map(([value, label]) => ({ value, label }))" /></UFormField><UFormField label="Джерело"><USelect v-model="sources" multiple value-key="value" placeholder="Усі джерела" :items="Object.entries(jobApplicationSourceLabels).map(([value, label]) => ({ value, label }))" /></UFormField><UFormField label="Стан вакансії"><USelect v-model="vacancyStates" multiple value-key="value" placeholder="Усі стани" :items="Object.entries(jobVacancyStateLabels).map(([value, label]) => ({ value, label }))" /></UFormField><UFormField label="Порядок"><USelect v-model="sort" value-key="value" :items="[{ value: 'submitted-desc', label: 'Нові спочатку' }, { value: 'submitted-asc', label: 'Старі спочатку' }, { value: 'applicant-asc', label: 'Кандидат А–Я' }, { value: 'applicant-desc', label: 'Кандидат Я–А' }]" /></UFormField><div><UButton type="submit" :loading="pending">Застосувати</UButton><UButton type="button" color="neutral" variant="ghost" @click="reset">Скинути</UButton></div></form>
    <p class="jobs-admin-applications__summary" aria-live="polite">{{ pending ? 'Оновлюємо…' : `Знайдено ${data?.total ?? 0}` }}</p>
    <div v-if="data?.items.length" class="jobs-admin-applications__table"><table><thead><tr><th>Кандидат</th><th>Заявка</th><th>Вакансія</th><th>Контакт</th><th>Подано</th><th><span class="sr-only">Дія</span></th></tr></thead><tbody><tr v-for="application in data.items" :key="application.id"><td><b>{{ application.applicant.displayName }}</b><small v-if="application.applicant.ageAtSubmission !== null">{{ application.applicant.ageAtSubmission }} {{ ukrainianPlural(application.applicant.ageAtSubmission, yearForms) }} на момент подання</small></td><td><JobStatusBadge kind="application" :value="application.status" /><small>{{ jobApplicationSourceLabels[application.source] }}</small></td><td><b>{{ application.vacancy.title }}</b><small><JobStatusBadge kind="vacancy" :value="application.vacancy.state" /></small></td><td><span>{{ application.applicant.email ?? 'Email не вказано' }}</span><small>{{ application.applicant.phone ?? 'Телефон не вказано' }}</small></td><td>{{ formatJobDate(application.submittedAt) }}</td><td><UButton :to="`/jobs/applications/${application.id}`" size="sm" color="neutral" variant="soft">Відкрити</UButton></td></tr></tbody></table></div>
    <UEmpty v-else-if="!pending && !error" icon="i-lucide-users-round" title="Заявок за цими умовами немає" description="Змініть фільтри або дочекайтеся нових відгуків." />
    <footer v-if="pageCount > 1"><UButton color="neutral" variant="outline" :disabled="page <= 1" @click="changePage(page - 1)">Назад</UButton><span>Сторінка {{ page }} з {{ pageCount }}</span><UButton color="neutral" variant="outline" :disabled="page >= pageCount" @click="changePage(page + 1)">Далі</UButton></footer>
  </main>
</template>

<style scoped>
.jobs-admin-applications > header p,.jobs-admin-applications > header h1,.jobs-admin-applications > header span { margin: 0; }
.jobs-admin-applications > header { display: flex; gap: var(--dv-space-4); align-items: end; justify-content: space-between; }
.jobs-admin-applications > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.jobs-admin-applications > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.jobs-admin-applications > header span,.jobs-admin-applications__summary { color: var(--ui-text-muted); }
.jobs-admin-applications__filters { display: grid; grid-template-columns: minmax(0, 1.2fr) repeat(4, minmax(0, .8fr)) auto; gap: var(--dv-space-3); align-items: end; }
.jobs-admin-applications__filters > div:last-child { display: flex; gap: var(--dv-space-1); }
.jobs-admin-applications__summary { margin: 0; font-size: var(--dv-text-xs); }
.jobs-admin-applications__table { position: relative; overflow-x: auto; border: var(--dv-border-width) solid var(--ui-border); border-radius: .55rem; }
.jobs-admin-applications table { width: 100%; min-width: 56rem; border-collapse: collapse; background: var(--ui-bg); }
.jobs-admin-applications th,.jobs-admin-applications td { padding: var(--dv-space-3); text-align: left; vertical-align: top; border-bottom: var(--dv-border-width) solid var(--ui-border); }
.jobs-admin-applications th { color: var(--ui-text-muted); background: var(--ui-bg-elevated); font-size: var(--dv-text-2xs); text-transform: uppercase; }
.jobs-admin-applications td { font-size: var(--dv-text-xs); }
.jobs-admin-applications small { display: block; margin-top: var(--dv-space-1); color: var(--ui-text-muted); }
.jobs-admin-applications > footer { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: center; }
@media (max-width: 1050px) { .jobs-admin-applications__filters { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 680px) { .jobs-admin-applications > header { align-items: start; flex-direction: column; } .jobs-admin-applications__filters { grid-template-columns: minmax(0, 1fr); } }
</style>
