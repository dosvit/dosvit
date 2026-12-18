<script setup lang="ts">
import type { appealPolicyContentSchema } from '@dosvit/contracts/appeals'
import type { z } from 'zod'

import { formatAppealDate } from '../../appeals-view'
import AppealRichText from './AppealRichText.vue'
import AppealsPublicNav from './AppealsPublicNav.vue'

defineProps<{
  eyebrow: string
  title: string
  introduction: string
  policy: z.infer<typeof appealPolicyContentSchema> | null
  pending: boolean
  failed: boolean
}>()

defineEmits<{ retry: [] }>()
</script>

<template>
  <main class="appeals-policy">
    <AppealsPublicNav />
    <header>
      <p>{{ eyebrow }}</p>
      <h1>{{ title }}</h1>
      <span>{{ introduction }}</span>
    </header>
    <p v-if="pending" class="dv-state" aria-live="polite">Завантажуємо документ…</p>
    <section v-else-if="failed || !policy" class="dv-empty" role="alert">
      <h2 class="dv-empty__title">Документ не завантажено</h2>
      <button class="dv-btn" type="button" @click="$emit('retry')">Повторити</button>
    </section>
    <article v-else>
      <aside>
        <span>Версія</span><strong>{{ policy.version }}</strong>
        <span>Чинна від</span><time :datetime="policy.effectiveAt">{{ formatAppealDate(policy.effectiveAt) }}</time>
      </aside>
      <AppealRichText :html="policy.contentHtml" />
    </article>
  </main>
</template>

<style scoped>
.appeals-policy {
  display: grid;
  gap: var(--dv-space-8);
  width: min(100% - (2 * var(--dv-gutter)), var(--dv-content-width));
  margin: 0 auto;
  padding: var(--dv-space-5) 0 var(--dv-space-20);
  color: var(--dv-text);
}

.appeals-policy > header {
  max-width: 62rem;
  padding: var(--dv-section-gap) 0 2rem;
}

.appeals-policy > header p {
  margin: 0;
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.appeals-policy h1 {
  margin: var(--dv-space-3) 0 var(--dv-space-5);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.appeals-policy > header span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-lg);
  line-height: var(--dv-leading-normal);
}

.appeals-policy > article {
  display: grid;
  grid-template-columns: minmax(10rem, 0.4fr) minmax(0, 1.6fr);
  gap: clamp(2rem, 7vw, 7rem);
  padding-top: var(--dv-space-8);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.appeals-policy aside {
  display: grid;
  gap: var(--dv-space-1);
  align-self: start;
}

.appeals-policy aside span {
  margin-top: var(--dv-space-3);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  text-transform: uppercase;
}

@media (max-width: 42rem) {
  .appeals-policy > article {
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
