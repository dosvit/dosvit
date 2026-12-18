<script setup lang="ts">
import type {
  ParticipationBudgetProjectStatus,
  ParticipationBudgetStageKey,
} from '@dosvit/contracts/participation-budget'
import { useAsyncData, useHead } from 'nuxt/app'

import { useParticipationBudgetClient } from '../../use-participation-budget-client'

const client = useParticipationBudgetClient()
const { data, error, pending, refresh } = await useAsyncData(
  'participation-budget-public-page',
  () => client.public.page({}),
)

const stageLabels: Record<ParticipationBudgetStageKey, string> = {
  submission: 'Подання',
  review: 'Розгляд',
  voting: 'Голосування',
  decision: 'Визначення',
  implementation: 'Реалізація',
}

const statusLabels: Record<ParticipationBudgetProjectStatus, string> = {
  participant: 'Учасник',
  deleted: 'Видалено',
  rejected: 'Відхилено',
  implementation: 'На реалізації',
  unknown: 'Статус уточнюється',
}

const formatDate = (value: string): string =>
  new Intl.DateTimeFormat('uk-UA', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value))

const formatMoney = (value: string): string => {
  const [whole = '0', fraction = ''] = value.split('.')
  const grouped = BigInt(whole).toLocaleString('uk-UA')
  const exactFraction = fraction.replace(/0+$/u, '')
  return `${grouped}${exactFraction ? `,${exactFraction}` : ''} ₴`
}

useHead({
  title: 'Бюджет участі · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Проєкти мешканців та етапи бюджету участі громади.',
    },
  ],
})
</script>

<template>
  <main class="pb-public">
    <header class="dv-masthead dv-inverse pb-public__hero">
      <div class="dv-masthead__copy">
        <p class="dv-masthead__eyebrow pb-public__kicker">Ідеї мешканців · рішення громади</p>
        <h1 class="dv-masthead__title">Бюджет<br /><em>участі</em></h1>
      </div>
      <div class="pb-public__seal" aria-hidden="true">
        <span>01</span>
        <b>Голос<br />громади</b>
      </div>
    </header>

    <p v-if="pending" class="dv-state" aria-live="polite">
      Завантажуємо огляд сесії…
    </p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Огляд тимчасово недоступний</h2>
      <p class="dv-empty__text">Перевірте з’єднання та спробуйте ще раз.</p>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
    </section>

    <template v-else-if="data?.presentation.status === 'cached-summary'">
      <section class="pb-public__summary">
        <div>
          <span>Подано проєктів</span>
          <strong>{{ data.presentation.snapshot.projectsCount }}</strong>
        </div>
        <div>
          <span>Бюджет сесії</span>
          <strong>{{ formatMoney(data.presentation.snapshot.budget) }}</strong>
        </div>
        <a
          :href="data.presentation.links.submitProject"
          target="_blank"
          rel="noopener noreferrer"
        >
          Подати проєкт
          <span aria-hidden="true"><Icon name="lucide:external-link" /></span>
        </a>
      </section>

      <section v-if="data.presentation.snapshot.stages.length" class="pb-public__stages">
        <header>
          <p class="pb-public__kicker">Шлях поточної сесії</p>
          <h2>Від ідеї до реалізації</h2>
        </header>
        <ol>
          <li v-for="(stage, index) in data.presentation.snapshot.stages" :key="stage.key">
            <span>{{ String(index + 1).padStart(2, '0') }}</span>
            <strong>{{ stageLabels[stage.key] }}</strong>
            <time :datetime="stage.endsAt">до {{ formatDate(stage.endsAt) }}</time>
          </li>
        </ol>
      </section>

      <section class="pb-public__projects">
        <header>
          <div>
            <p class="pb-public__kicker">Останні ініціативи</p>
            <h2>Проєкти громади</h2>
          </div>
          <a
            :href="data.presentation.links.projects"
            target="_blank"
            rel="noopener noreferrer"
          >
            Усі проєкти
            <Icon name="lucide:external-link" aria-hidden="true" />
          </a>
        </header>
        <div v-if="data.presentation.snapshot.projects.length" class="dv-grid pb-public__grid">
          <article v-for="project in data.presentation.snapshot.projects" :key="project.id" class="dv-card">
            <div class="pb-public__project-meta">
              <span
                v-if="project.category"
                :style="{ '--category': project.category.color }"
              >{{ project.category.name }}</span>
              <small>{{ project.code }}</small>
            </div>
            <h3>{{ project.name }}</h3>
            <dl>
              <div>
                <dt>Статус</dt>
                <dd>{{ statusLabels[project.status] }}</dd>
              </div>
              <div>
                <dt>Бюджет</dt>
                <dd>{{ formatMoney(project.budget) }}</dd>
              </div>
            </dl>
            <p v-if="project.authorDisplayName">Автор: {{ project.authorDisplayName }}</p>
            <a :href="project.externalUrl" target="_blank" rel="noopener noreferrer">
              Переглянути проєкт
              <span aria-hidden="true"><Icon name="lucide:external-link" /></span>
            </a>
          </article>
        </div>
        <p v-else class="dv-empty">Проєкти ще не оприлюднено.</p>
        <small class="pb-public__captured">
          Огляд збережено {{ formatDate(data.presentation.snapshot.capturedAt) }}.
          Актуальні дії та голосування відбуваються на платформі бюджету участі.
        </small>
      </section>
    </template>

    <section
      v-else-if="data?.presentation.status === 'external-link-only'"
      class="pb-public__provider"
    >
      <p class="pb-public__kicker">Зовнішня платформа</p>
      <h2>Перейдіть до бюджету участі громади</h2>
      <p>
        Збережений огляд цієї сесії ще недоступний. Проєкти, подання та
        голосування працюють на окремій платформі.
      </p>
      <a
        :href="data.presentation.links.home"
        target="_blank"
        rel="noopener noreferrer"
      >
        Відкрити платформу
        <Icon name="lucide:external-link" aria-hidden="true" />
      </a>
    </section>

    <section v-else-if="data" class="dv-empty">
      <h2 class="dv-empty__title">Бюджет участі ще не підключено</h2>
      <p class="dv-empty__text">Громада ще не вказала адресу своєї платформи.</p>
    </section>
  </main>
</template>

<style scoped>
.pb-public {
  --pb-ink: var(--dv-text);
  --pb-paper: var(--dv-text-inverse);
  --pb-red: var(--dv-text);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-space-4) 0 var(--dv-space-20);
  color: var(--pb-ink);
}
.pb-public__hero {
  display: flex;
  min-height: 26rem;
  justify-content: space-between;
  align-items: end;
  gap: var(--dv-space-8);
  padding: var(--dv-section-gap) var(--dv-section-gap) 2.5rem;
  background: var(--dv-surface-inverse);
  /* The summary strip continues this panel, so only the top corners round. */
  border-end-start-radius: 0;
  border-end-end-radius: 0;
}
.pb-public__kicker {
  margin: 0 0 var(--dv-space-3);
  color: var(--pb-red);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}
.pb-public__hero .pb-public__kicker {
  /* The inverse surface swaps --dv-link for the step that reads on it, in
     either colour scheme. */
  color: var(--dv-link);
}
.pb-public__hero h1 {
  /* Document defaults colour headings with --dv-text-strong, which would be
     invisible on this inverse panel. */
  color: var(--dv-text-inverse);
  margin: 0;
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
  letter-spacing: var(--dv-tracking-tight);
}
.pb-public__hero em {
  color: var(--dv-link);
  font-style: normal;
}
.pb-public__seal {
  display: grid;
  width: clamp(9rem, 19vw, 14rem);
  aspect-ratio: 1;
  place-content: center;
  border: var(--dv-border-width) solid color-mix(in oklab, var(--dv-text-inverse) 45%, transparent);
  border-radius: 50%;
  text-align: center;
  transform: rotate(7deg);
}
.pb-public__seal span { color: var(--dv-link); font-size: var(--dv-text-xl); font-weight: var(--dv-weight-bold); }
.pb-public__seal b { font-size: var(--dv-title-section); line-height: var(--dv-leading-tight); text-transform: uppercase; }
.pb-public__summary {
  display: grid;
  grid-template-columns: 1fr 1.5fr auto;
  /* Cells run edge to edge, so the strip clips its own corners for them. */
  overflow: hidden;
  border: var(--dv-border-width) solid var(--dv-border);
  border-top: 0;
  border-end-start-radius: var(--dv-radius-md);
  border-end-end-radius: var(--dv-radius-md);
}
.pb-public__summary > * { padding: clamp(1.2rem, 3vw, 2rem); }
.pb-public__summary > div { border-right: var(--dv-border-width) solid var(--dv-border); }
.pb-public__summary span, .pb-public__summary strong { display: block; }
.pb-public__summary div span { margin-bottom: var(--dv-space-2); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.pb-public__summary strong { font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.pb-public__summary > a,
.pb-public__provider > a {
  display: flex;
  align-items: center;
  gap: var(--dv-space-4);
  color: var(--dv-text-inverse);
  background: var(--pb-red);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}
.pb-public__stages, .pb-public__projects { padding: var(--dv-section-gap) 0 0; }
.pb-public__stages h2, .pb-public__projects h2, .pb-public__provider h2 {
  margin: 0;
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
  letter-spacing: var(--dv-tracking-tight);
}
.pb-public__stages ol { display: grid; grid-template-columns: repeat(5, 1fr); margin: var(--dv-space-10) 0 0; padding: 0; list-style: none; }
.pb-public__stages li { display: grid; gap: var(--dv-space-2); min-height: 8.5rem; padding: var(--dv-space-4); border-top: 0.4rem solid var(--pb-ink); border-right: var(--dv-border-width) solid var(--dv-border); }
.pb-public__stages li:first-child { border-left: var(--dv-border-width) solid var(--dv-border); }
.pb-public__stages li > span { color: var(--pb-red); font-weight: var(--dv-weight-bold); }
.pb-public__stages time { align-self: end; color: var(--dv-text-muted); font-size: var(--dv-text-xs); }
.pb-public__projects > header { display: flex; justify-content: space-between; align-items: end; gap: var(--dv-space-8); margin-bottom: var(--dv-space-8); }
.pb-public__projects > header a { color: var(--pb-red); font-weight: var(--dv-weight-bold); }
.pb-public__grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--dv-space-4); }
.pb-public__grid article { display: grid; min-height: 24rem; padding: clamp(1.3rem, 3vw, 2rem); }
.pb-public__project-meta { display: flex; justify-content: space-between; gap: var(--dv-space-4); align-items: start; }
.pb-public__project-meta span { padding-left: var(--dv-space-3); border-left: 0.35rem solid var(--category); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); }
.pb-public__project-meta small { font-weight: var(--dv-weight-bold); }
.pb-public__grid h3 { margin: var(--dv-space-8) 0; font-size: var(--dv-title-page); line-height: var(--dv-leading-tight); letter-spacing: var(--dv-tracking-tight); }
.pb-public__grid dl { display: grid; grid-template-columns: 1fr 1fr; gap: var(--dv-space-4); margin: auto 0 var(--dv-space-5); }
.pb-public__grid dt { color: var(--dv-text-muted); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); text-transform: uppercase; }
.pb-public__grid dd { margin: var(--dv-space-1) 0 0; font-weight: var(--dv-weight-bold); }
.pb-public__grid article > p { color: var(--dv-text-muted); font-size: var(--dv-text-sm); }
.pb-public__grid article > a { width: fit-content; color: var(--pb-red); font-weight: var(--dv-weight-bold); }
.pb-public__captured { display: block; max-width: 50rem; margin-top: var(--dv-space-6); color: var(--dv-text-muted); line-height: var(--dv-leading-normal); }
.pb-public__provider { margin: var(--dv-space-16) 0; padding: var(--dv-section-gap); border: var(--dv-border-width) solid var(--dv-border); }
.pb-public__provider p:not(.pb-public__kicker) { max-width: 42rem; font-size: var(--dv-text-lg); line-height: var(--dv-leading-normal); }
.pb-public__provider > a { width: fit-content; margin-top: var(--dv-space-6); padding: var(--dv-space-4) var(--dv-space-5); }
@media (max-width: 50rem) {
  .pb-public__summary { grid-template-columns: 1fr 1fr; }
  .pb-public__summary > a { grid-column: 1 / -1; justify-content: center; }
  .pb-public__stages ol { grid-template-columns: 1fr; }
  .pb-public__stages li { min-height: auto; border-left: var(--dv-border-width) solid var(--dv-border); }
}
@media (max-width: 38rem) {
  .pb-public__hero { min-height: 21rem; }
  .pb-public__seal { display: none; }
  .pb-public__summary, .pb-public__grid { grid-template-columns: 1fr; }
  .pb-public__summary > div { border-right: 0; border-bottom: var(--dv-border-width) solid var(--dv-border); }
  .pb-public__projects > header { align-items: start; flex-direction: column; }
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
