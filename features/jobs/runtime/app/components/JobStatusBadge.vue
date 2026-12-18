<script setup lang="ts">
import type {
  JobApplicationStatus,
  JobVacancyState,
} from '@dosvit/contracts/jobs'
import { computed } from 'vue'
import {
  jobApplicationStatusLabels,
  jobVacancyStateLabels,
} from '../../jobs-view'

const props = defineProps<
  | { readonly kind: 'vacancy'; readonly value: JobVacancyState }
  | { readonly kind: 'application'; readonly value: JobApplicationStatus }
>()

const label = computed(() =>
  props.kind === 'vacancy'
    ? jobVacancyStateLabels[props.value]
    : jobApplicationStatusLabels[props.value],
)
</script>

<template>
  <span class="job-status" :data-kind="kind" :data-state="value">{{ label }}</span>
</template>

<style scoped>
.job-status {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: var(--dv-space-1) var(--dv-space-2);
  color: var(--ui-text, var(--dv-text));
  background: var(--ui-bg-elevated, var(--dv-surface-sunken));
  border-radius: 999px;
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  white-space: nowrap;
}

.job-status[data-state='published'],
.job-status[data-state='participation'],
.job-status[data-state='winner'] {
  color: var(--dv-text);
  background: var(--dv-success-soft);
}

.job-status[data-state='new'],
.job-status[data-state='in-work'] {
  color: var(--dv-text);
  background: var(--dv-warning-soft);
}

.job-status[data-state='archived'],
.job-status[data-state='rejected'] {
  color: var(--dv-text);
  background: var(--dv-accent-soft);
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
