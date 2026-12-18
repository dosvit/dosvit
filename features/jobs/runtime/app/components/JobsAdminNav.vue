<template>
  <nav class="jobs-admin-nav" aria-label="Керування вакансіями">
    <NuxtLink to="/jobs">Вакансії</NuxtLink>
    <NuxtLink to="/jobs/applications">Заявки</NuxtLink>
    <NuxtLink to="/jobs/categories">Категорії</NuxtLink>
    <NuxtLink to="/jobs/settings">Налаштування</NuxtLink>
    <NuxtLink to="/jobs/statistics">Статистика</NuxtLink>
  </nav>
</template>

<style scoped>
.jobs-admin-nav {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
  align-items: center;
  margin-bottom: var(--dv-space-4);
}

.jobs-admin-nav a {
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text-muted);
  border-radius: 0.4rem;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.jobs-admin-nav a:hover,
.jobs-admin-nav a.router-link-exact-active {
  color: var(--ui-text);
  background: var(--ui-bg-elevated);
}

@media (max-width: 760px) {
  .jobs-admin-nav {
    flex-wrap: nowrap;
    overflow-x: auto;
  }

  .jobs-admin-nav a {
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
