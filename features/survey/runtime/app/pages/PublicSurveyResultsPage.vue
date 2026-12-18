<script setup lang="ts">
import type { SurveyResults } from '@dosvit/contracts/survey'
import { navigateTo, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed } from 'vue'

import { useSurveyClient } from '../../use-survey-client'
import SurveyPublicNav from '../components/SurveyPublicNav.vue'
import SurveyResultsPanel from '../components/SurveyResultsPanel.vue'

const route = useRoute()
const client = useSurveyClient()
const id = typeof route.params.id === 'string' ? route.params.id : ''

const { data, error, pending, refresh } = await useAsyncData(
  `survey-public-results:${id}`,
  async () => {
    const survey = await client.public.surveys.get({ id })
    let results: SurveyResults
    try {
      results = await client.public.results.get({ surveyId: survey.id })
    } catch {
      results = await client.member.results.get({ surveyId: survey.id })
    }
    return { survey, results }
  },
)

if (data.value && data.value.survey.id !== id) {
  await navigateTo(`${data.value.survey.publicPath}/results`, {
    replace: true,
    redirectCode: 301,
  })
}

useHead({
  title: computed(() =>
    data.value
      ? `Результати: ${data.value.survey.title} · DOSVIT`
      : 'Результати опитування · DOSVIT',
  ),
})
</script>

<template>
  <main class="survey-results-page">
    <SurveyPublicNav />
    <p v-if="pending && !data" class="dv-state" aria-live="polite">
      Рахуємо підсумки…
    </p>
    <section v-else-if="error || !data" class="dv-state" role="alert">
      <h1>Результати ще недоступні</h1>
      <p>
        Публічні підсумки відкриваються після завершення. Учасник може побачити
        їх раніше, якщо це дозволено опитуванням.
      </p>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
      <NuxtLink :to="`/survey/show/${id}`">До опитування</NuxtLink>
    </section>
    <template v-else>
      <header>
        <div>
          <p>Підсумки участі</p>
          <h1>{{ data.survey.title }}</h1>
        </div>
        <NuxtLink :to="data.survey.publicPath">
          <Icon name="lucide:arrow-left" aria-hidden="true" />
          До опитування
        </NuxtLink>
      </header>
      <SurveyResultsPanel :results="data.results" />
    </template>
  </main>
</template>

<style scoped>
.survey-results-page {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-section-gap) 0 6rem;
  color: var(--dv-text);
}

.survey-results-page > header {
  display: flex;
  gap: var(--dv-space-8);
  align-items: end;
  justify-content: space-between;
  padding: var(--dv-section-gap) 0;
}

.survey-results-page > header p,
.survey-results-page > header h1 {
  margin: 0;
}

.survey-results-page > header p {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-results-page > header h1 {
  max-width: 900px;
  margin-top: var(--dv-space-3);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}
.survey-results-page > header a {
  flex: none;
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}


@media (max-width: 620px) {
  .survey-results-page {
    width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  }

  .survey-results-page > header {
    align-items: flex-start;
    flex-direction: column;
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
