<script setup lang="ts">
import { useAsyncData } from 'nuxt/app'

import { useDocumentsClient } from '../../use-documents-client'

const client = useDocumentsClient()
const {
  data: statistics,
  error,
  pending,
} = await useAsyncData('documents-admin-statistics', () =>
  client.admin.statistics({}),
)
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy statistics-page">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Документи / статистика</p>
        <h1 class="dv-page-header__title">Стан фонду</h1>
        <span class="dv-page-header__lead">Кількість документів за життєвим циклом і довідниками.</span>
      </div>
      <UButton to="/documents" color="neutral" variant="soft">Документи</UButton>
    </header>
    <UAlert v-if="error" color="error" title="Статистика недоступна" />
    <p v-else-if="pending" aria-live="polite">Обчислюємо показники…</p>
    <template v-else-if="statistics">
      <section class="statistics-page__totals" aria-label="Загальні показники">
        <UCard><small>Усього</small><strong>{{ statistics.total }}</strong></UCard>
        <UCard><small>Чернетки</small><strong>{{ statistics.draft }}</strong></UCard>
        <UCard><small>Опубліковано</small><strong>{{ statistics.published }}</strong></UCard>
        <UCard><small>Архівовано</small><strong>{{ statistics.archived }}</strong></UCard>
      </section>
      <section
        v-for="group in [
          { key: 'types', title: 'За типами', rows: statistics.types },
          { key: 'statuses', title: 'За бізнес-статусами', rows: statistics.businessStatuses },
          { key: 'categories', title: 'За категоріями', rows: statistics.categories },
        ]"
        :key="group.key"
      >
        <UCard>
          <template #header><h2>{{ group.title }}</h2></template>
          <div class="dv-table-scroll table-scroll">
            <table>
              <thead><tr><th>Значення</th><th>Усього</th><th>Опубліковано</th></tr></thead>
              <tbody>
                <tr v-for="row in group.rows" :key="row.id">
                  <td>{{ row.title }}</td><td>{{ row.total }}</td><td>{{ row.published }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </UCard>
      </section>
    </template>
  </main>
</template>

<style scoped>
header { display: flex; gap: var(--dv-space-5); align-items: end; justify-content: space-between; }
header p, header h1, h2 { margin: 0; }
header span, small { color: var(--ui-text-muted); }
.statistics-page__totals { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--dv-space-4); }
.statistics-page__totals small, .statistics-page__totals strong { display: block; }
.statistics-page__totals strong { margin-top: var(--dv-space-2); font-size: 2rem; }
.table-scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: var(--dv-space-2); text-align: left; border-bottom: var(--dv-border-width) solid var(--ui-border); }
@media (max-width: 720px) { header { align-items: stretch; flex-direction: column; } .statistics-page__totals { grid-template-columns: repeat(2, 1fr); } }
</style>
