<script setup lang="ts">
defineProps<{ readonly surveyId?: string | null }>()
</script>

<template>
  <nav class="survey-admin-nav" aria-label="Керування опитуваннями">
    <NuxtLink to="/survey">Опитування</NuxtLink>
    <NuxtLink to="/survey/about">Про розділ</NuxtLink>
    <NuxtLink to="/survey/categories">Категорії</NuxtLink>
    <template v-if="surveyId">
      <span aria-hidden="true" />
      <NuxtLink :to="`/survey/${surveyId}`">Редактор</NuxtLink>
      <NuxtLink :to="`/survey/${surveyId}/results`">Результати</NuxtLink>
      <NuxtLink :to="`/survey/${surveyId}/submissions`">Учасники</NuxtLink>
      <NuxtLink :to="`/survey/${surveyId}/comments`">Коментарі</NuxtLink>
    </template>
  </nav>
</template>

<style scoped>
.survey-admin-nav {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
  align-items: center;
  margin-bottom: var(--dv-space-4);
}

.survey-admin-nav a {
  padding: var(--dv-space-2) var(--dv-space-3);
  color: var(--dv-text-muted);
  border-radius: 0.4rem;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.survey-admin-nav a:hover,
.survey-admin-nav a.router-link-exact-active {
  color: var(--ui-text);
  background: var(--ui-bg-elevated);
}

.survey-admin-nav span {
  width: 1px;
  height: 1.5rem;
  margin: 0 var(--dv-space-1);
  background: var(--ui-border);
}

@media (max-width: 640px) {
  .survey-admin-nav {
    flex-wrap: nowrap;
    overflow-x: auto;
  }

  .survey-admin-nav a {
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
