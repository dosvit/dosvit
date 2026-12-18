<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { createError, useAsyncData, useHead } from 'nuxt/app'
import { ref } from 'vue'
import { useCommunityStructureClient } from '../../use-community-structure-client'
import CommunityStructureTree from '../components/CommunityStructureTree.vue'

const client = useCommunityStructureClient()
const recordForms = {
  one: 'запис',
  few: 'записи',
  many: 'записів',
} as const
const searchDraft = ref('')
const search = ref('')
const {
  data: result,
  error,
  pending,
  refresh,
} = await useAsyncData('community-structure-public-tree', () =>
  client.tree(search.value ? { search: search.value } : {}),
)

if (!result.value) {
  throw createError({
    statusCode: 503,
    message: 'Структура громади тимчасово недоступна',
    cause: error.value,
  })
}

function applySearch(): void {
  search.value = searchDraft.value.trim()
  void refresh()
}

useHead({
  title: 'Структура громади · DOSVIT',
  meta: [
    {
      name: 'description',
      content: 'Посадові особи та структурні підрозділи громади.',
    },
  ],
})
</script>

<template>
  <main class="dv-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Довідник громади</p>
        <h1 class="dv-page-header__title">Структура громади</h1>
      </div>
      <span class="dv-page-header__aside structure-count">
        {{ result?.total ?? 0 }}
        {{ ukrainianPlural(result?.total ?? 0, recordForms) }}
      </span>
    </header>

    <form class="dv-filter-bar" @submit.prevent="applySearch">
      <label class="dv-field dv-filter-bar__search" for="community-structure-search">
        <span class="dv-label">Пошук у структурі</span>
        <input
          id="community-structure-search"
          v-model="searchDraft"
          class="dv-input"
          type="search"
          maxlength="200"
          placeholder="Прізвище, підрозділ або посада"
        />
      </label>
      <div class="dv-filter-bar__actions">
        <button class="dv-btn is-primary" type="submit">Знайти</button>
      </div>
    </form>

    <p v-if="pending" class="dv-state" aria-live="polite">
      Оновлюємо структуру…
    </p>

    <section
      v-else-if="result?.roots.length"
      aria-label="Ієрархія громади"
    >
      <CommunityStructureTree :nodes="result.roots" />
    </section>

    <section v-else class="dv-empty">
      <span class="dv-empty__icon" aria-hidden="true">
        <Icon name="lucide:search" />
      </span>
      <h2 class="dv-empty__title">Нічого не знайдено</h2>
      <p class="dv-empty__text">
        Спробуйте коротший запит або перевірте написання.
      </p>
    </section>
  </main>
</template>

<style scoped>
.structure-count {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}
</style>
