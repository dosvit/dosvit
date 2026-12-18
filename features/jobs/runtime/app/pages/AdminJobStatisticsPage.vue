<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { useJobsClient } from '../../use-jobs-client'
import JobsAdminNav from '../components/JobsAdminNav.vue'

const client = useJobsClient()
const vacancyForms = {
  one: 'вакансія',
  few: 'вакансії',
  many: 'вакансій',
} as const
const applicationForms = {
  one: 'заявка',
  few: 'заявки',
  many: 'заявок',
} as const
const { data, error, pending, refresh } = await useAsyncData(
  'jobs-admin-statistics',
  () => client.admin.statistics({}),
)
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy job-statistics">
    <JobsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Аналітика</p><h1 class="dv-page-header__title">Статистика вакансій</h1><span class="dv-page-header__lead">Показники обчислено з авторитетних вакансій і заявок громади.</span></div></header>
    <UAlert v-if="error" color="error" title="Статистику не завантажено"><template #actions><UButton size="sm" @click="refresh()">Повторити</UButton></template></UAlert>
    <p v-if="pending" aria-live="polite">Обчислюємо показники…</p>
    <template v-if="data">
      <section class="job-statistics__totals"><UCard><b>{{ data.vacancies }}</b><span>{{ ukrainianPlural(data.vacancies, vacancyForms) }}</span></UCard><UCard><b>{{ data.publishedVacancies }}</b><span>опубліковано</span></UCard><UCard><b>{{ data.acceptingApplications }}</b><span>приймають заявки</span></UCard><UCard><b>{{ data.applications }}</b><span>{{ ukrainianPlural(data.applications, applicationForms) }}</span></UCard></section>
      <section class="job-statistics__reports"><UCard><template #header><h2>За категоріями</h2></template><ol><li v-for="row in data.byCategory" :key="row.key"><span>{{ row.label }}</span><b>{{ row.count }}</b></li></ol></UCard><UCard><template #header><h2>За станом заявки</h2></template><ol><li v-for="row in data.byApplicationStatus" :key="row.key"><span>{{ row.label }}</span><b>{{ row.count }}</b></li></ol></UCard><UCard><template #header><h2>За роботодавцем</h2></template><ol><li v-for="row in data.byOwner" :key="row.key"><span>{{ row.label }}</span><b>{{ row.count }}</b></li></ol></UCard><UCard><template #header><h2>За населеним пунктом</h2></template><ol><li v-for="row in data.byLocality" :key="row.key"><span>{{ row.label }}</span><b>{{ row.count }}</b></li></ol></UCard></section>
    </template>
  </main>
</template>

<style scoped>
.job-statistics > header p,.job-statistics > header h1,.job-statistics > header span,.job-statistics h2 { margin: 0; }
.job-statistics > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.job-statistics > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.job-statistics > header span { color: var(--ui-text-muted); }
.job-statistics__totals { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--dv-space-3); }
.job-statistics__totals :deep(.rounded-lg) { border-top: .3rem solid var(--ui-primary); }
.job-statistics__totals b { display: block; font-size: 2.7rem; letter-spacing: var(--dv-tracking-tight); }
.job-statistics__totals span { color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
.job-statistics__reports { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--dv-space-3); }
.job-statistics__reports ol { display: grid; gap: var(--dv-space-2); margin: 0; padding: 0; list-style: none; }
.job-statistics__reports li { display: flex; gap: var(--dv-space-4); justify-content: space-between; padding-bottom: var(--dv-space-2); border-bottom: var(--dv-border-width) solid var(--ui-border); font-size: var(--dv-text-xs); }
@media (max-width: 850px) { .job-statistics__totals { grid-template-columns: repeat(2, 1fr); } .job-statistics__reports { grid-template-columns: 1fr; } }
</style>
