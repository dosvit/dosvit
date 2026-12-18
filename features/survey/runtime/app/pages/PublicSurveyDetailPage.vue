<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { navigateTo, useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed } from 'vue'

import {
  surveyDurationLabel,
  surveyPublicLifecycleLabels,
} from '../../survey-view'
import { useSurveyClient } from '../../use-survey-client'
import SurveyComments from '../components/SurveyComments.vue'
import SurveyPublicNav from '../components/SurveyPublicNav.vue'
import SurveyQuestionnaire from '../components/SurveyQuestionnaire.vue'
import SurveyRichText from '../components/SurveyRichText.vue'

const route = useRoute()
const participantForms = {
  one: 'учасник',
  few: 'учасники',
  many: 'учасників',
} as const
const commentForms = {
  one: 'коментар',
  few: 'коментарі',
  many: 'коментарів',
} as const
const client = useSurveyClient()
const id = typeof route.params.id === 'string' ? route.params.id : ''
const {
  data: survey,
  error,
  pending,
  refresh,
} = await useAsyncData(`survey-public-detail:${id}`, () =>
  client.public.surveys.get({ id }),
)

if (survey.value && survey.value.id !== id) {
  await navigateTo(survey.value.publicPath, {
    replace: true,
    redirectCode: 301,
  })
}

useHead({
  title: computed(() =>
    survey.value ? `${survey.value.title} · Опитування` : 'Опитування · DOSVIT',
  ),
  meta: [
    {
      name: 'description',
      content: computed(() =>
        survey.value
          ? `Взяти участь або переглянути результати опитування «${survey.value.title}».`
          : 'Опитування громади.',
      ),
    },
  ],
})
</script>

<template>
  <main class="survey-detail">
    <SurveyPublicNav />
    <p v-if="pending && !survey" class="dv-state" aria-live="polite">
      Завантажуємо опитування…
    </p>
    <section v-else-if="error || !survey" class="dv-state" role="alert">
      <b aria-hidden="true"><Icon name="lucide:triangle-alert" /></b>
      <div>
        <h1>Опитування не знайдено</h1>
        <p>Воно могло бути приховане або ще не оприлюднене.</p>
        <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
        <NuxtLink to="/survey/all">До каталогу</NuxtLink>
      </div>
    </section>

    <template v-else>
      <header class="dv-masthead survey-detail__hero">
        <div class="dv-masthead__copy survey-detail__kicker">
          <span :style="{ background: survey.category.color ?? 'var(--dv-accent)' }" />
          {{ survey.category.name }}
        </div>
        <h1 class="dv-masthead__title">{{ survey.title }}</h1>
        <div class="dv-meta survey-detail__meta">
          <b>{{ surveyPublicLifecycleLabels[survey.lifecycle] }}</b>
          <span class="dv-masthead__lead">{{ surveyDurationLabel(survey.startsAt, survey.endsAt) }}</span>
          <span>
            {{ survey.participantCount }}
            {{ ukrainianPlural(survey.participantCount, participantForms) }}
          </span>
          <span v-if="survey.commentsEnabled">
            {{ survey.commentsCount }}
            {{ ukrainianPlural(survey.commentsCount, commentForms) }}
          </span>
        </div>
      </header>

      <div class="survey-detail__body">
        <aside aria-label="Навігація сторінкою">
          <a href="#survey-description">Про опитування</a>
          <a href="#survey-questionnaire">
            {{ survey.lifecycle === 'active' ? 'Взяти участь' : 'Питання' }}
          </a>
          <a v-if="survey.resultsAvailable" :href="`/survey/show/${survey.id}/results`">
            Результати
          </a>
          <a v-if="survey.commentsEnabled" href="#survey-comments">Коментарі</a>
        </aside>

        <div class="survey-detail__main">
          <section id="survey-description" class="survey-detail__description">
            <p>Контекст і мета</p>
            <h2>Про що запитує громада</h2>
            <SurveyRichText :html="survey.descriptionHtml" />
          </section>

          <section v-if="survey.attachments.length" class="survey-detail__materials">
            <header>
              <p>Файли</p>
              <h2>Матеріали до опитування</h2>
            </header>
            <ul>
              <li v-for="attachment in survey.attachments" :key="attachment.id">
                <a :href="attachment.object.downloadUrl" target="_blank" rel="noopener">
                  <span aria-hidden="true"><Icon name="lucide:download" /></span>
                  <div>
                    <b>{{ attachment.title ?? attachment.object.originalName }}</b>
                    <small>
                      {{ attachment.object.mediaType }} ·
                      {{ Math.max(1, Math.ceil(attachment.object.sizeBytes / 1024)) }} КБ
                    </small>
                  </div>
                </a>
              </li>
            </ul>
          </section>

          <section v-if="survey.relatedDocuments.length" class="dv-file-list survey-detail__documents">
            <header>
              <p>Нормативна основа</p>
              <h2>Пов’язані документи</h2>
            </header>
            <ul>
              <li v-for="document in survey.relatedDocuments" :key="document.id">
                <NuxtLink :to="document.publicPath">
                  <span>{{ document.type.title }}</span>
                  <b>{{ document.title }}</b>
                  <small>
                    {{ document.number ? `№ ${document.number}` : 'Без номера' }} ·
                    {{ document.publicationDate }}
                  </small>
                </NuxtLink>
              </li>
            </ul>
          </section>

          <section id="survey-questionnaire">
            <SurveyQuestionnaire v-if="survey.lifecycle === 'active'" :survey="survey" />
            <div v-else class="survey-detail__finished">
              <p>Опитування завершено</p>
              <h2>Дякуємо всім, хто долучився</h2>
              <NuxtLink v-if="survey.resultsAvailable" :to="`/survey/show/${survey.id}/results`">
                Переглянути результати
                <Icon name="lucide:arrow-right" aria-hidden="true" />
              </NuxtLink>
              <p v-else>Підсумки готуються до публікації.</p>
            </div>
          </section>

          <div v-if="survey.commentsEnabled" id="survey-comments">
            <SurveyComments :survey-id="survey.id" />
          </div>
        </div>
      </div>
    </template>
  </main>
</template>

<style scoped>
.survey-detail {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-section-gap) 0 6rem;
  color: var(--dv-text);
}



.survey-detail__hero {
  padding: var(--dv-section-gap) 0 var(--dv-section-gap);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.survey-detail__kicker {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-detail__kicker span {
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 50%;
}

.survey-detail__hero h1 {
  max-width: 1000px;
  margin: var(--dv-space-4) 0 var(--dv-space-8);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-detail__meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
}

.survey-detail__meta > * {
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text-muted);
  background: var(--dv-surface-sunken);
  border-radius: 0.25rem;
  font-size: var(--dv-text-xs);
}

.survey-detail__meta b {
  color: var(--dv-text-inverse);
  background: var(--dv-accent);
}

.survey-detail__body {
  display: grid;
  grid-template-columns: minmax(150px, 0.35fr) minmax(0, 1.65fr);
  gap: clamp(2rem, 7vw, 7rem);
  padding-top: var(--dv-section-gap);
}

.survey-detail__body > aside {
  position: sticky;
  top: 1.5rem;
  display: grid;
  gap: var(--dv-space-1);
  align-self: start;
}

.survey-detail__body > aside a {
  padding: var(--dv-space-3) 0;
  color: var(--dv-text-muted);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.survey-detail__body > aside a:hover {
  color: var(--dv-accent);
}

.survey-detail__main {
  display: grid;
  gap: clamp(3rem, 8vw, 6rem);
}

.survey-detail__description > p,
.survey-detail__description > h2,
.survey-detail__materials header p,
.survey-detail__materials header h2,
.survey-detail__documents header p,
.survey-detail__documents header h2,
.survey-detail__finished p,
.survey-detail__finished h2 {
  margin: 0;
}

.survey-detail__description > p,
.survey-detail__materials header p,
.survey-detail__documents header p,
.survey-detail__finished > p:first-child {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-detail__description > h2,
.survey-detail__materials header h2,
.survey-detail__documents header h2,
.survey-detail__finished h2 {
  margin: var(--dv-space-2) 0 var(--dv-space-6);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-detail__materials ul,
.survey-detail__documents ul {
  display: grid;
  gap: var(--dv-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.survey-detail__materials a {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--dv-space-4);
  align-items: center;
  padding: var(--dv-space-4);
  color: inherit;
  background: var(--dv-surface-sunken);
  text-decoration: none;
  border-radius: var(--dv-radius-md);
}

.survey-detail__materials a > span {
  display: grid;
  place-items: center;
  width: 2.6rem;
  height: 2.6rem;
  color: var(--dv-text-inverse);
  background: var(--dv-text);
}

.survey-detail__materials a div {
  display: grid;
  gap: var(--dv-space-1);
}

.survey-detail__materials small,
.survey-detail__documents small {
  color: var(--dv-text-muted);
}

.survey-detail__documents ul {
  grid-template-columns: repeat(2, 1fr);
}

.survey-detail__documents a {
  display: grid;
  gap: var(--dv-space-1);
  min-height: 8rem;
  padding: var(--dv-space-4);
  color: inherit;
  border: var(--dv-border-width) solid var(--dv-border);
  text-decoration: none;
}

.survey-detail__documents a > span {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  text-transform: uppercase;
}

.survey-detail__finished {
  padding: var(--dv-section-gap);
  background: var(--dv-surface-sunken);
  border-left: 0.4rem solid var(--dv-accent);
  border-radius: var(--dv-radius-md);
}

.survey-detail__finished a {
  color: var(--dv-accent);
  font-weight: var(--dv-weight-bold);
}

.survey-detail__finished > p:last-child {
  color: var(--dv-text-muted);
}

@media (max-width: 760px) {
  .survey-detail__body {
    grid-template-columns: 1fr;
  }

  .survey-detail__body > aside {
    position: static;
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 560px) {
  .survey-detail {
    width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  }

  .survey-detail__documents ul {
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
