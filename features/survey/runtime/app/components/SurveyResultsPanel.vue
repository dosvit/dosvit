<script setup lang="ts">
import type { SurveyResults } from '@dosvit/contracts/survey'
import { ukrainianPlural } from '@dosvit/localization'

import { clampPercentage, formatSurveyDateTime } from '../../survey-view'

defineProps<{ readonly results: SurveyResults }>()

const participantForms = {
  one: 'учасник',
  few: 'учасники',
  many: 'учасників',
} as const
const responseForms = {
  one: 'відповідь',
  few: 'відповіді',
  many: 'відповідей',
} as const
const selectionForms = {
  one: 'вибір',
  few: 'вибори',
  many: 'виборів',
} as const
const publishedTextResponseForms = {
  one: 'текстова відповідь оприлюднена в агрегованому підсумку',
  few: 'текстові відповіді оприлюднені в агрегованому підсумку',
  many: 'текстових відповідей оприлюднено в агрегованому підсумку',
} as const

const ageLabels = {
  UP_TO_18: 'до 18',
  '19_TO_25': '19–25',
  '26_TO_40': '26–40',
  '41_TO_60': '41–60',
  OVER_60: 'понад 60',
  UNDISCLOSED: 'не вказано',
} as const

const genderLabels = {
  FEMALE: 'жінки',
  MALE: 'чоловіки',
  OTHER: 'інше',
  UNDISCLOSED: 'не вказано',
} as const
</script>

<template>
  <section class="survey-results" aria-labelledby="survey-results-title">
    <header>
      <div>
        <p>Підсумок голосів</p>
        <h2 id="survey-results-title">Результати</h2>
      </div>
      <div class="survey-results__participants">
        <strong>{{ results.participantCount }}</strong>
        <span>
          {{ ukrainianPlural(results.participantCount, participantForms) }}
        </span>
      </div>
    </header>

    <ol class="survey-results__questions">
      <li v-for="(question, index) in results.questions" :key="question.questionId">
        <div class="survey-results__question-title">
          <span>{{ String(index + 1).padStart(2, '0') }}</span>
          <div>
            <h3>{{ question.title }}</h3>
            <p>
              {{ question.responseCount }}
              {{ ukrainianPlural(question.responseCount, responseForms) }}
            </p>
          </div>
        </div>
        <div v-if="question.type !== 'text'" class="survey-results__bars">
          <div v-for="item in question.variants" :key="item.variant.id">
            <div>
              <span>{{ item.variant.title }}</span>
              <b>{{ item.participantPercentage.toFixed(1) }}%</b>
            </div>
            <div class="survey-results__track" aria-hidden="true">
              <i
                :style="{ width: `${clampPercentage(item.participantPercentage)}%` }"
              />
            </div>
            <small>
              {{ item.selections }}
              {{ ukrainianPlural(item.selections, selectionForms) }}
            </small>
          </div>
        </div>
        <div v-else class="survey-results__text-summary">
          <strong>{{ question.publishedResponseCount }}</strong>
          <span>
            {{
              ukrainianPlural(
                question.publishedResponseCount,
                publishedTextResponseForms,
              )
            }}
          </span>
        </div>
      </li>
    </ol>

    <section v-if="results.demographics" class="survey-results__demographics">
      <div>
        <p>Анонімний зріз</p>
        <h3>Хто долучився</h3>
      </div>
      <p v-if="results.demographics.suppressed" class="dv-notice">
        Даних поки недостатньо для безпечного показу демографічного зрізу.
      </p>
      <template v-else>
        <dl>
          <div v-for="item in results.demographics.ageBands" :key="item.value">
            <dt>{{ ageLabels[item.value] }}</dt>
            <dd>{{ item.participants }}</dd>
          </div>
        </dl>
        <dl>
          <div v-for="item in results.demographics.genders" :key="item.value">
            <dt>{{ genderLabels[item.value] }}</dt>
            <dd>{{ item.participants }}</dd>
          </div>
        </dl>
      </template>
    </section>

    <footer>Актуально на {{ formatSurveyDateTime(results.generatedAt) }}</footer>
  </section>
</template>

<style scoped>
.survey-results {
  display: grid;
  gap: var(--dv-space-8);
}

.survey-results > header {
  display: flex;
  gap: var(--dv-space-8);
  align-items: end;
  justify-content: space-between;
  padding-bottom: var(--dv-space-6);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.survey-results > header p,
.survey-results > header h2,
.survey-results__demographics p,
.survey-results__demographics h3 {
  margin: 0;
}

.survey-results > header p,
.survey-results__demographics > div > p {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-results > header h2 {
  margin-top: var(--dv-space-1);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-results__participants {
  display: grid;
  min-width: 9rem;
  padding: var(--dv-space-4);
  color: var(--dv-text-inverse);
  background: var(--dv-text);
  border-bottom: 0.4rem solid var(--dv-accent);
}

.survey-results__participants strong {
  font-size: var(--dv-text-3xl);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-results__participants span {
  color: var(--dv-text-inverse-muted);
  font-size: var(--dv-text-xs);
}

.survey-results__questions {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.survey-results__questions > li {
  display: grid;
  grid-template-columns: minmax(220px, 0.8fr) minmax(300px, 1.2fr);
  gap: clamp(1.5rem, 5vw, 5rem);
  padding: var(--dv-space-8) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.survey-results__question-title {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--dv-space-4);
}

.survey-results__question-title > span {
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.survey-results__question-title h3,
.survey-results__question-title p {
  margin: 0;
}

.survey-results__question-title h3 {
  font-size: 1.35rem;
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-results__question-title p {
  margin-top: var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.survey-results__bars {
  display: grid;
  gap: var(--dv-space-4);
}

.survey-results__bars > div > div:first-child {
  display: flex;
  gap: var(--dv-space-4);
  justify-content: space-between;
  font-size: var(--dv-text-sm);
}

.survey-results__bars b {
  font-variant-numeric: tabular-nums;
}

.survey-results__track {
  height: 0.55rem;
  margin: var(--dv-space-2) 0;
  overflow: hidden;
  background: var(--dv-surface-sunken);
  border-radius: 999px;
}

.survey-results__track i {
  display: block;
  height: 100%;
  background: var(--dv-accent);
  border-radius: inherit;
}

.survey-results__bars small {
  color: var(--dv-text-muted);
}

.survey-results__text-summary {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  padding: var(--dv-space-4);
  background: var(--dv-surface-sunken);
  border-left: 0.3rem solid var(--dv-accent);
  border-radius: var(--dv-radius-md);
}

.survey-results__text-summary strong {
  font-size: 2rem;
}

.survey-results__demographics {
  display: grid;
  grid-template-columns: 0.7fr 1fr 1fr;
  gap: var(--dv-space-6);
  padding: var(--dv-space-6);
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}

.survey-results__demographics h3 {
  margin-top: var(--dv-space-1);
  font-size: var(--dv-text-2xl);
}

.survey-results__demographics dl {
  display: grid;
  gap: var(--dv-space-2);
  margin: 0;
}

.survey-results__demographics dl div {
  display: flex;
  justify-content: space-between;
  padding-bottom: var(--dv-space-1);
  border-bottom: 1px dotted var(--dv-border-strong);
}

.survey-results__demographics dd {
  margin: 0;
  font-weight: var(--dv-weight-bold);
}



.survey-results > footer {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  text-align: right;
}

@media (max-width: 720px) {
  .survey-results__questions > li,
  .survey-results__demographics {
    grid-template-columns: 1fr;
  }


}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
