<script setup lang="ts">
import { useAsyncData } from 'nuxt/app'

import { useLandingContributionClient } from '../../platform/use-landing-contribution-client'

defineProps<{ readonly sectionKey?: string }>()

const client = useLandingContributionClient()
const { data, error, pending } = await useAsyncData(
  'landing-survey-latest',
  () => client.surveyOverview({}),
)

const lifecycleLabels = {
  upcoming: 'Незабаром',
  active: 'Триває',
  finished: 'Завершено',
} as const
</script>

<template>
  <div class="dv-section">
    <header class="dv-section-header">
      <div>
        <p class="dv-eyebrow">Голос громади</p>
        <h2 class="dv-section-header__title">Актуальні опитування</h2>
      </div>
      <NuxtLink class="dv-section-header__action" to="/survey/all">
        Усі опитування
        <Icon name="lucide:arrow-right" aria-hidden="true" />
      </NuxtLink>
    </header>

    <p v-if="pending" class="dv-state" aria-live="polite">
      Завантажуємо опитування…
    </p>
    <p v-else-if="error" class="dv-state is-error" role="alert">
      Опитування тимчасово недоступні.
    </p>
    <p v-else-if="data?.latest.length === 0" class="dv-state">
      Актуальних опитувань поки немає.
    </p>
    <div v-else class="dv-grid">
      <NuxtLink
        v-for="survey in data?.latest.slice(0, 4) ?? []"
        :key="survey.id"
        class="dv-card dv-card-link"
        :to="survey.publicPath"
      >
        <div class="dv-card__body">
          <div class="dv-card__meta survey-landing__meta">
            <span
              class="dv-chip is-tinted"
              :style="
                survey.category.color
                  ? { '--dv-chip-color': survey.category.color }
                  : undefined
              "
            >
              {{ survey.category.name }}
            </span>
            <small>{{ lifecycleLabels[survey.lifecycle] }}</small>
          </div>
          <strong class="dv-card__title">{{ survey.title }}</strong>
        </div>
        <dl class="dv-card__footer survey-landing__counts">
          <div>
            <dt>учасників</dt>
            <dd>{{ survey.participantCount }}</dd>
          </div>
          <div>
            <dt>коментарів</dt>
            <dd>{{ survey.commentsCount }}</dd>
          </div>
        </dl>
      </NuxtLink>
    </div>
  </div>
</template>

<style scoped>
.survey-landing__meta {
  justify-content: space-between;
}

.survey-landing__meta small {
  font-weight: var(--dv-weight-semibold);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

/* Participation figures are the comparable part of a survey card, so they sit
   on the card foot where the eye can run down a row of them. */
.survey-landing__counts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
}

.survey-landing__counts dt {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

.survey-landing__counts dd {
  margin: var(--dv-space-1) 0 0;
  font-size: var(--dv-text-lg);
  font-weight: var(--dv-weight-bold);
}
</style>
