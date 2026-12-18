<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useRoute } from 'nuxt/app'
import { formatSurveyDateTime } from '../../survey-view'
import { useSurveyClient } from '../../use-survey-client'
import SurveyAdminNav from '../components/SurveyAdminNav.vue'
import SurveyResultsPanel from '../components/SurveyResultsPanel.vue'

const route = useRoute()
const participantForms = {
  one: 'учасник',
  few: 'учасники',
  many: 'учасників',
} as const
const client = useSurveyClient()
const surveyId =
  typeof route.params.surveyId === 'string' ? route.params.surveyId : ''

const { data, error, pending, refresh } = await useAsyncData(
  `survey-admin-results:${surveyId}`,
  async () => {
    const [survey, results] = await Promise.all([
      client.admin.surveys.get({ id: surveyId }),
      client.admin.results.get({ surveyId }),
    ])
    return { survey, results }
  },
)
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy survey-admin-results">
    <SurveyAdminNav :survey-id="surveyId" />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Агрегований підсумок</p>
        <h1 class="dv-page-header__title">{{ data?.survey.title ?? 'Результати' }}</h1>
        <span class="dv-page-header__lead" v-if="data">
          Згенеровано {{ formatSurveyDateTime(data.results.generatedAt) }} ·
          {{ data.results.participantCount }}
          {{
            ukrainianPlural(
              data.results.participantCount,
              participantForms,
            )
          }}
        </span>
      </div>
      <div class="dv-page-header__aside">
        <UButton :to="`/survey/${surveyId}/submissions`" color="neutral" variant="soft">
          Учасники й тексти
        </UButton>
        <UButton :to="`/survey/${surveyId}/comments`" color="neutral" variant="ghost">
          Коментарі
        </UButton>
      </div>
    </header>

    <p v-if="pending && !data" aria-live="polite">Рахуємо результати…</p>
    <UAlert
      v-else-if="error || !data"
      color="error"
      title="Результати не завантажено"
      description="Перевірте стан опитування та право survey:read."
    >
      <template #actions><UButton size="sm" @click="refresh()">Повторити</UButton></template>
    </UAlert>
    <UCard v-else>
      <SurveyResultsPanel :results="data.results" />
    </UCard>
  </main>
</template>

<style scoped>

.survey-admin-results > header {
  display: flex;
  gap: var(--dv-space-5);
  align-items: end;
  justify-content: space-between;
}

.survey-admin-results > header p,
.survey-admin-results > header h1,
.survey-admin-results > header span {
  margin: 0;
}

.survey-admin-results > header p {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-admin-results > header h1 {
  max-width: 760px;
  margin: var(--dv-space-1) 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-admin-results > header span {
  color: var(--ui-text-muted);
}

.survey-admin-results > header > div:last-child {
  display: flex;
  gap: var(--dv-space-2);
}

@media (max-width: 700px) {
  .survey-admin-results > header {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
