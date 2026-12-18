<template>
  <nav class="appeals-admin-nav" aria-label="Керування зверненнями">
    <NuxtLink to="/appeals">Панель</NuxtLink>
    <NuxtLink to="/appeals/list">Усі звернення</NuxtLink>
    <NuxtLink to="/appeals/new">Зареєструвати</NuxtLink>
    <NuxtLink to="/appeals/topics">Довідники</NuxtLink>
    <NuxtLink to="/appeals/workflow">Маршрут</NuxtLink>
    <NuxtLink to="/appeals/settings">Налаштування</NuxtLink>
  </nav>
</template>

<style scoped>
.appeals-admin-nav {
  display: flex;
  gap: var(--dv-space-1);
  flex-wrap: wrap;
  padding: var(--dv-space-1);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
  border-radius: var(--dv-radius-sm);
}

.appeals-admin-nav a {
  flex: 0 0 auto;
  padding: var(--dv-space-3) var(--dv-space-3);
  border-radius: 0.18rem;
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.appeals-admin-nav a:hover,
.appeals-admin-nav a.router-link-exact-active {
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
}

/* Headings inside a record sit at the card scale, not the section scale they
   would otherwise inherit from the document defaults. Zero-specificity so any
   explicit rule above still wins. */
:where(article, li) :where(h2, h3) {
  font-size: var(--dv-title-card);
  line-height: var(--dv-leading-snug);
}
</style>
