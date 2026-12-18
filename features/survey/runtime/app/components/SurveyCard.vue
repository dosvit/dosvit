<script setup lang="ts">
import type { SurveyPublicCard } from '@dosvit/contracts/survey'

import {
  surveyDurationLabel,
  surveyPublicLifecycleLabels,
} from '../../survey-view'

defineProps<{ readonly survey: SurveyPublicCard }>()
</script>

<template>
  <article
    class="dv-card has-rail survey-card"
    :class="`survey-card--${survey.lifecycle}`"
    :style="{ '--survey-category': survey.category.color ?? 'var(--dv-accent)' }"
  >
    <div class="dv-card__body survey-card__body">
      <div class="survey-card__topline">
        <span>{{ survey.category.name }}</span>
        <b>{{ surveyPublicLifecycleLabels[survey.lifecycle] }}</b>
      </div>
      <h2>
        <NuxtLink class="dv-card__cover" :to="survey.publicPath">{{ survey.title }}</NuxtLink>
      </h2>
      <p class="survey-card__dates">
        {{ surveyDurationLabel(survey.startsAt, survey.endsAt) }}
      </p>
      <dl>
        <div>
          <dt>учасників</dt>
          <dd>{{ survey.participantCount }}</dd>
        </div>
        <div>
          <dt>коментарів</dt>
          <dd>{{ survey.commentsCount }}</dd>
        </div>
        <div>
          <dt>матеріалів</dt>
          <dd>{{ survey.attachmentsCount }}</dd>
        </div>
      </dl>
    </div>
    <div class="dv-card__footer survey-card__action">
      <span>{{ survey.lifecycle === 'active' ? 'Взяти участь' : 'Переглянути' }}</span>
      <Icon name="lucide:arrow-up-right" aria-hidden="true" />
    </div>
  </article>
</template>

<style scoped>
.survey-card {
  --survey-category: var(--dv-accent);
  --dv-card-rail: var(--survey-category);
  transition:
    transform var(--dv-duration-base) var(--dv-ease),
    box-shadow var(--dv-duration-base) var(--dv-ease);
}

.survey-card:hover {
  transform: translateY(-3px);
  box-shadow: var(--dv-shadow-md);
}

.survey-card__body {
  grid-template-rows: auto 1fr auto auto;
  gap: 0;
}

.survey-card__topline {
  display: flex;
  gap: var(--dv-space-4);
  justify-content: space-between;
  /* The category colour comes from the municipality's own data, so it cannot
     be calibrated for both schemes; on a dark card it is lifted toward the
     ink instead of being dropped. */
  color: light-dark(
    var(--survey-category),
    color-mix(in oklab, var(--survey-category) 55%, var(--dv-text-inverse))
  );
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-card__topline b {
  color: var(--dv-text);
}

.survey-card h2 {
  margin: var(--dv-space-8) 0 var(--dv-space-4);
  font-size: var(--dv-title-section);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-card__dates {
  margin: 0 0 var(--dv-space-4);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.survey-card dl {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  margin: 0;
  padding: var(--dv-space-3) 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.survey-card dl div + div {
  padding-left: var(--dv-space-3);
  border-left: var(--dv-border-width) solid var(--dv-border);
}

.survey-card dt {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  text-transform: uppercase;
}

.survey-card dd {
  margin: var(--dv-space-1) 0 0;
  font-size: var(--dv-text-lg);
  font-weight: var(--dv-weight-bold);
}

.survey-card__action {
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}



/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
