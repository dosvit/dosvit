<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { createError, useAsyncData, useHead } from 'nuxt/app'

import { useStaticPagesClient } from '../../use-static-pages-client'

const client = useStaticPagesClient()
const { data: index, error } = await useAsyncData(
  'static-pages-public-index',
  () => client.list({}),
)

if (!index.value) {
  throw createError({
    statusCode: 503,
    message: 'Корисна інформація тимчасово недоступна',
    cause: error.value,
  })
}
const staticPagesIndex = index.value
const sectionCount =
  staticPagesIndex.groups.length + staticPagesIndex.pages.length
const sectionForms = {
  one: 'розділ',
  few: 'розділи',
  many: 'розділів',
} as const

useHead({
  title: 'Корисна інформація · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Офіційні довідкові матеріали громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Довідник громади</p>
        <h1 class="dv-page-header__title">Корисна інформація</h1>
      </div>
      <span class="dv-page-header__aside useful-count">
        {{ sectionCount }} {{ ukrainianPlural(sectionCount, sectionForms) }}
      </span>
    </header>

    <section
      v-if="
        staticPagesIndex.groups.length > 0 || staticPagesIndex.pages.length > 0
      "
      class="dv-grid is-wide"
      aria-label="Розділи корисної інформації"
    >
      <article
        v-for="(group, groupIndex) in staticPagesIndex.groups"
        :key="group.id"
        class="dv-card"
      >
        <div class="dv-card__body">
          <div class="useful-group__heading">
            <span class="useful-group__index" aria-hidden="true">
              {{ String(groupIndex + 1).padStart(2, '0') }}
            </span>
            <NuxtLink
              class="dv-card__title"
              :to="`/useful-info/group/${group.slug}`"
            >
              {{ group.title }}
            </NuxtLink>
          </div>
          <ul class="useful-group__pages">
            <li v-for="page in group.pages" :key="page.id">
              <NuxtLink :to="`/useful-info/${page.slug}`">
                {{ page.title }}
              </NuxtLink>
            </li>
          </ul>
        </div>
      </article>

      <NuxtLink
        v-for="page in staticPagesIndex.pages"
        :key="page.id"
        class="dv-card dv-card-link"
        :to="`/useful-info/${page.slug}`"
      >
        <span class="dv-card__body useful-page__body">
          <strong class="dv-card__title">{{ page.title }}</strong>
          <Icon name="lucide:arrow-up-right" aria-hidden="true" />
        </span>
      </NuxtLink>
    </section>

    <section v-else class="dv-empty">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:info" />
      </span>
      <h2 class="dv-empty__title">Матеріали готуються</h2>
      <p class="dv-empty__text">
        Опубліковані сторінки з’являться в цьому розділі.
      </p>
    </section>
  </main>
</template>

<style scoped>
.useful-count {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.useful-group__heading {
  display: flex;
  gap: var(--dv-space-3);
  align-items: baseline;
}

/* Ordinal marks the group without competing with its title. */
.useful-group__index {
  color: var(--dv-accent);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  font-variant-numeric: tabular-nums;
}

.useful-group__heading a {
  color: inherit;
  text-decoration: none;
}

.useful-group__heading a:hover {
  color: var(--dv-accent);
}

.useful-group__pages {
  display: grid;
  gap: var(--dv-space-2);
  padding: 0;
  margin: 0;
  font-size: var(--dv-text-sm);
  list-style: none;
}

.useful-group__pages a {
  color: var(--dv-text-subtle);
  text-decoration: none;
}

.useful-group__pages a:hover {
  color: var(--dv-accent);
  text-decoration: underline;
}

.useful-page__body {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  justify-content: space-between;
  flex-direction: row;
}

.useful-page__body svg {
  flex: 0 0 auto;
  color: var(--dv-accent);
}
</style>
