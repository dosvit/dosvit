<script setup lang="ts">
defineProps<{ readonly petitionId?: string | null }>()
</script>

<template>
  <nav class="petitions-admin-nav" aria-label="Керування петиціями">
    <NuxtLink to="/petitions">Петиції</NuxtLink>
    <NuxtLink to="/petitions/settings">Налаштування</NuxtLink>
    <NuxtLink to="/petitions/help">Правила</NuxtLink>
    <NuxtLink to="/petitions/dictionaries">Довідники</NuxtLink>
    <NuxtLink to="/petitions/statistics">Статистика</NuxtLink>
    <NuxtLink to="/petitions/notifications">Сповіщення</NuxtLink>
    <template v-if="petitionId">
      <span aria-hidden="true" />
      <NuxtLink :to="`/petitions/${petitionId}`">Картка</NuxtLink>
      <NuxtLink :to="`/petitions/${petitionId}/signers`">Підписанти</NuxtLink>
    </template>
  </nav>
</template>

<style scoped>
.petitions-admin-nav {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
  align-items: center;
  margin-bottom: var(--dv-space-4);
}

.petitions-admin-nav a {
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text-muted);
  border-radius: 0.4rem;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.petitions-admin-nav a:hover,
.petitions-admin-nav a.router-link-exact-active {
  color: var(--ui-text);
  background: var(--ui-bg-elevated);
}

.petitions-admin-nav span {
  width: 1px;
  height: 1.5rem;
  margin: 0 var(--dv-space-1);
  background: var(--ui-border);
}

@media (max-width: 760px) {
  .petitions-admin-nav {
    flex-wrap: nowrap;
    overflow-x: auto;
  }

  .petitions-admin-nav a {
    flex: none;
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
