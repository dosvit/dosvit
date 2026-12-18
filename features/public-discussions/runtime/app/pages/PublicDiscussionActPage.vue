<script setup lang="ts">
import type { PublicDiscussionCommentTarget } from '@dosvit/contracts/public-discussions'
import { useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  discussionReferenceLabel,
  formatDiscussionDate,
  lifecycleLabels,
} from '../../public-discussions-view'
import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionReactionBar from '../components/PublicDiscussionReactionBar.vue'
import PublicDiscussionRichText from '../components/PublicDiscussionRichText.vue'
import PublicDiscussionsNav from '../components/PublicDiscussionsNav.vue'
import PublicDiscussionThread from '../components/PublicDiscussionThread.vue'

const route = useRoute()
const client = usePublicDiscussionsClient()
const id = String(route.params.id)
const {
  data: act,
  error,
  pending,
} = await useAsyncData(`public-discussion-act-${id}`, () =>
  client.acts.get({ id }),
)
const selectedTarget = ref<PublicDiscussionCommentTarget>({ kind: 'act', id })
const selectedTargetTitle = computed(() => {
  if (selectedTarget.value.kind === 'act') return 'Загальне обговорення'
  return (
    act.value?.sections.find(
      (section) => section.id === selectedTarget.value.id,
    )?.title ?? 'Обговорення розділу'
  )
})

const referencePath = (
  reference: NonNullable<typeof act.value>['author'],
): string =>
  reference.kind === 'community-structure-unit'
    ? reference.publicPath
    : reference.enterprise.publicPath

useHead(() => ({
  title: act.value
    ? `${act.value.title} · Громадські обговорення`
    : 'Обговорення · DOSVIT',
}))
</script>

<template>
  <main class="act-detail">
    <PublicDiscussionsNav />
    <p v-if="pending" class="dv-state">Завантажуємо матеріал…</p>
    <section v-else-if="error || !act" class="dv-state" role="alert">
      <h1>Матеріал не знайдено</h1>
      <p>Його могли приховати, архівувати або вимкнути для цієї громади.</p>
      <NuxtLink to="/public-discussions/list">До всіх обговорень</NuxtLink>
    </section>

    <template v-else>
      <header class="dv-masthead act-detail__hero">
        <div class="dv-masthead__copy act-detail__eyebrow">
          <span :class="`status--${act.lifecycle}`">{{ lifecycleLabels[act.lifecycle] }}</span>
          <span>{{ act.type.name }}</span>
          <span v-if="act.legacyId">№ {{ act.legacyId }}</span>
        </div>
        <h1 class="dv-masthead__title">{{ act.title }}</h1>
        <div class="act-detail__timeline">
          <div><span class="dv-masthead__lead">Початок</span><strong>{{ formatDiscussionDate(act.opensAt) }}</strong></div>
          <i aria-hidden="true" />
          <div><span>Завершення</span><strong>{{ formatDiscussionDate(act.closesAt) }}</strong></div>
        </div>
        <PublicDiscussionReactionBar
          :target="{ kind: 'act', id: act.id }"
          :reaction="act.reaction"
          :likes-count="act.likesCount"
          :dislikes-count="act.dislikesCount"
          :readonly="act.lifecycle !== 'open'"
        />
      </header>

      <div class="dv-layout act-detail__layout">
        <article class="act-detail__body">
          <section class="act-detail__intro">
            <PublicDiscussionRichText :html="act.introHtml" />
          </section>

          <section
            v-for="(section, index) in act.sections"
            :id="section.anchorKey"
            :key="section.id"
            class="act-detail__section"
          >
            <span>{{ String(index + 1).padStart(2, '0') }}</span>
            <div>
              <h2 v-if="section.title">{{ section.title }}</h2>
              <PublicDiscussionRichText :html="section.contentHtml" />
              <div class="act-detail__section-actions">
                <PublicDiscussionReactionBar
                  compact
                  :target="{ kind: 'section', id: section.id }"
                  :reaction="section.reaction"
                  :likes-count="section.likesCount"
                  :dislikes-count="section.dislikesCount"
                  :readonly="act.lifecycle !== 'open'"
                />
                <button
                  type="button"
                  @click="selectedTarget = { kind: 'section', id: section.id }"
                >
                  Обговорити цей розділ · {{ section.commentsCount }}
                </button>
              </div>
            </div>
          </section>

          <section class="act-detail__conversation">
            <div class="act-detail__conversation-tabs" aria-label="Оберіть гілку коментарів">
              <button
                type="button"
                :aria-pressed="selectedTarget.kind === 'act'"
                @click="selectedTarget = { kind: 'act', id: act.id }"
              >
                Загалом · {{ act.commentsCount }}
              </button>
              <button
                v-for="section in act.sections.filter((item) => item.commentsCount > 0)"
                :key="section.id"
                type="button"
                :aria-pressed="selectedTarget.kind === 'section' && selectedTarget.id === section.id"
                @click="selectedTarget = { kind: 'section', id: section.id }"
              >
                {{ section.title ?? section.anchorKey }} · {{ section.commentsCount }}
              </button>
            </div>
            <PublicDiscussionThread
              :key="`${selectedTarget.kind}-${selectedTarget.id}`"
              :target="selectedTarget"
              :title="selectedTargetTitle"
              :participation-open="act.lifecycle === 'open'"
            />
          </section>
        </article>

        <aside class="act-detail__aside">
          <section>
            <h2>Про матеріал</h2>
            <dl>
              <div><dt>Категорія</dt><dd>{{ act.category.name }}</dd></div>
              <div>
                <dt>Автор</dt>
                <dd><NuxtLink :to="referencePath(act.author)">{{ discussionReferenceLabel(act.author) }}</NuxtLink></dd>
              </div>
              <div>
                <dt>Ініціатор</dt>
                <dd><NuxtLink :to="referencePath(act.initiator)">{{ discussionReferenceLabel(act.initiator) }}</NuxtLink></dd>
              </div>
            </dl>
            <div class="dv-tag-list act-detail__tags">
              <span v-for="tag in act.tags" :key="tag.id"># {{ tag.name }}</span>
            </div>
          </section>

          <section v-if="act.relatedDocuments.length">
            <h2>Пов’язані документи</h2>
            <NuxtLink
              v-for="document in act.relatedDocuments"
              :key="document.id"
              :to="document.publicPath"
              class="act-detail__document"
            >
              <span>{{ document.type.title }}</span>
              <strong>{{ document.title }}</strong>
              <small>{{ document.number ?? 'Без номера' }} · {{ document.publicationDate }}</small>
            </NuxtLink>
          </section>

          <section v-if="act.consultations.length">
            <h2>Зустрічі за темою</h2>
            <NuxtLink
              v-for="meeting in act.consultations"
              :key="meeting.id"
              :to="meeting.publicPath"
              class="act-detail__document"
            >
              <span>{{ formatDiscussionDate(meeting.startsAt) }}</span>
              <strong>{{ meeting.title }}</strong>
            </NuxtLink>
          </section>
        </aside>
      </div>
    </template>
  </main>
</template>

<style scoped>
.act-detail {
  --ink: var(--dv-text);
  display: grid;
  gap: var(--dv-space-10);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin-inline: auto;
  padding-block: var(--dv-page-top) var(--dv-page-bottom);
  color: var(--dv-text);
}

.act-detail__hero {
  display: grid;
  gap: var(--dv-space-6);
  padding: var(--dv-section-gap);
  border-radius: 1.5rem;
  background: linear-gradient(135deg, var(--dv-surface-sunken), var(--dv-warning-soft));
}

.act-detail__eyebrow,
.act-detail__timeline {
  display: flex;
  align-items: center;
  gap: var(--dv-space-3);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.act-detail__eyebrow span:first-child {
  padding: var(--dv-space-2) var(--dv-space-3);
  border-radius: 999px;
  color: var(--dv-text);
  background: var(--dv-warning-soft);
  font-weight: var(--dv-weight-bold);
}



.act-detail h1 {
  max-width: 62rem;
  margin: 0;
  color: var(--ink);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.act-detail__timeline i {
  width: clamp(2rem, 8vw, 8rem);
  height: 1px;
  background: var(--dv-border-strong);
}

.act-detail__timeline div {
  display: grid;
  gap: var(--dv-space-1);
}

.act-detail__timeline span {
  font-size: var(--dv-text-xs);
  text-transform: uppercase;
}

.act-detail__timeline strong {
  color: var(--dv-text);
}



.act-detail__body {
  display: grid;
  gap: var(--dv-space-12);
}

.act-detail__intro {
  font-size: var(--dv-text-lg);
}

.act-detail__section {
  display: grid;
  grid-template-columns: 3rem minmax(0, 1fr);
  gap: var(--dv-space-4);
  scroll-margin-top: var(--dv-space-8);
  padding-top: var(--dv-space-8);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.act-detail__section > span {
  color: var(--dv-accent);
  font-weight: var(--dv-weight-bold);
}

.act-detail__section h2,
.act-detail__aside h2 {
  margin: 0 0 var(--dv-space-4);
  color: var(--ink);
}

.act-detail__section-actions {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--dv-space-4);
  margin-top: var(--dv-space-6);
}

.act-detail__section-actions > button,
.act-detail__conversation-tabs button {
  padding: var(--dv-space-2) 0;
  border: 0;
  color: var(--dv-text);
  background: transparent;
  font: inherit;
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.act-detail__conversation {
  display: grid;
  gap: var(--dv-space-8);
  padding-top: var(--dv-space-8);
  border-top: 4px solid var(--ink);
}

.act-detail__conversation-tabs {
  display: flex;
  gap: var(--dv-space-2);
  overflow-x: auto;
}

.act-detail__conversation-tabs button {
  padding: var(--dv-space-2) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 999px;
  color: var(--dv-text-subtle);
  white-space: nowrap;
}

.act-detail__conversation-tabs button[aria-pressed='true'] {
  border-color: var(--ink);
  color: var(--dv-text-inverse);
  background: var(--ink);
}

.act-detail__aside {
  display: grid;
  gap: var(--dv-space-4);
  position: sticky;
  top: 1rem;
}

.act-detail__aside section {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-5);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: 1rem;
  background: var(--dv-surface);
}

.act-detail__aside dl,
.act-detail__aside dd {
  margin: 0;
}

.act-detail__aside dl > div {
  display: grid;
  gap: var(--dv-space-1);
  padding: var(--dv-space-3) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.act-detail__aside dt {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  text-transform: uppercase;
}

.act-detail__aside a {
  color: var(--dv-text);
  text-decoration: none;
}



.act-detail__tags span,
.act-detail__document > span {
  color: var(--dv-accent);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.act-detail__document {
  display: grid;
  gap: var(--dv-space-1);
  padding-top: var(--dv-space-3);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.act-detail__document small {
  color: var(--dv-text-muted);
}

@media (max-width: 58rem) {


  .act-detail__aside {
    position: static;
  }
}

@media (max-width: 38rem) {
  .act-detail__timeline,
  .act-detail__section-actions {
    align-items: flex-start;
    flex-direction: column;
  }

  .act-detail__timeline i {
    display: none;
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
