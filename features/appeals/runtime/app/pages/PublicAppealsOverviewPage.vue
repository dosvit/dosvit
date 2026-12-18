<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead } from 'nuxt/app'

import { formatAppealDate } from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealCard from '../components/AppealCard.vue'
import AppealRichText from '../components/AppealRichText.vue'
import AppealsPublicNav from '../components/AppealsPublicNav.vue'

const client = useAppealsClient()
const publicAppealForms = {
  one: 'публічне звернення',
  few: 'публічні звернення',
  many: 'публічних звернень',
} as const
const { data, error, pending, refresh } = await useAsyncData(
  'appeals-public-overview',
  () => client.public.overview({}),
)

useHead({
  title: 'Звернення громадян · DOSVIT',
  meta: [
    {
      name: 'description',
      content:
        'Подання та публічний розгляд пропозицій, заяв і скарг мешканців громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page dv-stack appeals-overview">
    <AppealsPublicNav />

    <header class="dv-masthead appeals-overview__hero">
      <div class="dv-masthead__copy appeals-overview__copy">
        <p class="dv-masthead__eyebrow">Пряма лінія з громадою</p>
        <h1 class="dv-masthead__title">Звернення<br />громадян</h1>
        <span class="dv-masthead__lead">
          Опишіть проблему, запропонуйте зміну або поставте запитання — і
          стежте за офіційним розглядом.
        </span>
        <NuxtLink class="dv-btn is-primary appeals-overview__cta" to="/appeals/submit">Подати звернення <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink>
      </div>
      <div class="appeals-overview__mark" aria-hidden="true">
        <span>ВІДКРИТО</span>
        <strong>{{ data?.statistics.publicAppeals ?? '—' }}</strong>
        <small>
          {{
            ukrainianPlural(
              data?.statistics.publicAppeals ?? 0,
              publicAppealForms,
            )
          }}
        </small>
      </div>
    </header>

    <p v-if="pending" class="dv-state" aria-live="polite">
      Завантажуємо розділ звернень…
    </p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Розділ зараз недоступний</h2>
      <p class="dv-empty__text">Модуль може бути вимкнений для громади або тимчасово не відповідати.</p>
      <button class="dv-btn" type="button" @click="refresh()">Спробувати ще раз</button>
    </section>

    <template v-else-if="data">
      <section class="appeals-overview__figures" aria-label="Статистика звернень">
        <article class="dv-card">
          <strong>{{ data.statistics.publicAppeals }}</strong>
          <span>
            {{
              ukrainianPlural(
                data.statistics.publicAppeals,
                publicAppealForms,
              )
            }}
          </span>
        </article>
        <article class="dv-card">
          <strong>{{ data.statistics.resolvedAppeals }}</strong>
          <span>уже вирішено</span>
        </article>
        <article v-if="data.hotline" class="dv-card">
          <small>{{ data.hotline.label }}</small>
          <a v-if="data.hotline.phone" :href="`tel:${data.hotline.phone}`">
            {{ data.hotline.phone }}
          </a>
          <a v-else-if="data.hotline.email" :href="`mailto:${data.hotline.email}`">
            {{ data.hotline.email }}
          </a>
          <span v-else>Контакти уточнюються</span>
        </article>
        <article v-else class="dv-card">
          <small>Гаряча лінія</small>
          <strong class="appeals-overview__pending">Не налаштована</strong>
          <span>Скористайтеся онлайн-формою</span>
        </article>
      </section>

      <section class="appeals-overview__guide">
        <header>
          <p>Як працює розгляд</p>
          <h2>Від подання<br />до відповіді</h2>
        </header>
        <ol>
          <li><b>01</b><span><strong>Сформулюйте звернення</strong>Оберіть тип і тему, опишіть питання та визначте приватність.</span></li>
          <li><b>02</b><span><strong>Отримайте номер</strong>Після подання звернення фіксується в офіційному журналі.</span></li>
          <li><b>03</b><span><strong>Стежте за станом</strong>Історія переходів зберігається, а публічні звернення бачить громада.</span></li>
        </ol>
      </section>

      <section class="appeals-overview__rules">
        <div>
          <p>Чинні правила · {{ data.rules.version }}</p>
          <h2>Перед поданням</h2>
          <AppealRichText :html="data.rules.contentHtml" />
          <NuxtLink class="dv-action" to="/appeals/rules">Повні правила <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink>
        </div>
        <aside>
          <span>Набули чинності</span>
          <time :datetime="data.rules.effectiveAt">
            {{ formatAppealDate(data.rules.effectiveAt) }}
          </time>
          <NuxtLink class="dv-action" to="/appeals/terms">Строки розгляду <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink>
        </aside>
      </section>

      <section class="appeals-overview__latest">
        <header>
          <div>
            <p>Відкритий журнал</p>
            <h2>Останні публічні звернення</h2>
          </div>
          <NuxtLink to="/appeals/list">Переглянути всі <Icon name="lucide:arrow-right" aria-hidden="true" /></NuxtLink>
        </header>
        <div v-if="data.latest.length" class="appeals-overview__cards">
          <AppealCard v-for="appeal in data.latest" :key="appeal.id" :appeal="appeal" />
        </div>
        <p v-else class="dv-empty">
          Публічних звернень поки немає.
        </p>
      </section>

      <section v-if="data.relatedDocuments.length" class="dv-file-list appeals-overview__documents">
        <header class="dv-section-header">
          <div>
            <p class="dv-eyebrow">Нормативна основа</p>
            <h2 class="dv-section-header__title">Пов’язані документи</h2>
          </div>
        </header>
        <ul class="dv-grid">
          <li v-for="document in data.relatedDocuments" :key="document.id">
            <NuxtLink class="dv-card dv-card-link" :to="document.publicPath">
              <span class="dv-card__body">
                <span class="dv-card__meta">{{ document.type.title }}</span>
                <strong class="dv-card__title">{{ document.title }}</strong>
                <small class="dv-card__text">{{ document.number ? `№ ${document.number}` : 'Без номера' }} · {{ document.publicationDate }}</small>
              </span>
            </NuxtLink>
          </li>
        </ul>
      </section>
    </template>
  </main>
</template>

<style scoped>
.appeals-overview {
  --appeals-ink: var(--dv-text);
  --appeals-red: var(--dv-accent);
  color: var(--appeals-ink);
}

.appeals-overview__hero {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(18rem, 0.55fr);
  min-height: clamp(13rem, 20vw, 16rem);
  overflow: hidden;
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-md);
}

.appeals-overview__copy {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  flex-direction: column;
  padding: var(--dv-space-10);
}

.appeals-overview__copy > p,
.appeals-overview__guide header p,
.appeals-overview__rules > div > p,
.appeals-overview__latest header p,
.appeals-overview__documents header p {
  margin: 0;
  color: var(--appeals-red);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.appeals-overview h1 {
  margin: var(--dv-space-4) 0 var(--dv-space-6);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.appeals-overview__copy > span {
  max-width: 38rem;
  color: var(--dv-text-subtle);
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-normal);
}

.appeals-overview__cta {
  margin-top: var(--dv-space-6);
}

.appeals-overview__mark {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  color: var(--dv-text-inverse);
  background: linear-gradient(130deg, transparent 65%, color-mix(in oklab, var(--dv-text-inverse) 8%, transparent) 65%),
    repeating-linear-gradient(0deg, transparent 0 3.5rem, color-mix(in oklab, var(--dv-text-inverse) 7%, transparent) 3.5rem 3.56rem),
    var(--dv-surface-inverse);
}

.appeals-overview__mark span {
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
}

.appeals-overview__mark strong {
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
}

.appeals-overview__figures {
  display: grid;
  grid-template-columns: 1fr 1fr 1.35fr;
  gap: var(--dv-space-4);
}

.appeals-overview__figures article {
  display: grid;
  align-content: center;
  min-height: 9rem;
  padding: var(--dv-space-6);
}

.appeals-overview__figures strong {
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
}

.appeals-overview__figures small,
.appeals-overview__figures span {
  margin-top: var(--dv-space-2);
  color: var(--dv-text-muted);
}

.appeals-overview__figures a {
  margin-top: var(--dv-space-1);
  color: var(--appeals-ink);
  font-size: var(--dv-title-section);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.appeals-overview__figures .appeals-overview__pending {
  font-size: 1.35rem;
}

.appeals-overview__guide {
  display: grid;
  grid-template-columns: minmax(13rem, 0.55fr) minmax(0, 1.45fr);
  gap: clamp(2rem, 7vw, 7rem);
}

.appeals-overview h2 {
  margin: var(--dv-space-2) 0 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.appeals-overview__guide ol {
  display: grid;
  margin: 0;
  padding: 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
  list-style: none;
}

.appeals-overview__guide li {
  display: grid;
  grid-template-columns: 3rem 1fr;
  gap: var(--dv-space-4);
  padding: var(--dv-space-6) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.appeals-overview__guide li > b {
  color: var(--appeals-red);
}

.appeals-overview__guide li span,
.appeals-overview__guide li strong {
  display: block;
}

.appeals-overview__guide li span {
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-normal);
}

.appeals-overview__guide li strong {
  margin-bottom: var(--dv-space-1);
  color: var(--appeals-ink);
}

.appeals-overview__rules {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(14rem, 0.5fr);
  background: var(--dv-warning-soft);
  border-radius: var(--dv-radius-md);
}

.appeals-overview__rules > div,
.appeals-overview__rules > aside {
  padding: var(--dv-space-8);
}

.appeals-overview__rules > div > a,
.appeals-overview__latest header a,
.appeals-overview__rules aside a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.appeals-overview__rules aside {
  display: flex;
  flex-direction: column;
  border-left: var(--dv-border-width) solid var(--dv-border);
}

.appeals-overview__rules aside span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  text-transform: uppercase;
}

.appeals-overview__rules aside time {
  margin-top: var(--dv-space-2);
  font-size: var(--dv-text-xl);
  font-weight: var(--dv-weight-bold);
}

.appeals-overview__rules aside a {
  margin-top: auto;
}

.appeals-overview__latest,
.appeals-overview__documents {
  display: grid;
  gap: var(--dv-space-6);
}

.appeals-overview__latest > header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.appeals-overview__cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

/* The list was a hairline grid — a bordered background showing through 1px
   gaps — so with a single document the empty second cell rendered as a solid
   grey block. */
.appeals-overview__documents ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

@media (max-width: 64rem) {
  .appeals-overview__hero,
  .appeals-overview__guide,
  .appeals-overview__rules {
    grid-template-columns: 1fr;
  }

  .appeals-overview__mark {
    min-height: 14rem;
  }

  .appeals-overview__cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .appeals-overview__rules aside {
    gap: var(--dv-space-4);
    border-top: var(--dv-border-width) solid var(--dv-border);
    border-left: 0;
  }
}

@media (max-width: 42rem) {
  .appeals-overview__figures,
  .appeals-overview__cards,
  .appeals-overview__documents ul {
    grid-template-columns: 1fr;
  }

  .appeals-overview__latest > header,
  .appeals-overview__documents > header {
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
