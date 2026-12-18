<script setup lang="ts">
import type { JobVacancyState } from '@dosvit/contracts/jobs'
import { useAsyncData, useRoute, useRouter } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  formatJobDate,
  formatJobSalary,
  jobEmploymentTypeLabels,
  jobOrganizationLabel,
  jobVacancyStateLabels,
} from '../../jobs-view'
import { useJobsClient } from '../../use-jobs-client'
import JobStatusBadge from '../components/JobStatusBadge.vue'
import JobsAdminNav from '../components/JobsAdminNav.vue'

const client = useJobsClient()
const route = useRoute()
const router = useRouter()
const query = ref(typeof route.query.q === 'string' ? route.query.q : '')
const states = ref<JobVacancyState[]>([])
const categoryIds = ref<string[]>([])
const acceptingApplications = ref<'all' | 'yes' | 'no'>('all')
const page = ref(Math.max(1, Number(route.query.page) || 1))
const actionError = ref('')
const actionMessage = ref('')
const actingId = ref('')

const request = () => ({
  query: query.value.trim(),
  categoryIds: categoryIds.value,
  employmentTypes: [],
  territorialUnitIds: [],
  ownerIds: [],
  salaryMin: null,
  salaryMax: null,
  applicationsCloseFrom: null,
  applicationsCloseTo: null,
  states: states.value,
  acceptingApplications:
    acceptingApplications.value === 'all'
      ? null
      : acceptingApplications.value === 'yes',
  page: page.value,
  pageSize: 50,
  view: 'list' as const,
})

const { data, error, pending, refresh } = await useAsyncData(
  'jobs-admin-vacancies',
  async () => {
    const [list, references] = await Promise.all([
      client.admin.vacancies.list(request()),
      client.admin.references({}),
    ])
    return { list, references }
  },
)

const pageCount = computed(() =>
  data.value
    ? Math.max(1, Math.ceil(data.value.list.total / data.value.list.pageSize))
    : 1,
)

const apply = async (): Promise<void> => {
  page.value = 1
  await router.replace({ query: query.value.trim() ? { q: query.value } : {} })
  await refresh()
}

const reset = async (): Promise<void> => {
  query.value = ''
  states.value = []
  categoryIds.value = []
  acceptingApplications.value = 'all'
  await apply()
}

const transition = async (
  id: string,
  action: 'publish' | 'archive' | 'restore',
): Promise<void> => {
  actionError.value = ''
  actionMessage.value = ''
  actingId.value = id
  try {
    const vacancy = await client.admin.vacancies.get({ id })
    await client.admin.vacancies[action]({
      id,
      expectedRevision: vacancy.revision,
    })
    actionMessage.value =
      action === 'publish'
        ? 'Вакансію опубліковано.'
        : action === 'archive'
          ? 'Вакансію перенесено до архіву.'
          : 'Вакансію відновлено та опубліковано.'
    await refresh()
  } catch {
    actionError.value =
      'Стан не змінено. Оновіть список і перевірте дозвіл та заповнення вакансії.'
  } finally {
    actingId.value = ''
  }
}

const changePage = async (next: number): Promise<void> => {
  page.value = next
  await router.replace({ query: { ...route.query, page: String(next) } })
  await refresh()
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy jobs-admin-vacancies">
    <JobsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Кадрові конкурси</p><h1 class="dv-page-header__title">Вакансії</h1><span class="dv-page-header__lead">Чернетки, публікації, строки подання та архів.</span></div><div class="dv-page-header__aside"><UButton to="/jobs/vacancies/new" icon="i-lucide-plus">Створити вакансію</UButton></div></header>
    <UAlert v-if="error || actionError" color="error" title="Дію не виконано" :description="actionError || 'Список не завантажено.'" />
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />
    <form class="dv-filter-bar jobs-admin-vacancies__filters" @submit.prevent="apply"><UFormField label="Пошук"><UInput v-model="query" type="search" maxlength="200" placeholder="Назва, освіта або досвід" /></UFormField><UFormField label="Стан"><USelect v-model="states" multiple value-key="value" placeholder="Усі стани" :items="Object.entries(jobVacancyStateLabels).map(([value, label]) => ({ value, label }))" /></UFormField><UFormField label="Категорія"><USelect v-model="categoryIds" multiple value-key="value" placeholder="Усі категорії" :items="(data?.references.categories ?? []).map((item) => ({ value: item.id, label: item.name }))" /></UFormField><UFormField label="Прийом заявок"><USelect v-model="acceptingApplications" value-key="value" :items="[{ value: 'all', label: 'Усі' }, { value: 'yes', label: 'Відкрито' }, { value: 'no', label: 'Закрито' }]" /></UFormField><div><UButton type="submit" :loading="pending">Застосувати</UButton><UButton type="button" color="neutral" variant="ghost" @click="reset">Скинути</UButton></div></form>
    <section class="jobs-admin-vacancies__summary" aria-live="polite"><span>{{ pending ? 'Оновлюємо…' : `Знайдено ${data?.list.total ?? 0}` }}</span><NuxtLink to="/jobs/statistics">Статистика <UIcon name="i-lucide-arrow-right" aria-hidden="true" /></NuxtLink></section>
    <div v-if="data?.list.items.length" class="jobs-admin-vacancies__table"><table><thead><tr><th>Вакансія</th><th>Стан</th><th>Роботодавець</th><th>Оплата</th><th>Подання</th><th><span class="sr-only">Дії</span></th></tr></thead><tbody><tr v-for="vacancy in data.list.items" :key="vacancy.id"><td><div class="jobs-admin-vacancies__title"><i :style="{ background: vacancy.category.color }" /><div><NuxtLink :to="`/jobs/vacancies/${vacancy.id}`">{{ vacancy.title }}</NuxtLink><small>{{ vacancy.category.name }} · {{ jobEmploymentTypeLabels[vacancy.employmentType] }}</small></div></div></td><td><JobStatusBadge kind="vacancy" :value="vacancy.state" /><small>{{ vacancy.acceptingApplications ? 'Заявки відкрито' : 'Заявки закрито' }}</small></td><td>{{ jobOrganizationLabel(vacancy.owner) }}</td><td><b>{{ formatJobSalary(vacancy.salaryAmount) }}</b></td><td>{{ formatJobDate(vacancy.applicationsCloseAt) }}</td><td><div class="dv-actions jobs-admin-vacancies__actions"><UButton :to="`/jobs/vacancies/${vacancy.id}`" size="sm" color="neutral" variant="soft">Відкрити</UButton><UButton v-if="vacancy.state === 'draft'" size="sm" variant="ghost" :loading="actingId === vacancy.id" @click="transition(vacancy.id, 'publish')">Опублікувати</UButton><UButton v-else-if="vacancy.state === 'published'" size="sm" color="error" variant="ghost" :loading="actingId === vacancy.id" @click="transition(vacancy.id, 'archive')">В архів</UButton><UButton v-else size="sm" color="success" variant="ghost" :loading="actingId === vacancy.id" @click="transition(vacancy.id, 'restore')">Відновити</UButton></div></td></tr></tbody></table></div>
    <UEmpty v-else-if="!pending && !error" icon="i-lucide-briefcase-business" title="Вакансій за цими умовами немає" description="Змініть фільтри або створіть нову вакансію." />
    <footer v-if="pageCount > 1"><UButton color="neutral" variant="outline" :disabled="page <= 1" @click="changePage(page - 1)">Назад</UButton><span>Сторінка {{ page }} з {{ pageCount }}</span><UButton color="neutral" variant="outline" :disabled="page >= pageCount" @click="changePage(page + 1)">Далі</UButton></footer>
  </main>
</template>

<style scoped>
.jobs-admin-vacancies > header { display: flex; gap: var(--dv-space-6); align-items: end; justify-content: space-between; }
.jobs-admin-vacancies > header p,.jobs-admin-vacancies > header h1,.jobs-admin-vacancies > header span { margin: 0; }
.jobs-admin-vacancies > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.jobs-admin-vacancies > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.jobs-admin-vacancies > header span,.jobs-admin-vacancies__summary { color: var(--dv-text-muted); }
.jobs-admin-vacancies__filters { display: grid; grid-template-columns: minmax(0, 1.2fr) repeat(3, minmax(0, .8fr)) auto; gap: var(--dv-space-3); align-items: end; }
.jobs-admin-vacancies__filters > div:last-child { display: flex; gap: var(--dv-space-1); }
.jobs-admin-vacancies__summary { display: flex; justify-content: space-between; font-size: var(--dv-text-xs); }
.jobs-admin-vacancies__summary a { color: var(--ui-primary); font-weight: var(--dv-weight-bold); }
.jobs-admin-vacancies__table { position: relative; overflow-x: auto; border: var(--dv-border-width) solid var(--ui-border); border-radius: .55rem; }
.jobs-admin-vacancies table { width: 100%; min-width: 56rem; border-collapse: collapse; background: var(--ui-bg); }
.jobs-admin-vacancies th,.jobs-admin-vacancies td { padding: var(--dv-space-3); text-align: left; vertical-align: top; border-bottom: var(--dv-border-width) solid var(--ui-border); }
.jobs-admin-vacancies th { color: var(--ui-text-muted); background: var(--ui-bg-elevated); font-size: var(--dv-text-2xs); text-transform: uppercase; }
.jobs-admin-vacancies td { font-size: var(--dv-text-xs); }
.jobs-admin-vacancies__title { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--dv-space-3); min-width: 15rem; }
.jobs-admin-vacancies__title i { width: .65rem; height: .65rem; margin-top: var(--dv-space-1); border-radius: 50%; }
.jobs-admin-vacancies__title a { color: var(--ui-text); font-weight: var(--dv-weight-bold); text-decoration: none; }
.jobs-admin-vacancies small { display: block; margin-top: var(--dv-space-1); color: var(--ui-text-muted); }
.jobs-admin-vacancies__actions { display: grid; gap: var(--dv-space-1); white-space: nowrap; }
.jobs-admin-vacancies > footer { display: flex; gap: var(--dv-space-4); align-items: center; justify-content: center; }
@media (max-width: 1000px) { .jobs-admin-vacancies__filters { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 650px) { .jobs-admin-vacancies > header { align-items: start; flex-direction: column; } .jobs-admin-vacancies__filters { grid-template-columns: minmax(0, 1fr); } }
</style>
