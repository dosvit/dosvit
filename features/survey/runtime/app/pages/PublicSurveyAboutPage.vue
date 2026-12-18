<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'
import { formatSurveyDate } from '../../survey-view'
import { useSurveyClient } from '../../use-survey-client'
import SurveyPublicNav from '../components/SurveyPublicNav.vue'
import SurveyRichText from '../components/SurveyRichText.vue'

const client = useSurveyClient()
const { data, error, pending, refresh } = await useAsyncData(
  'survey-public-about',
  () => client.public.about({}),
)

useHead({
  title: 'Про опитування · DOSVIT',
  meta: [
    {
      name: 'description',
      content:
        'Як громада проводить опитування та використовує їхні результати.',
    },
  ],
})
</script>

<template>
  <main class="survey-about">
    <SurveyPublicNav />
    <header>
      <p>Відкрита участь</p>
      <h1>Про<br />опитування</h1>
      <div>
        <span>01</span>
        <p>Одна людина — одна відповідь у кожному опитуванні.</p>
      </div>
      <div>
        <span>02</span>
        <p>Особисті відповіді не публікуються; результати показуються сукупно.</p>
      </div>
      <div>
        <span>03</span>
        <p>Коментарі допомагають пояснити вибір і почути інші позиції.</p>
      </div>
    </header>

    <p v-if="pending && !data" class="dv-state">Завантажуємо…</p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Інформація тимчасово недоступна</h2>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
    </section>
    <article v-else-if="data" class="survey-about__content">
      <aside>
        <span>Оновлено</span>
        <time :datetime="data.updatedAt">{{ formatSurveyDate(data.updatedAt) }}</time>
        <NuxtLink to="/survey/all">
          Перейти до опитувань
          <Icon name="lucide:arrow-right" aria-hidden="true" />
        </NuxtLink>
      </aside>
      <SurveyRichText :html="data.contentHtml" />
    </article>
  </main>
</template>

<style scoped>
.survey-about {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-section-gap) 0 6rem;
  color: var(--dv-text);
}

.survey-about > header {
  display: grid;
  grid-template-columns: 1.25fr repeat(3, 0.55fr);
  gap: 1px;
  padding: var(--dv-section-gap) 0;
}

.survey-about > header > p,
.survey-about > header > h1 {
  grid-column: 1;
  margin: 0;
}

.survey-about > header > p {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-about > header > h1 {
  align-self: end;
  margin-top: var(--dv-space-4);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-about > header > div {
  display: grid;
  grid-row: 1 / span 2;
  grid-template-rows: 1fr auto;
  min-height: 15rem;
  padding: var(--dv-space-4);
  color: var(--dv-text-inverse);
  background: var(--dv-text);
  border-bottom: 0.35rem solid var(--dv-accent);
}

.survey-about > header > div:nth-of-type(2) {
  background: var(--dv-surface-inverse);
}

.survey-about > header > div:nth-of-type(3) {
  background: var(--dv-accent);
}

.survey-about > header > div span {
  /* Every panel in this header is an inverse surface, including the accent
     one, so the label ink has to come from the inverse ramp. */
  color: var(--dv-text-inverse-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.survey-about > header > div:nth-of-type(3) span {
  color: var(--dv-text-inverse);
}

.survey-about > header > div p {
  margin: 0;
  font-size: var(--dv-text-sm);
  line-height: var(--dv-leading-snug);
}

.survey-about__content {
  display: grid;
  grid-template-columns: minmax(170px, 0.45fr) minmax(0, 1.55fr);
  gap: clamp(2rem, 8vw, 8rem);
  padding-top: var(--dv-section-gap);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.survey-about__content aside {
  display: flex;
  flex-direction: column;
  gap: var(--dv-space-1);
  align-items: flex-start;
}

.survey-about__content aside > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  text-transform: uppercase;
}

.survey-about__content time {
  font-weight: var(--dv-weight-bold);
}

.survey-about__content a {
  margin-top: var(--dv-space-5);
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

@media (max-width: 800px) {
  .survey-about > header {
    grid-template-columns: repeat(3, 1fr);
  }

  .survey-about > header > p,
  .survey-about > header > h1 {
    grid-column: 1 / -1;
  }

  .survey-about > header > div {
    grid-row: auto;
    margin-top: var(--dv-space-8);
  }
}

@media (max-width: 560px) {
  .survey-about {
    width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  }

  .survey-about > header,
  .survey-about__content {
    grid-template-columns: 1fr;
  }

  .survey-about > header > div {
    min-height: 9rem;
    margin-top: 0;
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
