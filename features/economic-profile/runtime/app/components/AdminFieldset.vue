<script setup lang="ts">
defineProps<{
  readonly number: string
  readonly title: string
  readonly description?: string
}>()
</script>

<template>
  <fieldset class="admin-fieldset">
    <legend>
      <span>{{ number }}</span>
      <span>
        <strong>{{ title }}</strong>
        <small v-if="description">{{ description }}</small>
      </span>
    </legend>
    <div class="admin-fieldset__content">
      <slot />
    </div>
  </fieldset>
</template>

<style scoped>
.admin-fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.admin-fieldset + .admin-fieldset {
  margin-top: var(--dv-space-8);
  padding-top: var(--dv-space-8);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.admin-fieldset legend {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr);
  gap: var(--dv-space-3);
  width: 100%;
  margin: 0 0 var(--dv-space-5);
  padding: 0;
}

.admin-fieldset legend > span:first-child {
  padding-top: var(--dv-space-1);
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.admin-fieldset legend > span:last-child {
  display: grid;
  gap: var(--dv-space-1);
}

.admin-fieldset legend strong {
  font-size: var(--dv-text-lg);
  letter-spacing: var(--dv-tracking-tight);
}

.admin-fieldset legend small {
  max-width: 78ch;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-regular);
  line-height: var(--dv-leading-normal);
}

.admin-fieldset__content {
  display: grid;
  gap: var(--dv-space-4);
  padding-left: var(--dv-space-10);
}

@media (max-width: 560px) {
  .admin-fieldset__content {
    padding-left: 0;
  }
}
</style>
