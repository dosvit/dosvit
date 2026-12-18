<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'
import { useSurveyClient } from '../../use-survey-client'
import SurveyCard from '../components/SurveyCard.vue'
import SurveyPublicNav from '../components/SurveyPublicNav.vue'
import SurveyRichText from '../components/SurveyRichText.vue'

const client = useSurveyClient()
const { data, error, pending, refresh } = await useAsyncData(
  'survey-public-overview',
  () => client.public.overview({}),
)

useHead({
  title: 'Опитування громади · DOSVIT',
  meta: [
    {
      name: 'description',
      content:
        'Актуальні опитування, результати та відкриті рішення муніципалітету.',
    },
  ],
  link: [{ rel: 'canonical', href: '/survey' }],
})
</script>

<template>
  <main class="survey-overview">
    <SurveyPublicNav />

    <header class="dv-masthead survey-overview__hero">
      <div class="dv-masthead__copy">
        <p class="dv-masthead__eyebrow">Рішення починаються з голосу</p>
        <h1 class="dv-masthead__title">Опитування<br />громади</h1>
        <span class="dv-masthead__lead">
          Обирайте, коментуйте, стежте за підсумками — прозоро й без зайвих
          кроків.
        </span>
      </div>
      <dl aria-label="Статистика опитувань">
        <div>
          <dt>триває</dt>
          <dd>{{ data?.statistics.activeSurveys ?? '—' }}</dd>
        </div>
        <div>
          <dt>оприлюднено</dt>
          <dd>{{ data?.statistics.publicSurveys ?? '—' }}</dd>
        </div>
        <div>
          <dt>учасників</dt>
          <dd>{{ data?.statistics.participants ?? '—' }}</dd>
        </div>
      </dl>
    </header>

    <p v-if="pending && !data" class="dv-state" aria-live="polite">
      Завантажуємо опитування громади…
    </p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <b aria-hidden="true"><Icon name="lucide:triangle-alert" /></b>
      <div>
        <h2 class="dv-empty__title">Розділ тимчасово недоступний</h2>
        <p class="dv-empty__text">Спробуйте ще раз за кілька хвилин.</p>
        <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
      </div>
    </section>

    <template v-else-if="data">
      <section class="survey-overview__latest" aria-labelledby="survey-latest-title">
        <header>
          <div>
            <p>Актуально зараз</p>
            <h2 id="survey-latest-title">Ваша думка має вагу</h2>
          </div>
          <NuxtLink class="dv-section-header__action" to="/survey/all">
            Усі опитування
            <Icon name="lucide:arrow-right" aria-hidden="true" />
          </NuxtLink>
        </header>
        <div v-if="data.latest.length" class="dv-grid survey-overview__grid">
          <SurveyCard v-for="survey in data.latest" :key="survey.id" :survey="survey" />
        </div>
        <div v-else class="dv-empty">
          <b aria-hidden="true"><Icon name="lucide:inbox" /></b>
          <div>
            <h2 class="dv-empty__title">Нових опитувань поки немає</h2>
            <p class="dv-empty__text">Завершені опитування та їхні результати залишаються в каталозі.</p>
            <NuxtLink to="/survey/all">Перейти до каталогу</NuxtLink>
          </div>
        </div>
      </section>

      <section class="survey-overview__categories" aria-labelledby="survey-categories-title">
        <div>
          <p>Теми діалогу</p>
          <h2 id="survey-categories-title">Що змінюємо разом</h2>
        </div>
        <ul>
          <li v-for="category in data.categories" :key="category.id">
            <NuxtLink
              :to="{ path: '/survey/all', query: { category: category.id } }"
              :style="{ '--category-color': category.color ?? 'var(--dv-accent)' }"
            >
              <i aria-hidden="true" />
              <span>{{ category.name }}</span>
              <b aria-hidden="true"><Icon name="lucide:arrow-up-right" /></b>
            </NuxtLink>
          </li>
        </ul>
      </section>

      <section class="survey-overview__about" aria-labelledby="survey-about-title">
        <div>
          <p>Як це працює</p>
          <h2 id="survey-about-title">Від питання<br />до рішення</h2>
          <NuxtLink to="/survey/about">
            Дізнатися більше
            <Icon name="lucide:arrow-right" aria-hidden="true" />
          </NuxtLink>
        </div>
        <SurveyRichText :html="data.about.contentHtml" />
      </section>
    </template>
  </main>
</template>

<style scoped>
.survey-overview {
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-section-gap) 0 6rem;
  color: var(--dv-text);
}

.survey-overview__hero {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(300px, 0.9fr);
  gap: clamp(2rem, 7vw, 7rem);
  align-items: end;
  padding: var(--dv-section-gap) 0 var(--dv-section-gap);
  background-image: radial-gradient(var(--dv-surface-muted) 0.7px, transparent 0.7px);
  background-size: 13px 13px;
}

.survey-overview__hero > div {
  padding: var(--dv-space-5) 0;
  background: color-mix(in srgb, var(--dv-canvas) 92%, transparent);
}

.survey-overview__hero p,
.survey-overview__hero h1,
.survey-overview__hero span,
.survey-overview__latest header p,
.survey-overview__latest header h2,
.survey-overview__categories p,
.survey-overview__categories h2,
.survey-overview__about p,
.survey-overview__about h2 {
  margin: 0;
}

.survey-overview__hero p,
.survey-overview__latest header p,
.survey-overview__categories > div > p,
.survey-overview__about > div > p {
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-overview__hero h1 {
  margin: var(--dv-space-4) 0 var(--dv-space-6);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-overview__hero span {
  display: block;
  max-width: 38rem;
  color: var(--dv-text-muted);
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-normal);
}

.survey-overview__hero dl {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  margin: 0;
  
  
  border-top: 3px solid var(--dv-accent);
}

.survey-overview__hero dl div {
  display: flex;
  flex-direction: column-reverse;
  min-width: 0;
  padding: var(--dv-space-5) var(--dv-space-4);
}

.survey-overview__hero dl div + div {
  border-left: var(--dv-border-width) solid var(--dv-border-strong);
}

.survey-overview__hero dt {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  text-transform: uppercase;
}

.survey-overview__hero dd {
  margin: 0 0 var(--dv-space-1);
  overflow: hidden;
  font-size: var(--dv-title-page);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-tight);
  text-overflow: ellipsis;
}



.survey-overview__latest,
.survey-overview__categories,
.survey-overview__about {
  padding: var(--dv-section-gap) 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.survey-overview__latest > header {
  display: flex;
  gap: var(--dv-space-4);
  align-items: end;
  justify-content: space-between;
  margin-bottom: var(--dv-space-8);
}

.survey-overview__latest header h2,
.survey-overview__categories h2,
.survey-overview__about h2 {
  margin-top: var(--dv-space-2);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.survey-overview__latest > header a,
.survey-overview__about > div > a {
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.survey-overview__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

.survey-overview__categories {
  display: grid;
  grid-template-columns: minmax(220px, 0.7fr) minmax(0, 1.3fr);
  gap: clamp(2rem, 7vw, 7rem);
}

.survey-overview__categories ul {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.survey-overview__categories a {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: var(--dv-space-3);
  align-items: center;
  padding: var(--dv-space-4) 0;
  color: inherit;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  text-decoration: none;
}

.survey-overview__categories li:nth-child(odd) a {
  margin-right: var(--dv-space-5);
}

.survey-overview__categories i {
  width: 0.65rem;
  height: 0.65rem;
  background: var(--category-color);
  border-radius: 50%;
}

.survey-overview__categories a span {
  font-weight: var(--dv-weight-bold);
}

.survey-overview__about {
  display: grid;
  grid-template-columns: minmax(220px, 0.7fr) minmax(0, 1.3fr);
  gap: clamp(2rem, 7vw, 7rem);
}

.survey-overview__about > div > a {
  display: inline-block;
  margin-top: var(--dv-space-6);
}

@media (max-width: 860px) {
  .survey-overview__hero,
  .survey-overview__categories,
  .survey-overview__about {
    grid-template-columns: 1fr;
  }

  .survey-overview__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 580px) {
  .survey-overview {
    width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  }

  .survey-overview__hero dl,
  .survey-overview__grid,
  .survey-overview__categories ul {
    grid-template-columns: 1fr;
  }

  .survey-overview__hero dl div + div {
    border-top: var(--dv-border-width) solid var(--dv-border-strong);
    border-left: 0;
  }

  .survey-overview__categories li:nth-child(odd) a {
    margin-right: 0;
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
