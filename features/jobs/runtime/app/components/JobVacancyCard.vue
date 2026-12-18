<script setup lang="ts">
import type { JobVacancyCard } from '@dosvit/contracts/jobs'
import {
  formatJobDate,
  formatJobSalary,
  jobEmploymentTypeLabels,
  jobOrganizationLabel,
} from '../../jobs-view'

defineProps<{ readonly vacancy: JobVacancyCard }>()
</script>

<template>
  <article class="dv-card has-rail job-card" :data-state="vacancy.state">
    <div class="dv-card__body job-card__main">
      <header>
        <span :style="{ background: vacancy.category.color }" />
        <p>{{ vacancy.category.name }}</p>
        <b v-if="vacancy.acceptingApplications">Прийом заявок</b>
        <b v-else class="job-card__closed">Прийом завершено</b>
      </header>
      <div>
        <p>{{ jobOrganizationLabel(vacancy.owner) }}</p>
        <h2><NuxtLink :to="vacancy.publicPath">{{ vacancy.title }}</NuxtLink></h2>
      </div>
      <dl>
        <div><dt>Зайнятість</dt><dd>{{ jobEmploymentTypeLabels[vacancy.employmentType] }}</dd></div>
        <div><dt>Оплата</dt><dd>{{ formatJobSalary(vacancy.salaryAmount) }}</dd></div>
        <div><dt>Подати до</dt><dd>{{ formatJobDate(vacancy.applicationsCloseAt) }}</dd></div>
        <div v-if="vacancy.territorialUnit"><dt>Територія</dt><dd>{{ vacancy.territorialUnit.label }}</dd></div>
      </dl>
    </div>
    <NuxtLink class="dv-card__footer job-card__action" :to="vacancy.publicPath">Детальніше <span aria-hidden="true"><Icon name="lucide:arrow-right" /></span></NuxtLink>
  </article>
</template>

<style scoped>
.job-card__main {
  grid-template-rows: auto 1fr auto;
  gap: var(--dv-space-5);
}

.job-card[data-state='archived'] {
  --dv-card-rail: var(--dv-text-muted);
}

.job-card header {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: var(--dv-space-2);
  align-items: center;
}

.job-card header > span {
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 50%;
}

.job-card header p,
.job-card header b,
.job-card > div p,
.job-card h2 {
  margin: 0;
}

.job-card header p,
.job-card header b {
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  text-transform: uppercase;
}

.job-card header b {
  color: var(--dv-text);
}

.job-card header .job-card__closed {
  color: var(--dv-text-muted);
}

.job-card > div p {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.job-card h2 {
  margin-top: var(--dv-space-2);
  font-size: var(--dv-title-section);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.job-card h2 a,
.job-card__action {
  color: inherit;
  text-decoration: none;
}

.job-card dl {
  display: grid;
  gap: var(--dv-space-2);
  margin: 0;
  padding-top: var(--dv-space-4);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.job-card dl > div {
  display: flex;
  gap: var(--dv-space-4);
  justify-content: space-between;
}

.job-card dt,
.job-card dd {
  margin: 0;
  font-size: var(--dv-text-xs);
}

.job-card dt {
  color: var(--dv-text-muted);
}

.job-card dd {
  text-align: right;
  font-weight: var(--dv-weight-bold);
}

.job-card__action {
  flex-wrap: nowrap;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.job-card__action:hover {
  color: var(--dv-accent);
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
