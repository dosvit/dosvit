<script setup lang="ts">
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { petitionLifecycleLabels } from '../../petitions-view'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionsAdminNav from '../components/PetitionsAdminNav.vue'

const client = usePetitionsClient()
// The report keys lifecycle rows by the raw state; show the admin's labels.
const lifecycleLabel = (key: string, fallback: string): string =>
  (petitionLifecycleLabels as Record<string, string>)[key] ?? fallback
const petitionForms = {
  one: 'петиція',
  few: 'петиції',
  many: 'петицій',
} as const
const uniqueAuthorForms = {
  one: 'унікальний автор',
  few: 'унікальні автори',
  many: 'унікальних авторів',
} as const
const signatureForms = {
  one: 'підпис',
  few: 'підписи',
  many: 'підписів',
} as const
const uniqueSignerForms = {
  one: 'унікальний підписант',
  few: 'унікальні підписанти',
  many: 'унікальних підписантів',
} as const
const input = {
  query: '',
  categoryIds: [],
  responsibleIds: [],
  lifecycles: [],
  sources: [],
  signatureCountMin: null,
  signatureCountMax: null,
  createdFrom: null,
  createdTo: null,
  page: 1,
  pageSize: 50,
  sort: 'created-desc' as const,
}
const { data, error, pending, refresh } = await useAsyncData(
  'petitions-admin-statistics',
  () => client.admin.statistics(input),
)
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy petition-statistics">
    <PetitionsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Аналітика</p><h1 class="dv-page-header__title">Статистика петицій</h1><span class="dv-page-header__lead">Показники обчислено з авторитетних записів петицій і підписів.</span></div></header>
    <UAlert v-if="error" color="error" title="Статистику не завантажено"><template #actions><UButton size="sm" @click="refresh()">Повторити</UButton></template></UAlert>
    <p v-if="pending" aria-live="polite">Обчислюємо показники…</p>
    <template v-if="data">
      <section class="petition-statistics__totals"><UCard><b>{{ data.petitions }}</b><span>{{ ukrainianPlural(data.petitions, petitionForms) }}</span></UCard><UCard><b>{{ data.uniqueAuthors }}</b><span>{{ ukrainianPlural(data.uniqueAuthors, uniqueAuthorForms) }}</span></UCard><UCard><b>{{ data.signatures }}</b><span>{{ ukrainianPlural(data.signatures, signatureForms) }}</span></UCard><UCard><b>{{ data.uniqueSigners }}</b><span>{{ ukrainianPlural(data.uniqueSigners, uniqueSignerForms) }}</span></UCard></section>
      <section class="petition-statistics__reports"><UCard><template #header><h2>За категоріями</h2></template><ol><li v-for="row in data.byCategory" :key="row.key"><span>{{ row.label }}</span><b>{{ row.count }}</b></li></ol></UCard><UCard><template #header><h2>За станом</h2></template><ol><li v-for="row in data.byLifecycle" :key="row.key"><span>{{ lifecycleLabel(row.key, row.label) }}</span><b>{{ row.count }}</b></li></ol></UCard><UCard><template #header><h2>За відповідальним</h2></template><ol><li v-for="row in data.byResponsible" :key="row.key"><span>{{ row.label }}</span><b>{{ row.count }}</b></li></ol></UCard></section>
    </template>
  </main>
</template>

<style scoped>
.petition-statistics > header p,.petition-statistics > header h1,.petition-statistics > header span,.petition-statistics h2 { margin: 0; }
.petition-statistics > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petition-statistics > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.petition-statistics > header span { color: var(--ui-text-muted); }
.petition-statistics__totals { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--dv-space-3); }
.petition-statistics__totals :deep(.rounded-lg) { border-top: .3rem solid var(--ui-primary); }
.petition-statistics__totals b { display: block; font-size: 2.7rem; letter-spacing: var(--dv-tracking-tight); }
.petition-statistics__totals span { color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
.petition-statistics__reports { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--dv-space-3); }
.petition-statistics__reports ol { display: grid; gap: var(--dv-space-2); margin: 0; padding: 0; list-style: none; }
.petition-statistics__reports li { display: flex; gap: var(--dv-space-4); justify-content: space-between; padding-bottom: var(--dv-space-2); border-bottom: var(--dv-border-width) solid var(--ui-border); font-size: var(--dv-text-xs); }
@media (max-width: 850px) { .petition-statistics__totals { grid-template-columns: repeat(2, minmax(0, 1fr)); } .petition-statistics__reports { grid-template-columns: minmax(0, 1fr); } }
</style>
