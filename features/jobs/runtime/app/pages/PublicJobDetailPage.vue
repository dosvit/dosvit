<script setup lang="ts">
import { useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  formatJobDate,
  formatJobDateTime,
  formatJobFileSize,
  formatJobSalary,
  jobAppointmentTypeLabels,
  jobCivilServiceCategoryLabels,
  jobEmploymentTypeLabels,
  jobOrganizationLabel,
} from '../../jobs-view'
import { useJobsClient } from '../../use-jobs-client'
import JobRichText from '../components/JobRichText.vue'
import JobsPublicNav from '../components/JobsPublicNav.vue'

const client = useJobsClient()
const route = useRoute()
const id = typeof route.params.id === 'string' ? route.params.id : ''
const downloadError = ref('')
const {
  data: vacancy,
  error,
  pending,
  refresh,
} = await useAsyncData(`jobs-public-detail:${id}`, () =>
  client.vacancies.get({ id }),
)

const downloadResult = async (): Promise<void> => {
  if (!vacancy.value?.competitionResult) return
  downloadError.value = ''
  try {
    const result = await client.media.downloadCompetitionResult({
      relationId: vacancy.value.competitionResult.relationId,
    })
    globalThis.open?.(result.url, '_blank', 'noopener,noreferrer')
  } catch {
    downloadError.value = 'Документ тимчасово недоступний. Спробуйте пізніше.'
  }
}

useHead({
  title: computed(() =>
    vacancy.value ? `${vacancy.value.title} · DOSVIT` : 'Вакансія · DOSVIT',
  ),
})
</script>

<template>
  <main class="job-detail">
    <JobsPublicNav />
    <p v-if="pending && !vacancy" class="dv-state" aria-live="polite">Завантажуємо вакансію…</p>
    <section v-else-if="error || !vacancy" class="dv-state" role="alert"><b aria-hidden="true"><Icon name="lucide:circle-alert" /></b><div><h1>Вакансію не знайдено</h1><p>Запис міг бути знятий з публікації або розділ вимкнено.</p><button class="dv-btn" type="button" @click="refresh()">Повторити</button><NuxtLink to="/jobs">До каталогу</NuxtLink></div></section>

    <template v-else>
      <header class="dv-masthead job-detail__hero">
        <div class="dv-masthead__copy job-detail__kicker"><span :style="{ background: vacancy.category.color }" />{{ vacancy.category.name }}</div>
        <h1 class="dv-masthead__title">{{ vacancy.title }}</h1>
        <div class="dv-meta job-detail__meta"><b>{{ vacancy.acceptingApplications ? 'Прийом заявок відкрито' : 'Прийом заявок завершено' }}</b><span class="dv-masthead__lead">{{ jobEmploymentTypeLabels[vacancy.employmentType] }}</span><span>{{ jobCivilServiceCategoryLabels[vacancy.civilServiceCategory] }}</span></div>
      </header>

      <div class="dv-layout job-detail__layout">
        <aside>
          <section class="job-detail__action" :data-open="vacancy.acceptingApplications"><p>Документи приймають до</p><h2>{{ formatJobDate(vacancy.applicationsCloseAt) }}</h2><NuxtLink v-if="vacancy.acceptingApplications && !vacancy.hasApplied" :to="`/jobs/submit/${vacancy.id}`">Подати заявку</NuxtLink><NuxtLink v-else-if="vacancy.hasApplied" to="/user/jobs">Заявку вже подано <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink><span v-else>Подання завершено</span></section>
          <dl>
            <div><dt>Оплата</dt><dd>{{ formatJobSalary(vacancy.salaryAmount) }}</dd></div>
            <div v-if="vacancy.salaryNote"><dt>Умови</dt><dd>{{ vacancy.salaryNote }}</dd></div>
            <div><dt>Призначення</dt><dd>{{ jobAppointmentTypeLabels[vacancy.appointmentType] }}</dd></div>
            <div v-if="vacancy.territorialUnit"><dt>Територія</dt><dd>{{ vacancy.territorialUnit.label }}</dd></div>
          </dl>
        </aside>

        <div class="job-detail__main">
          <section><p>Роботодавець</p><h2>Відповідальна організація</h2><NuxtLink class="job-detail__organization" :to="vacancy.owner.publicPath"><b>{{ jobOrganizationLabel(vacancy.owner) }}</b><span>Перейти до сторінки організації <Icon name="lucide:arrow-right" aria-hidden="true" /></span></NuxtLink><div v-if="vacancy.contact" class="job-detail__contact"><span>Контактна організація</span><NuxtLink :to="vacancy.contact.publicPath">{{ jobOrganizationLabel(vacancy.contact) }}</NuxtLink></div></section>

          <section><p>Кваліфікація</p><h2>Кого шукаємо</h2><dl class="job-detail__facts"><div v-if="vacancy.education"><dt>Освіта</dt><dd>{{ vacancy.education }}</dd></div><div v-if="vacancy.languageProficiency"><dt>Знання мов</dt><dd>{{ vacancy.languageProficiency }}</dd></div><div v-if="vacancy.appointmentNote"><dt>Умови призначення</dt><dd>{{ vacancy.appointmentNote }}</dd></div></dl><JobRichText :html="vacancy.experienceHtml" /><h3 v-if="vacancy.additionalRequirements.length">Додаткові вимоги</h3><ul v-if="vacancy.additionalRequirements.length"><li v-for="row in vacancy.additionalRequirements" :key="row.id">{{ row.text }}</li></ul></section>

          <section><p>Посадові завдання</p><h2>Обов’язки</h2><ol><li v-for="row in vacancy.responsibilities" :key="row.id">{{ row.text }}</li></ol></section>

          <section v-if="vacancy.legislationKnowledgeHtml"><p>Підготовка</p><h2>Знання законодавства</h2><JobRichText :html="vacancy.legislationKnowledgeHtml" /></section>

          <section v-if="vacancy.requiredDocuments.length"><p>Участь</p><h2>Необхідні документи</h2><ol><li v-for="row in vacancy.requiredDocuments" :key="row.id">{{ row.text }}</li></ol></section>

          <section v-if="vacancy.competitionAt || vacancy.competitionAddress" class="job-detail__competition"><p>Наступний етап</p><h2>Конкурс</h2><dl><div v-if="vacancy.competitionAt"><dt>Дата і час</dt><dd>{{ formatJobDateTime(vacancy.competitionAt) }}</dd></div><div v-if="vacancy.competitionAddress"><dt>Місце</dt><dd>{{ vacancy.competitionAddress.displayLabel }}</dd></div></dl></section>

          <section v-if="vacancy.competitionResult" class="job-detail__file"><p>Результати</p><h2>Документ конкурсу</h2><button type="button" @click="downloadResult"><span aria-hidden="true"><Icon name="lucide:download" /></span><div><b>{{ vacancy.competitionResult.originalName }}</b><small>PDF · {{ formatJobFileSize(vacancy.competitionResult.byteSize) }}</small></div></button><span v-if="downloadError" role="alert">{{ downloadError }}</span></section>
        </div>
      </div>
    </template>
  </main>
</template>

<style scoped>
.job-detail { width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width)); margin: 0 auto; padding: var(--dv-section-gap) 0 6rem; color: var(--dv-text); }

.job-detail__hero { padding: var(--dv-section-gap) 0 var(--dv-section-gap); border-bottom: var(--dv-border-width) solid var(--dv-border); }
.job-detail__kicker { display: flex; gap: var(--dv-space-2); align-items: center; color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.job-detail__kicker span { width: .75rem; height: .75rem; border-radius: 50%; }
.job-detail__hero h1 { max-width: 1000px; margin: var(--dv-space-4) 0 var(--dv-space-8); font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.job-detail__meta { display: flex; flex-wrap: wrap; gap: var(--dv-space-2); }
.job-detail__meta > * { padding: var(--dv-space-2) var(--dv-space-3); color: var(--dv-text-muted); background: var(--dv-surface-sunken); font-size: var(--dv-text-xs); border-radius: var(--dv-radius-sm); }
.job-detail__meta b { color: var(--dv-text-inverse); background: var(--dv-accent); }
.job-detail__layout {
  padding-top: var(--dv-section-gap);
}
.job-detail__layout > aside { position: sticky; top: 1rem; display: grid; gap: var(--dv-space-4); align-self: start; }
.job-detail__action { display: grid; gap: var(--dv-space-3); padding: var(--dv-space-6); color: var(--dv-text-inverse); background: var(--dv-text); border-bottom: .4rem solid var(--dv-text-muted);
  border-radius: var(--dv-radius-md);
}
.job-detail__action[data-open='true'] { border-bottom-color: var(--dv-warning); }
.job-detail__action p,.job-detail__action h2 { margin: 0; }
.job-detail__action p { color: var(--dv-text-inverse-muted); font-size: var(--dv-text-2xs); text-transform: uppercase; }
.job-detail__action a { padding: var(--dv-space-3); color: var(--dv-text-inverse); text-align: center; background: var(--dv-accent); font-weight: var(--dv-weight-bold); text-decoration: none; }
.job-detail__layout > aside > dl { margin: 0; padding: var(--dv-space-4); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.job-detail__layout > aside > dl div { display: grid; gap: var(--dv-space-1); padding: var(--dv-space-2) 0; border-bottom: var(--dv-border-width) solid var(--dv-border); }
.job-detail__layout dt,.job-detail__layout dd { margin: 0; font-size: var(--dv-text-xs); }
.job-detail__layout dt { color: var(--dv-text-muted); }
.job-detail__layout dd { font-weight: var(--dv-weight-bold); }
.job-detail__main { display: grid; gap: clamp(3rem, 8vw, 6rem); }
.job-detail__main section > p { margin: 0; color: var(--dv-accent); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.job-detail__main section > h2 { margin: var(--dv-space-2) 0 var(--dv-space-6); font-size: var(--dv-title-section); letter-spacing: var(--dv-tracking-tight); line-height: var(--dv-leading-tight); }
.job-detail__main h3 { margin: var(--dv-space-6) 0 var(--dv-space-2); }
.job-detail__main ul,.job-detail__main ol { display: grid; gap: var(--dv-space-2); padding-left: var(--dv-space-6); line-height: var(--dv-leading-normal); }
.job-detail__organization { display: grid; gap: var(--dv-space-1); padding: var(--dv-space-4); color: inherit; background: var(--dv-surface-sunken); border-left: .35rem solid var(--dv-accent); text-decoration: none;
  border-radius: var(--dv-radius-md);
}
.job-detail__organization span,.job-detail__contact span { color: var(--dv-text-muted); font-size: var(--dv-text-xs); }
.job-detail__contact { display: grid; gap: var(--dv-space-1); margin-top: var(--dv-space-3); padding: var(--dv-space-3); border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}
.job-detail__contact a { color: var(--dv-accent); font-weight: var(--dv-weight-bold); }
.job-detail__facts,.job-detail__competition dl { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--dv-space-2); margin: 0 0 var(--dv-space-6); }
.job-detail__facts div,.job-detail__competition dl div { padding: var(--dv-space-3); background: var(--dv-surface-sunken); border-radius: var(--dv-radius-md); }
.job-detail__facts dt,.job-detail__facts dd,.job-detail__competition dt,.job-detail__competition dd { margin: 0; }
.job-detail__facts dt,.job-detail__competition dt { color: var(--dv-text-muted); font-size: var(--dv-text-2xs); }
.job-detail__facts dd,.job-detail__competition dd { margin-top: var(--dv-space-1); font-weight: var(--dv-weight-bold); }
.job-detail__file button { display: grid; grid-template-columns: auto 1fr; gap: var(--dv-space-3); width: 100%; padding: var(--dv-space-4); text-align: left; background: var(--dv-surface-sunken); border: 0; cursor: pointer; border-radius: var(--dv-radius-md); }
.job-detail__file button > span { display: grid; place-items: center; width: 2.5rem; height: 2.5rem; color: var(--dv-text-inverse); background: var(--dv-text); }
.job-detail__file button div { display: grid; gap: var(--dv-space-1); }
.job-detail__file small { color: var(--dv-text-muted); }
@media (max-width: 800px) { .job-detail__layout { grid-template-columns: 1fr; } .job-detail__layout > aside { position: static; } }
@media (max-width: 560px) { .job-detail__facts,.job-detail__competition dl { grid-template-columns: 1fr; } }

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
