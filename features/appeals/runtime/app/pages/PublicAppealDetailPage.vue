<script setup lang="ts">
import { useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed } from 'vue'

import {
  appealTypeLabels,
  formatAppealDate,
  formatAppealDateTime,
} from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealFiles from '../components/AppealFiles.vue'
import AppealRichText from '../components/AppealRichText.vue'
import AppealStatusBadge from '../components/AppealStatusBadge.vue'
import AppealsPublicNav from '../components/AppealsPublicNav.vue'

const route = useRoute()
const client = useAppealsClient()
const id = typeof route.params.id === 'string' ? route.params.id : ''
const {
  data: appeal,
  error,
  pending,
  refresh,
} = await useAsyncData(`appeal-public:${id}`, () => client.public.get({ id }))

useHead({
  title: computed(() =>
    appeal.value ? `${appeal.value.number} · Звернення` : 'Звернення · DOSVIT',
  ),
})
</script>

<template>
  <main class="appeal-detail">
    <AppealsPublicNav />
    <p v-if="pending" class="dv-state" aria-live="polite">Завантажуємо звернення…</p>
    <section v-else-if="error || !appeal" class="dv-state" role="alert">
      <h1>Звернення не знайдено</h1>
      <p>Воно могло бути приватним, видаленим із публікації або модуль вимкнено.</p>
      <button class="dv-btn" type="button" @click="refresh()">Повторити</button>
      <NuxtLink to="/appeals/list">До відкритого журналу</NuxtLink>
    </section>

    <template v-else>
      <header class="dv-masthead appeal-detail__hero">
        <div class="dv-masthead__copy appeal-detail__identity">
          <p class="dv-masthead__eyebrow">{{ appealTypeLabels[appeal.type] }} · {{ appeal.number }}</p>
          <h1 class="dv-masthead__title">{{ appeal.topic.label }}</h1>
          <div>
            <AppealStatusBadge :behavior="appeal.status.behavior" :label="appeal.status.label" />
            <time :datetime="appeal.createdAt">Подано {{ formatAppealDate(appeal.createdAt) }}</time>
          </div>
        </div>
        <div class="appeal-detail__topic-color" :style="{ background: appeal.topic.color ?? 'var(--dv-accent)' }" aria-hidden="true">
          <span class="dv-masthead__lead">№</span><strong>{{ appeal.number }}</strong>
        </div>
      </header>

      <div class="dv-layout appeal-detail__layout">
        <aside>
          <div>
            <span>Відповідальний підрозділ</span>
            <template v-if="appeal.responsible">
              <NuxtLink v-if="appeal.responsible.publicPath" :to="appeal.responsible.publicPath">
                {{ appeal.responsible.title }}
              </NuxtLink>
              <strong v-else>{{ appeal.responsible.title }}</strong>
              <small v-if="appeal.responsible.isHistorical">Архівна назва</small>
            </template>
            <strong v-else>Ще не призначено</strong>
          </div>
          <div v-if="appeal.publicAddress">
            <span>Місце</span>
            <strong>{{ appeal.publicAddress.displayLabel }}</strong>
          </div>
          <div>
            <span>Оновлено</span>
            <time :datetime="appeal.updatedAt">{{ formatAppealDateTime(appeal.updatedAt) }}</time>
          </div>
        </aside>

        <div class="appeal-detail__main">
          <section>
            <p class="appeal-detail__kicker">Текст звернення</p>
            <AppealRichText :html="appeal.bodyHtml" />
          </section>

          <AppealFiles
            :media="appeal.media"
            :download="(relationId) => client.public.download({ relationId })"
          />

          <section class="appeal-detail__response">
            <p class="appeal-detail__kicker">Офіційна відповідь</p>
            <AppealRichText v-if="appeal.responseHtml" :html="appeal.responseHtml" />
            <p v-else>Відповідь ще готується. Стан розгляду показано нижче.</p>
          </section>

          <section class="appeal-detail__history">
            <p class="appeal-detail__kicker">Хід розгляду</p>
            <h2>Історія звернення</h2>
            <ol>
              <li v-for="event in [...appeal.history].reverse()" :key="event.id">
                <span :style="{ background: event.toStatus.color }" aria-hidden="true" />
                <div>
                  <strong>{{ event.toStatus.label }}</strong>
                  <small>{{ formatAppealDateTime(event.createdAt) }}</small>
                </div>
              </li>
            </ol>
          </section>
        </div>
      </div>
    </template>
  </main>
</template>

<style scoped>
.appeal-detail {
  display: grid;
  gap: var(--dv-space-8);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-space-5) 0 var(--dv-space-20);
  color: var(--dv-text);
}

.appeal-detail__hero {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(14rem, 0.5fr);
  min-height: clamp(12rem, 20vw, 16rem);
  margin-top: var(--dv-space-8);
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}

.appeal-detail__identity {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  flex-direction: column;
  padding: var(--dv-section-gap);
}

.appeal-detail__identity > p,
.appeal-detail__kicker {
  margin: 0;
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.appeal-detail h1 {
  max-width: 50rem;
  margin: var(--dv-space-3) 0 var(--dv-space-6);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.appeal-detail__identity > div {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--dv-space-3);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.appeal-detail__topic-color {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  overflow: hidden;
  padding: var(--dv-space-8);
  color: var(--dv-text-inverse);
}

.appeal-detail__topic-color span {
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-caps);
}

.appeal-detail__topic-color strong {
  max-width: 100%;
  margin-top: var(--dv-space-2);
  font-family: ui-monospace, monospace;
  font-size: var(--dv-title-section);
  overflow-wrap: anywhere;
}

.appeal-detail__layout {
  padding-top: var(--dv-space-8);
}

.appeal-detail__layout > aside {
  display: grid;
  gap: var(--dv-space-5);
  align-self: start;
}

.appeal-detail__layout > aside > div {
  display: grid;
  gap: var(--dv-space-1);
  padding-bottom: var(--dv-space-4);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.appeal-detail__layout > aside span,
.appeal-detail__layout > aside small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.appeal-detail__layout > aside a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
}

.appeal-detail__main {
  display: grid;
  gap: var(--dv-space-12);
}

.appeal-detail__response {
  padding: var(--dv-section-gap);
  border-left: 0.4rem solid var(--dv-accent);
  background: var(--dv-warning-soft);
  border-radius: var(--dv-radius-md);
}

.appeal-detail__response > p:last-child {
  color: var(--dv-text-muted);
}

.appeal-detail__history h2 {
  margin: var(--dv-space-2) 0 var(--dv-space-4);
}

.appeal-detail__history ol {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.appeal-detail__history li {
  display: grid;
  grid-template-columns: 0.8rem 1fr;
  gap: var(--dv-space-4);
  align-items: start;
  padding: var(--dv-space-4) 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.appeal-detail__history li > span {
  width: 0.8rem;
  height: 0.8rem;
  margin-top: var(--dv-space-1);
  border-radius: 50%;
}

.appeal-detail__history strong,
.appeal-detail__history small {
  display: block;
}

.appeal-detail__history small {
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
}

@media (max-width: 54rem) {
  .appeal-detail__hero,
  .appeal-detail__layout {
    grid-template-columns: 1fr;
  }

  .appeal-detail__topic-color {
    min-height: 8rem;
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
