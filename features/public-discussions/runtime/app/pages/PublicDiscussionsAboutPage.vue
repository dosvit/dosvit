<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'

import { usePublicDiscussionsClient } from '../../use-public-discussions-client'
import PublicDiscussionRichText from '../components/PublicDiscussionRichText.vue'
import PublicDiscussionsNav from '../components/PublicDiscussionsNav.vue'

const client = usePublicDiscussionsClient()
const { data, error, pending } = await useAsyncData(
  'public-discussions-about',
  () => client.overview({}),
)

useHead({
  title: 'Про громадські обговорення · DOSVIT',
  meta: [
    {
      name: 'description',
      content:
        'Як долучитися до обговорення проєктів рішень та консультацій громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page dv-stack discussion-about">
    <header>
      <p>Відкрита участь</p>
      <h1>Про громадські обговорення</h1>
      <span>
        Правила, формат і можливості участі мешканців у рішеннях громади.
      </span>
      <PublicDiscussionsNav />
    </header>

    <p v-if="pending" class="dv-state">
      Завантажуємо інформацію…
    </p>
    <section v-else-if="error" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Інформація тимчасово недоступна</h2>
      <p class="dv-empty__text">Спробуйте відкрити сторінку пізніше.</p>
    </section>
    <article v-else-if="data" class="dv-card discussion-about__content">
      <PublicDiscussionRichText :html="data.aboutHtml" />
    </article>
  </main>
</template>

<style scoped>
.discussion-about {
  color: var(--dv-text);
}

.discussion-about > header {
  display: grid;
  gap: var(--dv-space-5);
  padding: var(--dv-section-gap);
  border-radius: 1.6rem;
  background: var(--dv-surface-sunken);
}

.discussion-about > header > p {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.discussion-about h1 {
  max-width: 18ch;
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.discussion-about > header > span {
  max-width: 42rem;
  color: var(--dv-text-subtle);
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-normal);
}

.discussion-about__content {
  padding: var(--dv-section-gap);
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
