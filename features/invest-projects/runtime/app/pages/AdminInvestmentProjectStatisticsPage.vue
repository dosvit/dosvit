<script setup lang="ts">
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'

import { investmentProjectsFeatureDefinition } from '../../../definition'
import { useInvestmentProjectsClient } from '../../use-investment-projects-client'

const client = useInvestmentProjectsClient()
const includeZero = ref(true)
const { data, error, pending, refresh } = await useAsyncData(
  'investment-projects-admin-statistics',
  () =>
    client.admin.statistics({
      includeZeroCountActiveDictionaries: includeZero.value,
    }),
)
const money = new Intl.NumberFormat('uk-UA')
const formatBudget = (value: string): string =>
  `${money.format(BigInt(value))} ₴`
const maximumCategory = computed(() =>
  Math.max(1, ...(data.value?.categories.map((item) => item.count) ?? [1])),
)
const maximumFunding = computed(() =>
  Math.max(1, ...(data.value?.fundingSources.map((item) => item.count) ?? [1])),
)
const maximumGeography = computed(() =>
  Math.max(
    1,
    ...(data.value?.territorialUnits.map((item) => item.count) ?? [1]),
  ),
)

async function toggleZero(value: boolean): Promise<void> {
  includeZero.value = value
  await refresh()
}

useHead({ title: 'Статистика інвестиційних проєктів · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy invest-statistics">
    <header class="dv-page-header">
      <div class="dv-page-header__text"><p class="dv-page-header__eyebrow">{{ investmentProjectsFeatureDefinition.label }} · Статистика</p><h1 class="dv-page-header__title">Статистика проєктів</h1><span class="dv-page-header__lead">Детермінований зріз неархівованого каталогу.</span></div>
      <UButton to="/invest-projects" color="neutral" variant="ghost">До проєктів</UButton>
    </header>

    <UAlert v-if="error" color="error" title="Статистика недоступна" description="Перевірте доступ і спробуйте ще раз." />
    <div v-if="pending && !data" class="summary-grid"><USkeleton v-for="item in 4" :key="item" /></div>

    <template v-if="data">
      <section class="summary-grid">
        <UCard><span>Усього</span><strong>{{ data.total }}</strong><small>чернетки та опубліковані</small></UCard>
        <UCard><span>Опубліковано</span><strong>{{ data.published }}</strong><small>{{ data.draft }} у чернетках</small></UCard>
        <UCard><span>Загальний бюджет</span><strong>{{ formatBudget(data.totalBudgetAmount) }}</strong><small>точний PostgreSQL bigint</small></UCard>
        <UCard><span>Географічне правило</span><strong>{{ data.territorialUnits.length }}</strong><small>унікальні громади або назви міст</small></UCard>
      </section>

      <UCard>
        <template #header><h2>Хід реалізації</h2></template>
        <div class="progress-grid"><article><i class="not-started" /><strong>{{ data.progress.notStarted }}</strong><span>Не розпочато</span></article><article><i class="implementing" /><strong>{{ data.progress.implementing }}</strong><span>Реалізується</span></article><article><i class="completed" /><strong>{{ data.progress.completed }}</strong><span>Завершено</span></article></div>
      </UCard>

      <div class="statistics-toolbar"><UCheckbox :model-value="includeZero" label="Показувати активні довідники без проєктів" @update:model-value="toggleZero(Boolean($event))" /><span>Архівні проєкти не входять до жодного показника.</span></div>

      <section class="breakdowns">
        <UCard><template #header><h2>Категорії</h2></template><div v-if="data.categories.length" class="bars"><article v-for="item in data.categories" :key="item.id"><div><span>{{ item.label }}</span><b>{{ item.count }}</b></div><i><em :style="{ width: `${(item.count / maximumCategory) * 100}%` }" /></i></article></div><UEmpty v-else title="Категорій немає" /></UCard>
        <UCard><template #header><h2>Фінансування</h2></template><div v-if="data.fundingSources.length" class="bars"><article v-for="item in data.fundingSources" :key="item.id"><div><span>{{ item.label }}</span><b>{{ item.count }}</b></div><i><em :style="{ width: `${(item.count / maximumFunding) * 100}%` }" /></i></article></div><UEmpty v-else title="Джерел немає" /></UCard>
      </section>

      <UCard>
        <template #header><div><h2>Географія</h2><p>Один проєкт рахується один раз для кожної територіальної одиниці; для ручної адреси використовується назва міста.</p></div></template>
        <div v-if="data.territorialUnits.length" class="bars geography"><article v-for="item in data.territorialUnits" :key="item.key"><div><span>{{ item.label }}</span><b>{{ item.count }}</b></div><i><em :style="{ width: `${(item.count / maximumGeography) * 100}%` }" /></i></article></div>
        <UEmpty v-else title="Географічних даних немає" description="Додайте адресу з територіальною одиницею або назвою міста." />
      </UCard>
    </template>
  </main>
</template>

<style scoped>.invest-statistics>header{display:flex;justify-content:space-between;align-items:flex-end;gap: var(--dv-space-5)}.invest-statistics header p{margin: 0;color:var(--ui-primary);font-size: var(--dv-text-xs);font-weight: var(--dv-weight-bold);letter-spacing: var(--dv-tracking-caps);text-transform:uppercase}.invest-statistics header h1{margin: var(--dv-space-1) 0;font-size: var(--dv-title-page)}.invest-statistics header span,.summary-grid small,.statistics-toolbar span,.invest-statistics :deep(.u-card) p{color:var(--ui-text-muted)}.summary-grid{display:grid;grid-template-columns:repeat(4,1fr);gap: var(--dv-space-3)}.summary-grid span,.summary-grid strong,.summary-grid small{display:block}.summary-grid strong{font-size:1.7rem;margin: var(--dv-space-2) 0;word-break:break-word}.summary-grid>*{min-height:130px}.invest-statistics h2{margin: 0}.progress-grid{display:grid;grid-template-columns:repeat(3,1fr);gap: var(--dv-space-4)}.progress-grid article{display:grid;grid-template-columns:12px auto 1fr;gap: var(--dv-space-2);align-items:center;padding: var(--dv-space-4);background:var(--ui-bg-muted)}.progress-grid i{width:11px;height:40px;border-radius: var(--dv-radius-md)}.progress-grid i.not-started{background: var(--dv-info)}.progress-grid i.implementing{background: var(--dv-warning)}.progress-grid i.completed{background: var(--dv-success)}.progress-grid strong{font-size:2rem}.statistics-toolbar{display:flex;justify-content:space-between;gap: var(--dv-space-5);align-items:center}.breakdowns{display:grid;grid-template-columns:1fr 1fr;gap: var(--dv-space-4)}.bars{display:grid;gap: var(--dv-space-4)}.bars article{display:grid;gap: var(--dv-space-2)}.bars article>div{display:flex;justify-content:space-between;gap: var(--dv-space-4)}.bars article>i{display:block;height:7px;background:var(--ui-bg-muted);border-radius: var(--dv-radius-md);overflow:hidden}.bars article>i>em{display:block;height:100%;min-width:2px;background:var(--ui-primary);border-radius: var(--dv-radius-md)}.geography{grid-template-columns:repeat(2,1fr);column-gap: var(--dv-space-6)}@media(max-width:850px){.invest-statistics>header{align-items:flex-start;flex-direction:column}.summary-grid{grid-template-columns:1fr 1fr}.breakdowns,.geography{grid-template-columns:1fr}}@media(max-width:520px){.summary-grid,.progress-grid{grid-template-columns:1fr}.statistics-toolbar{align-items:flex-start;flex-direction:column}}
</style>
