<template>
  <nav class="services-admin-nav" aria-label="Керування послугами">
    <NuxtLink to="/services">Перелік послуг</NuxtLink>
    <NuxtLink to="/services/sections">Розділи</NuxtLink>
    <NuxtLink to="/services/about">Про застосунок</NuxtLink>
  </nav>
</template>

<style scoped>
.services-admin-nav {
  display: flex;
  gap: var(--dv-space-1);
  flex-wrap: wrap;
  padding: var(--dv-space-1);
  background: var(--dv-surface-sunken);
  border-radius: var(--dv-radius-sm);
}

.services-admin-nav a {
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text-subtle);
  border-radius: var(--dv-radius-sm);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.services-admin-nav a:hover,
.services-admin-nav a.router-link-exact-active {
  color: var(--dv-text);
  background: var(--dv-surface);
  box-shadow: var(--dv-shadow-md);
}


/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
