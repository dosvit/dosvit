<script setup lang="ts">
export type ProfileMetric = {
  readonly label: string
  readonly value: string
  readonly note?: string | null
}

defineProps<{
  readonly metrics: readonly ProfileMetric[]
}>()
</script>

<template>
  <dl class="profile-metrics">
    <div v-for="metric in metrics" :key="metric.label">
      <dt>{{ metric.label }}</dt>
      <dd>{{ metric.value }}</dd>
      <small v-if="metric.note">{{ metric.note }}</small>
    </div>
  </dl>
</template>

<style scoped>
/* Cells carried their own right/bottom rules, so an odd number of facts left
   a torn corner where the missing cell should have been. */
.profile-metrics {
  display: grid;
  gap: var(--dv-space-3);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  margin: 0;
}

.profile-metrics > div {
  min-width: 0;
  padding: var(--dv-space-5);
  background: var(--dv-surface);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}

.profile-metrics dt {
  margin-bottom: var(--dv-space-2);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  line-height: var(--dv-leading-snug);
  text-transform: uppercase;
}

.profile-metrics dd {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--dv-text);
  font-size: var(--dv-title-section);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}

.profile-metrics small {
  display: block;
  margin-top: var(--dv-space-2);
  color: var(--dv-text-muted);
  line-height: var(--dv-leading-snug);
}

@media (max-width: 560px) {
  .profile-metrics {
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
