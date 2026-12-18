<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type {
  InvestmentProjectCategory,
  InvestmentProjectFundingSource,
  InvestmentProjectTag,
} from '@dosvit/contracts/invest-projects'
import { useAsyncData, useHead } from 'nuxt/app'
import { reactive, ref } from 'vue'

import { investmentProjectsFeatureDefinition } from '../../../definition'
import { useInvestmentProjectsClient } from '../../use-investment-projects-client'

type CategoryDraft = { slug: string; name: string; color: string }
type FundingDraft = { name: string }
type TagDraft = { name: string }

const client = useInvestmentProjectsClient()
const categoryDrafts = reactive<Record<string, CategoryDraft>>({})
const fundingDrafts = reactive<Record<string, FundingDraft>>({})
const tagDrafts = reactive<Record<string, TagDraft>>({})
const newCategory = reactive<CategoryDraft>({ slug: '', name: '', color: '' })
const newFunding = reactive<FundingDraft>({ name: '' })
const newTag = reactive<TagDraft>({ name: '' })
const mutatingKey = ref<string | null>(null)
const errorMessage = ref('')
const notice = ref('')

const { data, error, pending, refresh } = await useAsyncData(
  'investment-projects-admin-dictionaries',
  async () => {
    const [categories, fundingSources, tags] = await Promise.all([
      client.admin.categories.list({ includeInactive: true }),
      client.admin.fundingSources.list({ includeInactive: true }),
      client.admin.tags.search({ q: '', limit: 100 }),
    ])
    return { categories, fundingSources, tags }
  },
)

function changedDraftKeys(): readonly string[] {
  return [
    ...(data.value?.categories ?? [])
      .filter((category) => {
        const draft = categoryDrafts[category.id]
        return (
          !draft ||
          draft.slug !== category.slug ||
          draft.name !== category.name ||
          draft.color !== (category.color ?? '')
        )
      })
      .map((category) => `category:${category.id}`),
    ...(data.value?.fundingSources ?? [])
      .filter((source) => fundingDrafts[source.id]?.name !== source.name)
      .map((source) => `funding:${source.id}`),
    ...(data.value?.tags ?? [])
      .filter((tag) => tagDrafts[tag.id]?.name !== tag.name)
      .map((tag) => `tag:${tag.id}`),
  ]
}

function syncDrafts(preserved = new Set<string>()): void {
  for (const category of data.value?.categories ?? []) {
    if (preserved.has(`category:${category.id}`)) continue
    categoryDrafts[category.id] = {
      slug: category.slug,
      name: category.name,
      color: category.color ?? '',
    }
  }
  for (const source of data.value?.fundingSources ?? []) {
    if (preserved.has(`funding:${source.id}`)) continue
    fundingDrafts[source.id] = { name: source.name }
  }
  for (const tag of data.value?.tags ?? []) {
    if (preserved.has(`tag:${tag.id}`)) continue
    tagDrafts[tag.id] = { name: tag.name }
  }
}
syncDrafts()
const drafts = useUnsavedChangesRegistry()
drafts.register('investment-dictionary-rows', changedDraftKeys)
drafts.register('investment-category-create', newCategory)
drafts.register('investment-funding-create', newFunding)
drafts.register('investment-tag-create', newTag)

async function mutate(
  key: string,
  action: () => Promise<unknown>,
  savedDraftKey?: string,
): Promise<boolean> {
  mutatingKey.value = key
  errorMessage.value = ''
  notice.value = ''
  try {
    const preserved = new Set(changedDraftKeys())
    if (savedDraftKey) preserved.delete(savedDraftKey)
    await action()
    await refresh()
    syncDrafts(preserved)
    return true
  } catch {
    errorMessage.value =
      'Зміни не збережено. Перевірте унікальність, значення полів і чи не оновив запис інший редактор.'
    return false
  } finally {
    mutatingKey.value = null
  }
}

async function createCategory(): Promise<void> {
  const created = await mutate('category:new', () =>
    client.admin.categories.create({
      slug: newCategory.slug.trim(),
      name: newCategory.name.trim(),
      color: newCategory.color.trim() || null,
    }),
  )
  if (created) {
    Object.assign(newCategory, { slug: '', name: '', color: '' })
    drafts.markSaved('investment-category-create')
  }
}

async function updateCategory(
  category: InvestmentProjectCategory,
): Promise<void> {
  const draft = categoryDrafts[category.id]
  if (!draft) return
  await mutate(
    `category:${category.id}`,
    () =>
      client.admin.categories.update({
        id: category.id,
        expectedRevision: category.revision,
        slug: draft.slug.trim(),
        name: draft.name.trim(),
        color: draft.color.trim() || null,
      }),
    `category:${category.id}`,
  )
}

async function toggleCategory(
  category: InvestmentProjectCategory,
): Promise<void> {
  const operation = category.isActive ? 'деактивувати' : 'відновити'
  if (
    !globalThis.confirm(
      `${operation[0]?.toUpperCase() ?? ''}${operation.slice(1)} категорію «${category.name}»? Деактивація одразу приховає пов’язані опубліковані проєкти з публічного каталогу.`,
    )
  )
    return
  let affected = 0
  const changed = await mutate(`category:${category.id}:state`, async () => {
    const result = await client.admin.categories[
      category.isActive ? 'deactivate' : 'reactivate'
    ]({ id: category.id, expectedRevision: category.revision })
    affected = result.affectedPublishedProjects
  })
  if (changed)
    notice.value = `Стан категорії змінено. Опублікованих проєктів із видимістю, на яку це впливає: ${affected}.`
}

async function createFunding(): Promise<void> {
  const created = await mutate('funding:new', () =>
    client.admin.fundingSources.create({ name: newFunding.name.trim() }),
  )
  if (created) {
    newFunding.name = ''
    drafts.markSaved('investment-funding-create')
  }
}

async function updateFunding(
  source: InvestmentProjectFundingSource,
): Promise<void> {
  const draft = fundingDrafts[source.id]
  if (!draft) return
  await mutate(
    `funding:${source.id}`,
    () =>
      client.admin.fundingSources.update({
        id: source.id,
        expectedRevision: source.revision,
        name: draft.name.trim(),
      }),
    `funding:${source.id}`,
  )
}

async function toggleFunding(
  source: InvestmentProjectFundingSource,
): Promise<void> {
  if (
    !globalThis.confirm(
      `${source.isActive ? 'Деактивувати' : 'Відновити'} джерело «${source.name}»? Деактивація одразу приховає пов’язані опубліковані проєкти.`,
    )
  )
    return
  let affected = 0
  const changed = await mutate(`funding:${source.id}:state`, async () => {
    const result = await client.admin.fundingSources[
      source.isActive ? 'deactivate' : 'reactivate'
    ]({ id: source.id, expectedRevision: source.revision })
    affected = result.affectedPublishedProjects
  })
  if (changed)
    notice.value = `Стан джерела змінено. Опублікованих проєктів із видимістю, на яку це впливає: ${affected}.`
}

async function createTag(): Promise<void> {
  const created = await mutate('tag:new', () =>
    client.admin.tags.create({ name: newTag.name.trim() }),
  )
  if (created) {
    newTag.name = ''
    drafts.markSaved('investment-tag-create')
  }
}

async function updateTag(tag: InvestmentProjectTag): Promise<void> {
  const draft = tagDrafts[tag.id]
  if (!draft) return
  await mutate(
    `tag:${tag.id}`,
    () =>
      client.admin.tags.update({
        id: tag.id,
        expectedRevision: tag.revision,
        name: draft.name.trim(),
      }),
    `tag:${tag.id}`,
  )
}

useHead({ title: 'Довідники інвестиційних проєктів · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy invest-dictionaries">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">{{ investmentProjectsFeatureDefinition.label }} · Довідники</p>
        <h1 class="dv-page-header__title">Довідники проєктів</h1>
        <span class="dv-page-header__lead">Категорії, джерела фінансування та редакційні позначки.</span>
      </div>
      <UButton to="/invest-projects" color="neutral" variant="ghost">До проєктів</UButton>
    </header>

    <UAlert v-if="error || errorMessage" color="error" title="Довідники недоступні" :description="errorMessage || 'Не вдалося завантажити дані.'" />
    <UAlert v-if="notice" color="success" title="Готово" :description="notice" />

    <UCard>
      <template #header><div><h2>Категорії</h2><p>Неактивна категорія приховує пов’язані проєкти, але не змінює їхній редакційний стан.</p></div></template>
      <form class="create-row category-row" @submit.prevent="createCategory">
        <UInput v-model="newCategory.name" maxlength="200" placeholder="Нова категорія" aria-label="Назва нової категорії" required />
        <UInput v-model="newCategory.slug" maxlength="160" placeholder="slug" aria-label="Адреса нової категорії" required />
        <UInput v-model="newCategory.color" maxlength="7" placeholder="#de2329" aria-label="Колір нової категорії" />
        <UButton type="submit" :loading="mutatingKey === 'category:new'">Додати</UButton>
      </form>
      <div class="dictionary-list">
        <article v-for="category in data?.categories ?? []" :key="category.id" :class="{ inactive: !category.isActive }">
          <i :style="{ background: categoryDrafts[category.id]?.color || '#d1d5db' }" />
          <div class="category-fields"><UInput v-model="categoryDrafts[category.id]!.name" maxlength="200" :aria-label="`Назва категорії: ${category.name}`" /><UInput v-model="categoryDrafts[category.id]!.slug" maxlength="160" :aria-label="`Адреса категорії: ${category.name}`" /><UInput v-model="categoryDrafts[category.id]!.color" maxlength="7" placeholder="Без кольору" :aria-label="`Колір категорії: ${category.name}`" /></div>
          <UBadge :color="category.isActive ? 'success' : 'neutral'" variant="subtle">{{ category.isActive ? 'Активна' : 'Неактивна' }}</UBadge>
          <div class="row-actions"><UButton color="neutral" variant="soft" :loading="mutatingKey === `category:${category.id}`" @click="updateCategory(category)">Зберегти</UButton><UButton :color="category.isActive ? 'warning' : 'success'" variant="ghost" :loading="mutatingKey === `category:${category.id}:state`" @click="toggleCategory(category)">{{ category.isActive ? 'Деактивувати' : 'Відновити' }}</UButton></div>
        </article>
      </div>
    </UCard>

    <UCard>
      <template #header><div><h2>Джерела фінансування</h2><p>Деактивація впливає на публічну видимість пов’язаних проєктів.</p></div></template>
      <form class="create-row" @submit.prevent="createFunding"><UInput v-model="newFunding.name" maxlength="200" placeholder="Нове джерело" aria-label="Назва нового джерела фінансування" required /><UButton type="submit" :loading="mutatingKey === 'funding:new'">Додати</UButton></form>
      <div class="dictionary-list">
        <article v-for="source in data?.fundingSources ?? []" :key="source.id" :class="{ inactive: !source.isActive }">
          <UInput v-model="fundingDrafts[source.id]!.name" maxlength="200" :aria-label="`Назва джерела фінансування: ${source.name}`" />
          <UBadge :color="source.isActive ? 'success' : 'neutral'" variant="subtle">{{ source.isActive ? 'Активне' : 'Неактивне' }}</UBadge>
          <div class="row-actions"><UButton color="neutral" variant="soft" :loading="mutatingKey === `funding:${source.id}`" @click="updateFunding(source)">Зберегти</UButton><UButton :color="source.isActive ? 'warning' : 'success'" variant="ghost" :loading="mutatingKey === `funding:${source.id}:state`" @click="toggleFunding(source)">{{ source.isActive ? 'Деактивувати' : 'Відновити' }}</UButton></div>
        </article>
      </div>
    </UCard>

    <UCard>
      <template #header><div><h2>Позначки</h2><p>Позначки можна перейменовувати; зв’язки з проєктами зберігаються.</p></div></template>
      <form class="create-row" @submit.prevent="createTag"><UInput v-model="newTag.name" maxlength="200" placeholder="Нова позначка" aria-label="Назва нової позначки" required /><UButton type="submit" :loading="mutatingKey === 'tag:new'">Додати</UButton></form>
      <div class="dictionary-list">
        <article v-for="tag in data?.tags ?? []" :key="tag.id"><UInput v-model="tagDrafts[tag.id]!.name" maxlength="200" :aria-label="`Назва позначки: ${tag.name}`" /><span /><div class="row-actions"><UButton color="neutral" variant="soft" :loading="mutatingKey === `tag:${tag.id}`" @click="updateTag(tag)">Зберегти</UButton></div></article>
      </div>
    </UCard>

    <USkeleton v-if="pending && !data" class="loading" />
  </main>
</template>

<style scoped>.invest-dictionaries>header{display:flex;justify-content:space-between;align-items:flex-end;gap: var(--dv-space-5)}.invest-dictionaries header p{margin: 0;color:var(--ui-primary);font-size: var(--dv-text-xs);font-weight: var(--dv-weight-bold);letter-spacing: var(--dv-tracking-caps);text-transform:uppercase}.invest-dictionaries header h1{margin: var(--dv-space-1) 0;font-size: var(--dv-title-page)}.invest-dictionaries header span,.invest-dictionaries :deep(.u-card) p{color:var(--ui-text-muted)}.invest-dictionaries h2{margin: 0}.create-row{display:grid;grid-template-columns:1fr auto;gap: var(--dv-space-2);margin-bottom: var(--dv-space-4)}.create-row.category-row{grid-template-columns:2fr 1fr 140px auto}.dictionary-list{display:grid;border-top: var(--dv-border-width) solid var(--ui-border)}.dictionary-list article{display:grid;grid-template-columns:minmax(220px,1fr) auto auto;align-items:center;gap: var(--dv-space-3);padding: var(--dv-space-3);border-bottom: var(--dv-border-width) solid var(--ui-border)}.dictionary-list article.inactive{background: var(--dv-surface-sunken);border-left: 3px solid var(--dv-border-strong)}.dictionary-list article>i{width:13px;height:13px;border-radius:50%}.dictionary-list article:has(>i){grid-template-columns:auto minmax(220px,1fr) auto auto}.category-fields{display:grid;grid-template-columns:2fr 1fr 110px;gap: var(--dv-space-2)}.row-actions{display:flex;justify-content:flex-end;gap: var(--dv-space-1);flex-wrap:wrap}.loading{height:180px}@media(max-width:800px){.invest-dictionaries>header{align-items:flex-start;flex-direction:column}.create-row,.create-row.category-row,.dictionary-list article,.dictionary-list article:has(>i),.category-fields{grid-template-columns:1fr}.dictionary-list article>i{display:none}.row-actions{justify-content:flex-start}}
</style>
