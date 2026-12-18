<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { createError, useAsyncData, useHead, useRoute } from 'nuxt/app'

import { useStaticPagesClient } from '../../use-static-pages-client'

const route = useRoute()
const groupSlug = String(route.params.groupSlug ?? '')
const client = useStaticPagesClient()
const { data: group, error } = await useAsyncData(
  `static-pages-group:${groupSlug}`,
  () => client.listGroup({ slug: groupSlug }),
)

if (!group.value) {
  throw createError({
    statusCode: 404,
    message: 'Розділ корисної інформації не знайдено',
    cause: error.value,
  })
}
const publicGroup = group.value
const materialForms = {
  one: 'матеріал',
  few: 'матеріали',
  many: 'матеріалів',
} as const

useHead({
  title: `${publicGroup.title} · Корисна інформація · DOSVIT`,
})
</script>

<template>
  <main class="dv-page">
    <nav class="dv-breadcrumbs" aria-label="Навігація">
      <NuxtLink to="/useful-info">
        <Icon name="lucide:arrow-left" aria-hidden="true" />
        Повернутися до списку
      </NuxtLink>
    </nav>

    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Корисна інформація</p>
        <h1 class="dv-page-header__title">{{ publicGroup.title }}</h1>
      </div>
      <span class="dv-page-header__aside useful-count">
        {{ publicGroup.pages.length }}
        {{ ukrainianPlural(publicGroup.pages.length, materialForms) }}
      </span>
    </header>

    <ol class="dv-list">
      <li v-for="(page, index) in publicGroup.pages" :key="page.id">
        <NuxtLink class="dv-list__row" :to="`/useful-info/${page.slug}`">
          <span class="useful-row">
            <span class="useful-row__index" aria-hidden="true">
              {{ String(index + 1).padStart(2, '0') }}
            </span>
            <strong>{{ page.title }}</strong>
          </span>
          <Icon name="lucide:arrow-up-right" aria-hidden="true" />
        </NuxtLink>
      </li>
    </ol>
  </main>
</template>

<style scoped>
.useful-count {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.useful-row {
  display: flex;
  gap: var(--dv-space-4);
  align-items: baseline;
  min-width: 0;
}

.useful-row__index {
  color: var(--dv-accent);
  font-size: var(--dv-text-sm);
  font-weight: var(--dv-weight-bold);
  font-variant-numeric: tabular-nums;
}
</style>
