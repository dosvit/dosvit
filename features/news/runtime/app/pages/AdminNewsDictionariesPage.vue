<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type { NewsCategory, NewsTag } from '@dosvit/contracts/news'
import { useAsyncData } from 'nuxt/app'
import { computed, reactive, ref } from 'vue'

import { useNewsClient } from '../../use-news-client'

type EditableCategory = Omit<NewsCategory, 'description' | 'color'> & {
  description: string
  color: string
}

type EditableTag = Omit<NewsTag, 'color'> & { color: string }

const client = useNewsClient()
const categories = ref<EditableCategory[]>([])
const tags = ref<EditableTag[]>([])
const newCategory = reactive({
  slug: '',
  label: '',
  description: '',
  color: '#de2329',
})
const newTag = reactive({ slug: '', label: '', color: '#2589bd' })
const mergeTargetBySource = reactive<Record<string, string>>({})
const savingKey = ref('')
const saveError = ref('')

const { data, error, pending, refresh } = await useAsyncData(
  'news-admin-dictionaries',
  async () => {
    const [loadedCategories, loadedTags] = await Promise.all([
      client.admin.categories.list({}),
      client.admin.tags.list({}),
    ])
    return { categories: loadedCategories, tags: loadedTags }
  },
)

categories.value = (data.value?.categories ?? []).map((category) => ({
  ...category,
  description: category.description ?? '',
  color: category.color ?? '',
}))
tags.value = (data.value?.tags ?? []).map((tag) => ({
  ...tag,
  color: tag.color ?? '',
}))

const changedRowKeys = (): readonly string[] => {
  const savedCategories = new Map(
    (data.value?.categories ?? []).map((category) => [category.id, category]),
  )
  const savedTags = new Map(
    (data.value?.tags ?? []).map((tag) => [tag.id, tag]),
  )
  return [
    ...categories.value
      .filter((category) => {
        const saved = savedCategories.get(category.id)
        return (
          !saved ||
          category.slug !== saved.slug ||
          category.label !== saved.label ||
          category.description !== (saved.description ?? '') ||
          category.color !== (saved.color ?? '')
        )
      })
      .map((category) => `category:${category.id}`),
    ...tags.value
      .filter((tag) => {
        const saved = savedTags.get(tag.id)
        return (
          !saved ||
          tag.slug !== saved.slug ||
          tag.label !== saved.label ||
          tag.color !== (saved.color ?? '')
        )
      })
      .map((tag) => `tag:${tag.id}`),
  ]
}

const drafts = useUnsavedChangesRegistry()
drafts.register('news-dictionary-rows', changedRowKeys)
drafts.register('news-category-create', newCategory)
drafts.register('news-tag-create', newTag)

async function refreshDictionaries(savedKey?: string): Promise<void> {
  const dirtyKeys = new Set(changedRowKeys())
  const preservedCategories = new Map(
    categories.value
      .filter(
        (category) =>
          `category:${category.id}` !== savedKey &&
          dirtyKeys.has(`category:${category.id}`),
      )
      .map((category) => [category.id, category]),
  )
  const preservedTags = new Map(
    tags.value
      .filter(
        (tag) => `tag:${tag.id}` !== savedKey && dirtyKeys.has(`tag:${tag.id}`),
      )
      .map((tag) => [tag.id, tag]),
  )
  await refresh()
  categories.value = (data.value?.categories ?? []).map(
    (category) =>
      preservedCategories.get(category.id) ?? {
        ...category,
        description: category.description ?? '',
        color: category.color ?? '',
      },
  )
  tags.value = (data.value?.tags ?? []).map(
    (tag) => preservedTags.get(tag.id) ?? { ...tag, color: tag.color ?? '' },
  )
  const currentIds = new Set(tags.value.map((tag) => tag.id))
  for (const sourceId of Object.keys(mergeTargetBySource)) {
    const targetId = mergeTargetBySource[sourceId]
    if (!currentIds.has(sourceId) || !targetId || !currentIds.has(targetId)) {
      delete mergeTargetBySource[sourceId]
    }
  }
}

const categoryCountLabel = computed(() =>
  new Intl.NumberFormat('uk-UA').format(categories.value.length),
)
const tagCountLabel = computed(() =>
  new Intl.NumberFormat('uk-UA').format(tags.value.length),
)

const nullable = (value: string): string | null => value.trim() || null

const reportFailure = (message: string): void => {
  saveError.value = message
}

async function createCategory(): Promise<void> {
  savingKey.value = 'category:new'
  saveError.value = ''
  try {
    await client.admin.categories.create({
      slug: newCategory.slug,
      label: newCategory.label,
      description: nullable(newCategory.description),
      color: nullable(newCategory.color),
    })
    Object.assign(newCategory, {
      slug: '',
      label: '',
      description: '',
      color: '#de2329',
    })
    drafts.markSaved('news-category-create')
    await refreshDictionaries()
  } catch {
    reportFailure(
      'Категорію не створено. Перевірте обов’язкові поля, slug і колір #RRGGBB.',
    )
  } finally {
    savingKey.value = ''
  }
}

async function saveCategory(category: EditableCategory): Promise<void> {
  savingKey.value = `category:${category.id}`
  saveError.value = ''
  try {
    await client.admin.categories.update({
      id: category.id,
      slug: category.slug,
      label: category.label,
      description: nullable(category.description),
      color: nullable(category.color),
    })
    await refreshDictionaries(`category:${category.id}`)
  } catch {
    reportFailure('Категорію не збережено. Slug має бути унікальним.')
  } finally {
    savingKey.value = ''
  }
}

async function toggleCategory(category: EditableCategory): Promise<void> {
  const nextActive = !category.isActive
  if (
    !nextActive &&
    !globalThis.confirm(
      `Вимкнути «${category.label}»? Усі її новини одразу зникнуть із публічних сторінок, але дані збережуться.`,
    )
  ) {
    return
  }
  savingKey.value = `category:${category.id}`
  saveError.value = ''
  try {
    await client.admin.categories.setActive({
      id: category.id,
      isActive: nextActive,
    })
    await refreshDictionaries()
  } catch {
    reportFailure('Стан категорії не змінено.')
  } finally {
    savingKey.value = ''
  }
}

async function removeCategory(category: EditableCategory): Promise<void> {
  if (
    !globalThis.confirm(
      `Видалити порожню категорію «${category.label}»? Використану категорію система не видалить.`,
    )
  ) {
    return
  }
  savingKey.value = `category:${category.id}`
  saveError.value = ''
  try {
    await client.admin.categories.remove({ id: category.id })
    await refreshDictionaries()
  } catch {
    reportFailure(
      'Категорію не видалено. Спершу перенесіть усі пов’язані новини.',
    )
  } finally {
    savingKey.value = ''
  }
}

async function createTag(): Promise<void> {
  savingKey.value = 'tag:new'
  saveError.value = ''
  try {
    await client.admin.tags.create({
      slug: newTag.slug,
      label: newTag.label,
      color: nullable(newTag.color),
    })
    Object.assign(newTag, { slug: '', label: '', color: '#2589bd' })
    drafts.markSaved('news-tag-create')
    await refreshDictionaries()
  } catch {
    reportFailure(
      'Тег не створено. Перевірте обов’язкові поля, slug і колір #RRGGBB.',
    )
  } finally {
    savingKey.value = ''
  }
}

async function saveTag(tag: EditableTag): Promise<void> {
  savingKey.value = `tag:${tag.id}`
  saveError.value = ''
  try {
    await client.admin.tags.update({
      id: tag.id,
      slug: tag.slug,
      label: tag.label,
      color: nullable(tag.color),
    })
    await refreshDictionaries(`tag:${tag.id}`)
  } catch {
    reportFailure('Тег не збережено. Slug має бути унікальним.')
  } finally {
    savingKey.value = ''
  }
}

async function mergeTag(source: EditableTag): Promise<void> {
  const targetId = mergeTargetBySource[source.id]
  const target = tags.value.find((tag) => tag.id === targetId)
  if (!target) {
    reportFailure('Оберіть цільовий тег для об’єднання.')
    return
  }
  if (
    !globalThis.confirm(
      `Об’єднати «${source.label}» з «${target.label}»? Усі новини та міжмодульні посилання перейдуть до цільового тегу, а вихідний тег буде видалено.`,
    )
  ) {
    return
  }
  savingKey.value = `tag:${source.id}`
  saveError.value = ''
  try {
    await client.admin.tags.merge({ sourceId: source.id, targetId: target.id })
    delete mergeTargetBySource[source.id]
    await refreshDictionaries()
  } catch {
    reportFailure('Теги не об’єднано. Пов’язані записи залишилися без змін.')
  } finally {
    savingKey.value = ''
  }
}

async function removeTag(tag: EditableTag): Promise<void> {
  if (
    !globalThis.confirm(
      `Видалити невикористаний тег «${tag.label}»? Для використаного тегу оберіть об’єднання.`,
    )
  ) {
    return
  }
  savingKey.value = `tag:${tag.id}`
  saveError.value = ''
  try {
    await client.admin.tags.remove({ id: tag.id })
    await refreshDictionaries()
  } catch {
    reportFailure(
      'Тег не видалено: він ще використовується у новинах або іншому модулі.',
    )
  } finally {
    savingKey.value = ''
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy news-dictionaries">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Новини / довідники</p>
        <h1 class="dv-page-header__title">Категорії й теги</h1>
        <span class="dv-page-header__lead">
          Стабільні ідентичності для публікацій та зв’язків з іншими модулями.
        </span>
      </div>
      <UButton
        to="/news"
        color="neutral"
        variant="ghost"
        leading-icon="i-lucide-arrow-left"
      >
        До новин
      </UButton>
    </header>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      title="Довідники недоступні"
      description="Не вдалося завантажити категорії й теги новин."
    />
    <UAlert
      v-if="saveError"
      color="error"
      variant="subtle"
      title="Зміни не збережено"
      :description="saveError"
    />

    <div v-if="!error" class="dv-stack news-dictionaries__layout">
      <UCard>
        <template #header>
          <div class="dictionary-heading">
            <div>
              <span>01</span>
              <h2>Категорії</h2>
            </div>
            <small>{{ categoryCountLabel }} у довіднику</small>
          </div>
        </template>

        <form class="dictionary-create category-create" @submit.prevent="createCategory">
          <UFormField label="Slug">
            <UInput v-model="newCategory.slug" maxlength="160" placeholder="oholoshennia" />
          </UFormField>
          <UFormField label="Назва">
            <UInput v-model="newCategory.label" maxlength="200" placeholder="Оголошення" />
          </UFormField>
          <UFormField label="Опис">
            <UInput v-model="newCategory.description" maxlength="2000" placeholder="Необов’язково" />
          </UFormField>
          <UFormField label="Колір">
            <UInput v-model="newCategory.color" maxlength="7" placeholder="#de2329" />
          </UFormField>
          <UButton type="submit" :loading="savingKey === 'category:new'">Додати</UButton>
        </form>

        <div class="dictionary-list" :aria-busy="pending">
          <article
            v-for="category in categories"
            :key="category.id"
            :class="{ inactive: !category.isActive }"
          >
            <span
              class="dictionary-color"
              :style="{ background: category.color || '#9ca3af' }"
              aria-hidden="true"
            />
            <div class="dictionary-fields category-fields">
              <UInput v-model="category.slug" maxlength="160" aria-label="Slug категорії" />
              <UInput v-model="category.label" maxlength="200" aria-label="Назва категорії" />
              <UInput v-model="category.description" maxlength="2000" aria-label="Опис категорії" />
              <UInput v-model="category.color" maxlength="7" aria-label="Колір категорії" />
            </div>
            <div class="dictionary-actions">
              <UBadge :color="category.isActive ? 'success' : 'neutral'" variant="subtle">
                {{ category.isActive ? 'Активна' : 'Неактивна' }}
              </UBadge>
              <UButton
                color="neutral"
                variant="soft"
                size="xs"
                :loading="savingKey === `category:${category.id}`"
                @click="saveCategory(category)"
              >
                Зберегти
              </UButton>
              <UButton
                :color="category.isActive ? 'warning' : 'success'"
                variant="ghost"
                size="xs"
                :loading="savingKey === `category:${category.id}`"
                @click="toggleCategory(category)"
              >
                {{ category.isActive ? 'Вимкнути' : 'Увімкнути' }}
              </UButton>
              <UButton
                color="error"
                variant="ghost"
                size="xs"
                :loading="savingKey === `category:${category.id}`"
                @click="removeCategory(category)"
              >
                Видалити
              </UButton>
            </div>
          </article>
        </div>
      </UCard>

      <UCard>
        <template #header>
          <div class="dictionary-heading">
            <div>
              <span>02</span>
              <h2>Теги</h2>
            </div>
            <small>{{ tagCountLabel }} у довіднику</small>
          </div>
        </template>

        <form class="dictionary-create" @submit.prevent="createTag">
          <UFormField label="Slug">
            <UInput v-model="newTag.slug" maxlength="160" placeholder="podii" />
          </UFormField>
          <UFormField label="Назва">
            <UInput v-model="newTag.label" maxlength="200" placeholder="Події" />
          </UFormField>
          <UFormField label="Колір">
            <UInput v-model="newTag.color" maxlength="7" placeholder="#2589bd" />
          </UFormField>
          <UButton type="submit" :loading="savingKey === 'tag:new'">Додати</UButton>
        </form>

        <div class="dictionary-list" :aria-busy="pending">
          <article v-for="tag in tags" :key="tag.id">
            <span
              class="dictionary-color"
              :style="{ background: tag.color || '#9ca3af' }"
              aria-hidden="true"
            />
            <div class="dictionary-fields">
              <UInput v-model="tag.slug" maxlength="160" aria-label="Slug тегу" />
              <UInput v-model="tag.label" maxlength="200" aria-label="Назва тегу" />
              <UInput v-model="tag.color" maxlength="7" aria-label="Колір тегу" />
            </div>
            <div class="dictionary-merge">
              <label :for="`merge-${tag.id}`">Об’єднати з</label>
              <select :id="`merge-${tag.id}`" v-model="mergeTargetBySource[tag.id]">
                <option value="">Оберіть цільовий тег</option>
                <option
                  v-for="target in tags.filter((item) => item.id !== tag.id)"
                  :key="target.id"
                  :value="target.id"
                >
                  {{ target.label }}
                </option>
              </select>
              <UButton
                color="warning"
                variant="soft"
                size="xs"
                :disabled="!mergeTargetBySource[tag.id]"
                :loading="savingKey === `tag:${tag.id}`"
                @click="mergeTag(tag)"
              >
                Об’єднати
              </UButton>
            </div>
            <div class="dictionary-actions">
              <UButton
                color="neutral"
                variant="soft"
                size="xs"
                :loading="savingKey === `tag:${tag.id}`"
                @click="saveTag(tag)"
              >
                Зберегти
              </UButton>
              <UButton
                color="error"
                variant="ghost"
                size="xs"
                :loading="savingKey === `tag:${tag.id}`"
                @click="removeTag(tag)"
              >
                Видалити
              </UButton>
            </div>
          </article>
        </div>
      </UCard>
    </div>
  </main>
</template>

<style scoped>

.news-dictionaries__heading,
.dictionary-heading,
.dictionary-actions,
.dictionary-merge {
  display: flex;
  align-items: center;
}







.news-dictionaries__heading span,
.dictionary-heading small {
  color: var(--ui-text-muted);
}




.dictionary-heading {
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.dictionary-heading > div {
  display: flex;
  align-items: baseline;
  gap: var(--dv-space-2);
}

.dictionary-heading span {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.dictionary-heading h2 {
  margin: 0;
  font-size: var(--dv-text-xl);
}

.dictionary-create {
  display: grid;
  grid-template-columns: minmax(130px, 0.8fr) minmax(180px, 1.4fr) 110px auto;
  gap: var(--dv-space-2);
  align-items: end;
  margin-bottom: var(--dv-space-5);
}

.category-create {
  grid-template-columns: minmax(130px, 0.8fr) minmax(170px, 1fr) minmax(220px, 1.5fr) 110px auto;
}

.dictionary-list {
  display: grid;
  gap: var(--dv-space-2);
}

.dictionary-list article {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr);
  gap: var(--dv-space-2);
  padding: var(--dv-space-3);
  background: var(--ui-bg-muted);
}

/* Dimming the whole row composited its controls down to about 3.2:1. The cue
   stays on the record itself; the actions keep their own contrast. */
.dictionary-list article.inactive > :not(.dictionary-actions) {
  opacity: 0.68;
}

.dictionary-color {
  width: 10px;
  min-height: 42px;
}

.dictionary-fields {
  display: grid;
  grid-template-columns: 0.8fr 1.2fr 100px;
  gap: var(--dv-space-2);
}

.category-fields {
  grid-template-columns: 0.75fr 1fr 1.4fr 100px;
}

.dictionary-actions,
.dictionary-merge {
  grid-column: 2;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
  justify-content: flex-end;
}

.dictionary-merge label {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.dictionary-merge select {
  min-width: 210px;
  min-height: 32px;
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: var(--dv-radius-sm);
  background: var(--ui-bg);
  color: var(--ui-text);
  padding: var(--dv-space-1) var(--dv-space-2);
}

@media (max-width: 900px) {
  .dictionary-create,
  .category-create,
  .dictionary-fields,
  .category-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 620px) {
  .news-dictionaries {
    padding-inline: var(--dv-space-4);
  }



  .dictionary-create,
  .category-create,
  .dictionary-fields,
  .category-fields {
    grid-template-columns: 1fr;
  }

  .dictionary-actions,
  .dictionary-merge {
    align-items: stretch;
    flex-direction: column;
  }

  .dictionary-merge select {
    width: 100%;
  }
}
</style>
