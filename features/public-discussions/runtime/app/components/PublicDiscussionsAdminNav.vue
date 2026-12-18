<template>
  <nav class="admin-discussion-nav" aria-label="Керування обговореннями">
    <NuxtLink to="/public-discussions">Матеріали</NuxtLink>
    <NuxtLink to="/public-discussions/moderation">Модерація</NuxtLink>
    <NuxtLink to="/public-discussions/dictionaries">Довідники</NuxtLink>
    <NuxtLink to="/public-discussions/settings">Про розділ</NuxtLink>
  </nav>
</template>

<style scoped>
.admin-discussion-nav {
  display: flex;
  gap: var(--dv-space-6);
  overflow-x: auto;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.admin-discussion-nav a {
  padding: var(--dv-space-4) 0;
  border-bottom: var(--dv-space-1) solid transparent;
  color: var(--dv-text-muted);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
  white-space: nowrap;
}

.admin-discussion-nav a:hover,
.admin-discussion-nav a.router-link-exact-active {
  color: var(--dv-text);
  border-bottom-color: var(--dv-accent);
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
