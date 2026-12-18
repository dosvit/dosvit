<script setup lang="ts">
import type { AppealStatusBehavior } from '@dosvit/contracts/appeals'

import { appealBehaviorLabels } from '../../appeals-view'

defineProps<{
  behavior: AppealStatusBehavior
  label?: string
}>()
</script>

<template>
  <span class="appeal-status" :data-behavior="behavior">
    {{ label ?? appealBehaviorLabels[behavior] }}
  </span>
</template>

<style scoped>
.appeal-status {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: var(--dv-space-1) var(--dv-space-2);
  border-radius: 999px;
  color: var(--dv-text);
  background: var(--dv-warning-soft);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  line-height: var(--dv-leading-tight);
}

.appeal-status[data-behavior='in-review'],
.appeal-status[data-behavior='action-required'] {
  color: var(--dv-text);
  background: var(--dv-info-soft);
}

.appeal-status[data-behavior='resolved'] {
  color: var(--dv-text);
  background: var(--dv-success-soft);
}

.appeal-status[data-behavior='rejected'],
.appeal-status[data-behavior='legacy-other'] {
  color: var(--dv-text-subtle);
  background: var(--dv-surface-sunken);
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
