<script setup lang="ts">
import type { PublicDiscussionActCard } from '@dosvit/contracts/public-discussions'

import {
  formatDiscussionDate,
  lifecycleLabels,
} from '../../public-discussions-view'

defineProps<{ readonly act: PublicDiscussionActCard }>()
</script>

<template>
  <article class="dv-card act-card">
    <div class="dv-card__body act-card__main">
      <div class="dv-meta act-card__meta">
        <span
          class="act-card__status"
          :class="`act-card__status--${act.lifecycle}`"
        >
          {{ lifecycleLabels[act.lifecycle] }}
        </span>
        <span>{{ act.type.name }}</span>
      </div>
      <h3>
        <NuxtLink class="dv-card__cover" :to="act.publicPath">{{ act.title }}</NuxtLink>
      </h3>
      <div class="act-card__dates">
        <span>Від {{ formatDiscussionDate(act.opensAt) }}</span>
        <span>До {{ formatDiscussionDate(act.closesAt) }}</span>
      </div>
    </div>
    <div class="dv-card__footer act-card__footer">
      <div class="dv-tag-list act-card__tags">
        <span
          v-for="tag in act.tags.slice(0, 3)"
          :key="tag.id"
          :style="tag.color ? { '--tag-color': tag.color } : undefined"
        >
          {{ tag.name }}
        </span>
      </div>
      <span aria-label="Кількість коментарів">
        <Icon name="lucide:message-circle" aria-hidden="true" />
        {{ act.commentsCount }}
      </span>
    </div>
  </article>
</template>

<style scoped>
.act-card__main {
  gap: var(--dv-space-4);
  grid-template-rows: auto 1fr auto;
}

.act-card__meta,
.act-card__footer,
.act-card__dates {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--dv-space-3);
  min-width: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.act-card__status {
  padding: var(--dv-space-1) var(--dv-space-3);
  border-radius: 999px;
  color: var(--dv-text);
  background: var(--dv-warning-soft);
  font-weight: var(--dv-weight-bold);
}





.act-card h3 {
  margin: 0;
  font-size: var(--dv-title-section);
  line-height: var(--dv-leading-tight);
}

.act-card h3 a {
  color: var(--dv-text);
  text-decoration: none;
}

.act-card h3 a:hover {
  color: var(--dv-accent);
}

.act-card__dates {
  align-items: flex-start;
  flex-direction: column;
}

.act-card__footer {
  align-self: end;
}



.act-card__tags span {
  padding: var(--dv-space-1) var(--dv-space-2);
  border-left: 3px solid var(--tag-color, var(--dv-accent));
  background: var(--dv-info-soft);
  border-radius: var(--dv-radius-sm);
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
