<script setup lang="ts">
import type { InvestmentProjectLifecycle } from '@dosvit/contracts/invest-projects'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { investmentProjectsFeatureDefinition } from '../../../definition'
import { useInvestmentProjectsClient } from '../../use-investment-projects-client'

type LifecycleFilter = 'all' | InvestmentProjectLifecycle
const client = useInvestmentProjectsClient()
const filters = reactive<{ q: string; lifecycle: LifecycleFilter }>({
  q: '',
  lifecycle: 'all',
})
const applied = ref({ ...filters })
const page = ref(1)
const perPage = 20
const mutatingId = ref<string | null>(null)
const mutationError = ref('')

const { data, error, pending, refresh } = await useAsyncData(
  'investment-projects-admin-list',
  async () => {
    const [projects, statistics] = await Promise.all([
      client.admin.list({
        page: page.value,
        perPage,
        sort: 'creation_desc',
        ...(applied.value.q ? { q: applied.value.q } : {}),
        ...(applied.value.lifecycle !== 'all'
          ? { lifecycle: applied.value.lifecycle }
          : {}),
        categoryIds: [],
        territorialUnitIds: [],
        fundingSourceIds: [],
        progress: [],
        tagIds: [],
      }),
      client.admin.statistics({ includeZeroCountActiveDictionaries: true }),
    ])
    return { projects, statistics }
  },
)
const pageCount = computed(() =>
  Math.max(1, data.value?.projects.pageCount ?? 1),
)
const money = new Intl.NumberFormat('uk-UA')
const lifecycleLabels: Record<InvestmentProjectLifecycle, string> = {
  draft: 'Чернетка',
  published: 'Опубліковано',
  archived: 'Архів',
}
const progressLabels = {
  not_started: 'Не розпочато',
  implementing: 'Реалізується',
  completed: 'Завершено',
} as const

function applyFilters(): void {
  applied.value = { q: filters.q.trim(), lifecycle: filters.lifecycle }
  page.value = 1
  void refresh()
}

async function transition(
  project: NonNullable<typeof data.value>['projects']['items'][number],
  operation: 'publish' | 'unpublish' | 'archive' | 'restore',
): Promise<void> {
  const labels = {
    publish: 'опублікувати',
    unpublish: 'зняти з публікації',
    archive: 'архівувати',
    restore: 'відновити як чернетку',
  }
  if (!globalThis.confirm(`Справді ${labels[operation]} «${project.title}»?`))
    return
  mutatingId.value = project.id
  mutationError.value = ''
  try {
    await client.admin[operation]({
      id: project.id,
      expectedRevision: project.revision,
    })
    await refresh()
  } catch {
    mutationError.value =
      'Не вдалося змінити стан. Запис міг бути оновлений іншим редактором.'
  } finally {
    mutatingId.value = null
  }
}
</script>

<template>
  <main class="invest-admin">
    <header class="dv-page-header">
      <div class="dv-page-header__text"><p class="dv-page-header__eyebrow">{{ investmentProjectsFeatureDefinition.label }}</p><h1 class="dv-page-header__title">Інвестиційні проєкти</h1><span class="dv-page-header__lead">Каталог, публікація, вкладення та довідники.</span></div>
      <div class="dv-page-header__aside invest-admin__actions">
        <UButton to="/invest-projects/statistics" color="neutral" variant="soft">Статистика</UButton>
        <UButton to="/invest-projects/dictionaries" color="neutral" variant="soft">Довідники</UButton>
        <UButton to="/invest-projects/new">Створити проєкт</UButton>
      </div>
    </header>

    <section v-if="data" class="invest-admin__stats">
      <UCard><span>Усього</span><strong>{{ data.statistics.total }}</strong><small>без архіву</small></UCard>
      <UCard><span>Опубліковано</span><strong>{{ data.statistics.published }}</strong><small>редакційний стан</small></UCard>
      <UCard><span>Бюджет</span><strong>{{ money.format(BigInt(data.statistics.totalBudgetAmount)) }} ₴</strong><small>неархівовані проєкти</small></UCard>
    </section>

    <UCard class="dv-filter-bar invest-admin__filters">
      <form @submit.prevent="applyFilters">
        <UFormField label="Пошук"><UInput v-model="filters.q" maxlength="200" placeholder="Назва або номер" /></UFormField>
        <UFormField label="Стан"><USelect v-model="filters.lifecycle" value-key="value" :items="[{label:'Усі стани',value:'all'},{label:'Чернетки',value:'draft'},{label:'Опубліковані',value:'published'},{label:'Архівні',value:'archived'}]" /></UFormField>
        <UButton type="submit" :loading="pending">Застосувати</UButton>
      </form>
    </UCard>
    <UAlert v-if="error" color="error" variant="subtle" title="Список недоступний" description="Перевірте доступ і повторіть." />
    <UAlert v-if="mutationError" color="error" variant="subtle" title="Зміни не збережено" :description="mutationError" />

    <UCard v-if="!error" class="invest-admin__table-card">
      <div v-if="pending && !data" class="dv-skeleton-stack"><USkeleton v-for="row in 6" :key="row" /></div>
      <div v-else-if="data?.projects.items.length" class="dv-table-scroll invest-admin__table-scroll">
        <table>
          <thead><tr><th>Проєкт</th><th>Категорія</th><th>Терміни</th><th>Бюджет</th><th>Стан</th><th><span class="sr-only">Дії</span></th></tr></thead>
          <tbody>
            <tr v-for="project in data.projects.items" :key="project.id">
              <td><NuxtLink :to="`/invest-projects/${project.id}`">{{ project.title }}</NuxtLink><small>{{ project.projectNumber ?? `/${project.slug}` }}</small><div class="dv-tag-list invest-admin__tags"><span v-for="tag in project.tags" :key="tag.id">{{ tag.name }}</span></div></td>
              <td><i :style="{background:project.category.color ?? '#9ca3af'}" /> {{ project.category.name }}</td>
              <td><b>{{ progressLabels[project.progress] }}</b><small>{{ project.implementationOn ?? 'Дата не вказана' }} → {{ project.completionOn ?? '—' }}</small></td>
              <td>{{ money.format(BigInt(project.budgetAmount)) }} ₴</td>
              <td><UBadge :color="project.lifecycle === 'published' ? 'success' : project.lifecycle === 'archived' ? 'neutral' : 'warning'" variant="subtle">{{ lifecycleLabels[project.lifecycle] }}</UBadge></td>
              <td><div class="dv-actions invest-admin__row-actions"><UButton :to="`/invest-projects/${project.id}`" color="neutral" variant="ghost" size="sm">Редагувати</UButton><UButton v-if="project.lifecycle === 'draft'" color="success" variant="ghost" size="sm" :loading="mutatingId===project.id" @click="transition(project,'publish')">Опублікувати</UButton><UButton v-if="project.lifecycle === 'published'" color="warning" variant="ghost" size="sm" :loading="mutatingId===project.id" @click="transition(project,'unpublish')">Зняти</UButton><UButton v-if="project.lifecycle !== 'archived'" color="neutral" variant="ghost" size="sm" :loading="mutatingId===project.id" @click="transition(project,'archive')">Архівувати</UButton><UButton v-else color="neutral" variant="ghost" size="sm" :loading="mutatingId===project.id" @click="transition(project,'restore')">Відновити</UButton></div></td>
            </tr>
          </tbody>
        </table>
      </div>
      <UEmpty v-else icon="i-lucide-folder-search" title="Проєктів немає" description="Створіть перший проєкт або змініть фільтри." />
    </UCard>
    <div v-if="data && data.projects.pageCount > 1" class="dv-pagination invest-admin__pagination"><UButton color="neutral" variant="outline" :disabled="page<=1" @click="page--;refresh()">Назад</UButton><span>{{ page }} / {{ pageCount }}</span><UButton color="neutral" variant="outline" :disabled="page>=pageCount" @click="page++;refresh()">Далі</UButton></div>
  </main>
</template>

<style scoped>
.invest-admin{display:grid;gap: var(--dv-space-6)}.invest-admin__heading{display:flex;justify-content:space-between;gap: var(--dv-space-6);align-items:flex-end}.invest-admin__heading p{margin: 0;color:var(--ui-primary);font-size: var(--dv-text-xs);font-weight: var(--dv-weight-bold);letter-spacing: var(--dv-tracking-caps);text-transform:uppercase}.invest-admin__heading h1{margin: var(--dv-space-1) 0;font-size: var(--dv-title-page)}.invest-admin__heading span{color:var(--dv-text-muted)}.invest-admin__actions{display:flex;gap: var(--dv-space-2);flex-wrap:wrap}.invest-admin__stats{display:grid;grid-template-columns:repeat(3,1fr);gap: var(--dv-space-3)}.invest-admin__stats span,.invest-admin__stats small,.invest-admin__stats strong{display:block}.invest-admin__stats strong{font-size:1.8rem;margin: var(--dv-space-1) 0}.invest-admin__stats small{color:var(--ui-text-muted)}.invest-admin__filters form{display:grid;grid-template-columns:2fr 1fr auto;gap: var(--dv-space-3);align-items:end}.invest-admin__table-card{overflow:hidden}.invest-admin__table-scroll{overflow:auto}.invest-admin table{width:100%;border-collapse:collapse}.invest-admin th,.invest-admin td{padding: var(--dv-space-3);text-align:left;border-bottom: var(--dv-border-width) solid var(--ui-border);vertical-align:top}.invest-admin th{font-size: var(--dv-text-xs);text-transform:uppercase;color:var(--ui-text-muted)}.invest-admin td>a{font-weight: var(--dv-weight-bold);color:inherit}.invest-admin td small{display:block;color:var(--ui-text-muted);margin-top: var(--dv-space-1)}.invest-admin td>i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right: var(--dv-space-1)}.invest-admin__tags{display:flex;gap: var(--dv-space-1);flex-wrap:wrap;margin-top: var(--dv-space-2)}.invest-admin__tags span{font-size: var(--dv-text-2xs);background:var(--ui-bg-muted);padding: var(--dv-space-1) var(--dv-space-1)}.invest-admin__row-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap: var(--dv-space-1)}.invest-admin__loading{display:grid;gap: var(--dv-space-3)}.invest-admin__loading>*{height:44px}.invest-admin__pagination{display:flex;justify-content:center;align-items:center;gap: var(--dv-space-4)}@media(max-width:800px){.invest-admin__heading{align-items:flex-start;flex-direction:column}.invest-admin__stats{grid-template-columns:1fr}.invest-admin__filters form{grid-template-columns:1fr}.invest-admin table{min-width:980px}}
</style>
