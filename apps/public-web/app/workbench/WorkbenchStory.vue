<script setup lang="ts">
/*
 * One workbench story: a named component with a short note about what the
 * specimens below are proving. The heading id is what the sidebar links to and
 * what the Playwright containment spec uses to scope its assertions.
 */
defineProps<{
  id: string
  title: string
  note?: string
}>()
</script>

<template>
  <section :id="id" class="wb-story">
    <header class="wb-story__header">
      <h2 class="wb-story__title">{{ title }}</h2>
      <p v-if="note" class="wb-story__note">{{ note }}</p>
    </header>
    <div class="wb-story__body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.wb-story {
  display: flex;
  flex-direction: column;
  gap: var(--dv-space-5);
  padding-top: var(--dv-space-8);
  scroll-margin-top: var(--dv-space-8);
}

.wb-story__header {
  display: flex;
  flex-direction: column;
  gap: var(--dv-space-1);
  padding-bottom: var(--dv-space-3);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.wb-story__title {
  font-size: var(--dv-title-section);
}

.wb-story__note {
  max-width: 68ch;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.wb-story__body {
  display: flex;
  flex-direction: column;
  gap: var(--dv-space-5);
}
</style>
