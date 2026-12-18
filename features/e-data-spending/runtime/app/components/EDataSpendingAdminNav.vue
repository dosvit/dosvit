<template>
  <nav class="spending-admin-nav" aria-label="Керування використанням коштів">
    <NuxtLink to="/e-data-spending">Стан і статистика</NuxtLink>
    <NuxtLink to="/e-data-spending/about">Про розділ</NuxtLink>
  </nav>
</template>

<style scoped>
.spending-admin-nav { display: flex; flex-wrap: wrap; gap: var(--dv-space-2); }
.spending-admin-nav a { padding: var(--dv-space-3) var(--dv-space-3); color: var(--dv-text); background: var(--dv-surface-sunken); font-size: var(--dv-text-sm); font-weight: var(--dv-weight-bold); text-decoration: none; border-radius: var(--dv-radius-md); }


/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
