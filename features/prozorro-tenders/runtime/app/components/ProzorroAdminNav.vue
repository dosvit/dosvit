<template>
  <nav class="prozorro-admin-nav" aria-label="Керування Prozorro">
    <NuxtLink to="/prozorro-tenders">Стан імпорту</NuxtLink>
    <NuxtLink to="/prozorro-tenders/settings">Налаштування</NuxtLink>
  </nav>
</template>

<style scoped>
.prozorro-admin-nav {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
}

.prozorro-admin-nav a {
  padding: var(--dv-space-3) var(--dv-space-3);
  color: var(--dv-text);
  background: var(--dv-surface-sunken);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
  border-radius: var(--dv-radius-md);
}



/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
