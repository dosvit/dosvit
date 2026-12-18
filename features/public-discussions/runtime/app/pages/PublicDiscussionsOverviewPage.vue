<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData, useHead } from 'nuxt/app'
import { formatDiscussionDate } from '../../public-discussions-view'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionActCard from '../components/PublicDiscussionActCard.vue'
import PublicDiscussionRichText from '../components/PublicDiscussionRichText.vue'
import PublicDiscussionsNav from '../components/PublicDiscussionsNav.vue'

const client = usePublicDiscussionsClient()
const activeTopicForms = {
  one: 'активна тема',
  few: 'активні теми',
  many: 'активних тем',
} as const
const publishedTopicForms = {
  one: 'опублікована тема',
  few: 'опубліковані теми',
  many: 'опублікованих тем',
} as const
const openNowForms = {
  one: 'відкрита зараз',
  few: 'відкриті зараз',
  many: 'відкритих зараз',
} as const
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
const { data, error, pending } = await useAsyncData(
  'public-discussions-overview',
  () => client.overview({}),
)

useHead({
  title: 'Громадські обговорення · DOSVIT',
  meta: [
    {
      name: 'description',
      content:
        'Проєкти рішень, пропозиції мешканців і відкриті зустрічі громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page dv-stack discussion-overview">
    <header class="dv-masthead discussion-overview__hero">
      <div class="dv-masthead__copy discussion-overview__hero-copy">
        <p class="dv-masthead__eyebrow">Ваш голос формує громаду</p>
        <h1 class="dv-masthead__title">Громадські<br />обговорення</h1>
        <span class="dv-masthead__lead">
          Читайте пропозиції, залишайте аргументовані коментарі та приходьте
          на відкриті зустрічі.
        </span>
        <PublicDiscussionsNav />
      </div>
      <div class="discussion-overview__signal" aria-hidden="true">
        <span>ДІАЛОГ</span>
        <strong>{{ data?.statistics.openActs ?? '—' }}</strong>
        <small>
          {{
            ukrainianPlural(
              data?.statistics.openActs ?? 0,
              activeTopicForms,
            )
          }}
        </small>
      </div>
    </header>

    <p v-if="pending" class="dv-state">
      Завантажуємо простір участі…
    </p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Розділ тимчасово недоступний</h2>
      <p class="dv-empty__text">Спробуйте відкрити сторінку пізніше.</p>
    </section>

    <template v-else-if="data">
      <section class="discussion-overview__stats" aria-label="Статистика участі">
        <article>
          <strong>{{ data.statistics.publicActs }}</strong>
          <span>
            {{
              ukrainianPlural(
                data.statistics.publicActs,
                publishedTopicForms,
              )
            }}
          </span>
        </article>
        <article>
          <strong>{{ data.statistics.openActs }}</strong>
          <span>
            {{ ukrainianPlural(data.statistics.openActs, openNowForms) }}
          </span>
        </article>
        <article>
          <strong>{{ data.statistics.participants }}</strong>
          <span>
            {{
              ukrainianPlural(data.statistics.participants, participantForms)
            }}
          </span>
        </article>
        <article>
          <strong>{{ data.statistics.visibleComments }}</strong>
          <span>
            {{
              ukrainianPlural(data.statistics.visibleComments, commentForms)
            }}
          </span>
        </article>
      </section>

      <section class="discussion-overview__about">
        <div>
          <p>Як це працює</p>
          <h2>Від ідеї<br />до спільного рішення</h2>
        </div>
        <PublicDiscussionRichText :html="data.aboutHtml" />
      </section>

      <section class="discussion-overview__latest">
        <header>
          <div>
            <p>Актуальні матеріали</p>
            <h2>Долучіться до обговорення</h2>
          </div>
          <NuxtLink to="/public-discussions/list">
            Усі обговорення
            <Icon name="lucide:arrow-right" aria-hidden="true" />
          </NuxtLink>
        </header>
        <div v-if="data.latestActs.length" class="discussion-overview__cards">
          <PublicDiscussionActCard
            v-for="act in data.latestActs"
            :key="act.id"
            :act="act"
          />
        </div>
        <p v-else class="dv-empty">
          Опублікованих обговорень поки немає.
        </p>
      </section>

      <section class="discussion-overview__meetings">
        <header>
          <p>Жива участь</p>
          <h2>Найближчі зустрічі</h2>
        </header>
        <div v-if="data.upcomingConsultations.length" class="meeting-list">
          <NuxtLink
            v-for="meeting in data.upcomingConsultations"
            :key="meeting.id"
            :to="meeting.publicPath"
          >
            <time :datetime="meeting.startsAt">
              {{ formatDiscussionDate(meeting.startsAt) }}
            </time>
            <strong>{{ meeting.title }}</strong>
            <span>{{ meeting.addressLabel }}</span>
            <b aria-hidden="true"><Icon name="lucide:arrow-up-right" /></b>
          </NuxtLink>
        </div>
        <p v-else class="dv-empty">
          Найближчих зустрічей ще не заплановано.
        </p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.discussion-overview {
  --ink: var(--dv-text);
  --accent: var(--dv-text);
  color: var(--dv-text);
}

.discussion-overview__hero {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(16rem, 0.6fr);
  min-height: 34rem;
  overflow: hidden;
  border-radius: 1.6rem;
  background: var(--dv-surface-sunken);
}

.discussion-overview__hero-copy {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  flex-direction: column;
  gap: var(--dv-space-6);
  padding: var(--dv-section-gap);
}

.discussion-overview__hero-copy > p,
.discussion-overview__about > div > p,
.discussion-overview__latest header p,
.discussion-overview__meetings header p {
  margin: 0;
  color: var(--accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.discussion-overview h1 {
  margin: 0;
  color: var(--ink);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.discussion-overview__hero-copy > span {
  max-width: 38rem;
  color: var(--dv-text-subtle);
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-normal);
}

.discussion-overview__signal {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  color: var(--dv-text-inverse);
  background: radial-gradient(circle at 75% 15%, color-mix(in oklab, var(--dv-text-inverse) 15%, transparent) 0 1rem, transparent 1.1rem),
    repeating-radial-gradient(circle at 50% 55%, transparent 0 2rem, color-mix(in oklab, var(--dv-text-inverse) 8%, transparent) 2.1rem 2.2rem),
    var(--dv-surface-inverse);
  border-radius: var(--dv-radius-md);
}

.discussion-overview__signal span {
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
}

.discussion-overview__signal strong {
  font-size: var(--dv-title-page);
  line-height: var(--dv-leading-tight);
}

.discussion-overview__stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  overflow: hidden;
  border-radius: 1.2rem;
  background: var(--dv-surface-muted);
}

.discussion-overview__stats article {
  display: grid;
  gap: var(--dv-space-1);
  padding: clamp(1.2rem, 3vw, 2.4rem);
  background: var(--dv-surface);
  border-radius: var(--dv-radius-md);
}

.discussion-overview__stats strong {
  color: var(--ink);
  font-size: var(--dv-title-page);
}

.discussion-overview__stats span {
  color: var(--dv-text-muted);
}

.discussion-overview__about {
  display: grid;
  grid-template-columns: minmax(15rem, 0.75fr) minmax(0, 1.25fr);
  gap: clamp(2rem, 7vw, 7rem);
  padding: var(--dv-section-gap);
  border-radius: 1.4rem;
  background: var(--dv-warning-soft);
}

.discussion-overview h2 {
  margin: var(--dv-space-2) 0 0;
  color: var(--ink);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.discussion-overview__latest,
.discussion-overview__meetings {
  display: grid;
  gap: var(--dv-space-8);
}

.discussion-overview__latest > header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.discussion-overview__latest > header > a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.discussion-overview__cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--dv-space-4);
}

.meeting-list {
  display: grid;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.meeting-list a {
  display: grid;
  grid-template-columns: 12rem minmax(0, 1fr) minmax(12rem, 0.7fr) auto;
  gap: var(--dv-space-6);
  align-items: center;
  padding: var(--dv-space-6) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  color: var(--dv-text);
  text-decoration: none;
}

.meeting-list a:hover strong,
.meeting-list a:hover b {
  color: var(--accent);
}

.meeting-list time,
.meeting-list span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

@media (max-width: 64rem) {
  .discussion-overview__hero {
    grid-template-columns: 1fr;
  }

  .discussion-overview__signal {
    min-height: 15rem;
  }

  .discussion-overview__cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .discussion-overview__stats {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 42rem) {
  .discussion-overview__about,
  .discussion-overview__cards,
  .discussion-overview__stats {
    grid-template-columns: 1fr;
  }

  .discussion-overview__latest > header {
    align-items: flex-start;
    flex-direction: column;
  }

  .meeting-list a {
    grid-template-columns: 1fr auto;
  }

  .meeting-list strong,
  .meeting-list span {
    grid-column: 1;
  }

  .meeting-list b {
    grid-column: 2;
    grid-row: 1 / span 3;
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
