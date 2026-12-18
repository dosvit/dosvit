<script setup lang="ts">
import type { AppealSummary } from '@dosvit/contracts/appeals'

import { appealTypeLabels, formatAppealDate } from '../../appeals-view'
import AppealStatusBadge from './AppealStatusBadge.vue'

defineProps<{ appeal: AppealSummary }>()
</script>

<template>
  <article
    class="dv-card has-rail appeal-card"
    :style="{ '--dv-card-rail': appeal.topic.color ?? 'var(--dv-accent)' }"
  >
    <div class="dv-card__body appeal-card__content">
      <header>
        <span>{{ appealTypeLabels[appeal.type] }}</span>
        <time :datetime="appeal.createdAt">{{ formatAppealDate(appeal.createdAt) }}</time>
      </header>
      <NuxtLink class="dv-card__cover" :to="appeal.publicPath">
        <small>{{ appeal.number }}</small>
        <h2>{{ appeal.topic.label }}</h2>
        <p>{{ appeal.bodyExcerpt }}</p>
      </NuxtLink>
    </div>
    <footer class="dv-card__footer appeal-card__footer">
      <AppealStatusBadge
        :behavior="appeal.status.behavior"
        :label="appeal.status.label"
      />
      <span v-if="appeal.responsible">{{ appeal.responsible.title }}</span>
      <span v-else>Виконавця ще не призначено</span>
    </footer>
  </article>
</template>

<style scoped>
.appeal-card {
  transition: transform var(--dv-duration-base) var(--dv-ease), box-shadow var(--dv-duration-base) var(--dv-ease);
}

.appeal-card:hover {
  transform: translateY(-3px);
  box-shadow: var(--dv-shadow-md);
}

.appeal-card__content {
  grid-template-rows: auto 1fr;
  gap: var(--dv-space-2);
}

.appeal-card header,
.appeal-card__footer {
  display: flex;
  justify-content: space-between;
  gap: var(--dv-space-3);
  /* Grid and flex children default to min-width:auto, so the responsible
     party's name — one long unbroken line — widened the whole card past its
     grid track instead of truncating inside it. */
  min-width: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.appeal-card header span {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.appeal-card a small {
  display: block;
  margin-top: var(--dv-space-6);
  color: var(--dv-text-muted);
  font-family: ui-monospace, monospace;
}

.appeal-card h2 {
  margin: var(--dv-space-1) 0 var(--dv-space-2);
  color: var(--dv-text);
  font-size: var(--dv-text-xl);
  line-height: var(--dv-leading-tight);
}

.appeal-card p {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  color: var(--dv-text-subtle);
  line-height: var(--dv-leading-normal);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.appeal-card__footer {
  align-items: center;
  flex-wrap: nowrap;
}

.appeal-card__footer > :first-child {
  flex: none;
}

.appeal-card__footer > span:last-child {
  overflow: hidden;
  min-width: 0;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
