<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type { JobCategory } from '@dosvit/contracts/jobs'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { reactive, ref } from 'vue'
import { useJobsClient } from '../../use-jobs-client'
import JobsAdminNav from '../components/JobsAdminNav.vue'

const client = useJobsClient()
const categoryForms = {
  one: 'категорія',
  few: 'категорії',
  many: 'категорій',
} as const
const { data, error, pending, refresh } = await useAsyncData(
  'jobs-admin-categories',
  () => client.admin.categories.list({ includeInactive: true }),
)
const draft = reactive({ name: '', color: '#d9232e' })
const editing = ref<JobCategory | null>(null)
const edit = reactive({ name: '', color: '#d9232e' })
const saving = ref(false)
const actionError = ref('')
const actionMessage = ref('')
const drafts = useUnsavedChangesRegistry()
drafts.register('job-category-create', draft)
drafts.register('job-category-edit', edit)

const run = async (
  operation: () => Promise<unknown>,
  message: string,
): Promise<void> => {
  saving.value = true
  actionError.value = ''
  actionMessage.value = ''
  try {
    await operation()
    actionMessage.value = message
    await refresh()
  } catch {
    actionError.value =
      'Дію не виконано. Перевірте назву, колір, унікальність та актуальність редакції.'
  } finally {
    saving.value = false
  }
}

const create = (): Promise<void> =>
  run(async () => {
    await client.admin.categories.create({
      name: draft.name.trim(),
      color: draft.color.toLowerCase(),
    })
    Object.assign(draft, { name: '', color: '#d9232e' })
    drafts.markSaved('job-category-create')
  }, 'Категорію створено.')

const beginEdit = (category: JobCategory): void => {
  if (!drafts.canDiscard('job-category-edit')) return
  editing.value = category
  Object.assign(edit, { name: category.name, color: category.color })
  drafts.markSaved('job-category-edit')
}

const update = (): Promise<void> =>
  run(async () => {
    if (!editing.value) return
    await client.admin.categories.update({
      id: editing.value.id,
      expectedRevision: editing.value.revision,
      name: edit.name.trim(),
      color: edit.color.toLowerCase(),
    })
    editing.value = null
    drafts.markSaved('job-category-edit')
  }, 'Категорію оновлено.')

const setActive = (category: JobCategory, active: boolean): Promise<void> =>
  run(
    () =>
      active
        ? client.admin.categories.reactivate({
            id: category.id,
            expectedRevision: category.revision,
          })
        : client.admin.categories.deactivate({
            id: category.id,
            expectedRevision: category.revision,
          }),
    active ? 'Категорію відновлено.' : 'Категорію деактивовано.',
  )
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy job-categories">
    <JobsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Довідники</p><h1 class="dv-page-header__title">Категорії вакансій</h1><span class="dv-page-header__lead">Використані категорії не видаляються: їх можна вимкнути для нових вакансій.</span></div></header>
    <UAlert v-if="error || actionError" color="error" title="Дію не виконано" :description="actionError || 'Категорії не завантажено.'" />
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />
    <div class="dv-layout is-rail-start job-categories__layout">
      <UCard><template #header><h2>Нова категорія</h2></template><form @submit.prevent="create"><UFormField label="Назва" required><UInput v-model="draft.name" maxlength="200" placeholder="Наприклад, Освіта" /></UFormField><UFormField label="Колір" required><div class="job-categories__color"><input v-model="draft.color" type="color" aria-label="Колір категорії" /><UInput v-model="draft.color" maxlength="7" /></div></UFormField><UButton type="submit" :loading="saving">Створити</UButton></form></UCard>
      <section><p aria-live="polite">{{ pending ? 'Оновлюємо…' : `${data?.length ?? 0} ${ukrainianPlural(data?.length ?? 0, categoryForms)}` }}</p><ul><li v-for="category in data ?? []" :key="category.id" :data-inactive="!category.isActive"><i :style="{ background: category.color }" /><div><b>{{ category.name }}</b><small>{{ category.color }}</small></div><span>{{ category.isActive ? 'Активна' : 'Неактивна' }}</span><div><UButton size="sm" color="neutral" variant="ghost" @click="beginEdit(category)">Змінити</UButton><UButton size="sm" :color="category.isActive ? 'error' : 'success'" variant="ghost" @click="setActive(category, !category.isActive)">{{ category.isActive ? 'Вимкнути' : 'Відновити' }}</UButton></div></li></ul></section>
    </div>
    <UModal :open="editing !== null" title="Редагування категорії" @update:open="editing = null"><template #body><form class="job-categories__modal" @submit.prevent="update"><UFormField label="Назва"><UInput v-model="edit.name" maxlength="200" /></UFormField><UFormField label="Колір"><div class="job-categories__color"><input v-model="edit.color" type="color" /><UInput v-model="edit.color" maxlength="7" /></div></UFormField><div><UButton type="button" color="neutral" variant="outline" @click="editing = null">Скасувати</UButton><UButton type="submit" :loading="saving">Зберегти</UButton></div></form></template></UModal>
  </main>
</template>

<style scoped>
.job-categories > header p,.job-categories > header h1,.job-categories > header span,.job-categories h2 { margin: 0; }
.job-categories > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.job-categories > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.job-categories > header span,.job-categories__layout > section > p { color: var(--ui-text-muted); }

.job-categories form,.job-categories__modal { display: grid; gap: var(--dv-space-3); }
.job-categories__color { display: grid; grid-template-columns: 2.5rem minmax(0, 1fr); gap: var(--dv-space-2); }
.job-categories__color input[type='color'] { width: 2.5rem; height: 2.2rem; border: var(--dv-border-width) solid var(--ui-border); }
.job-categories__layout section > p { margin: 0 0 var(--dv-space-2); font-size: var(--dv-text-xs); }
.job-categories ul { display: grid; margin: 0; padding: 0; overflow: hidden; background: var(--ui-bg); border: var(--dv-border-width) solid var(--ui-border); border-radius: .55rem; list-style: none; }
.job-categories li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: var(--dv-space-3); align-items: center; padding: var(--dv-space-3); border-bottom: var(--dv-border-width) solid var(--ui-border); }
.job-categories li[data-inactive='true'] { background: var(--ui-bg-elevated); box-shadow: inset 3px 0 var(--dv-text-muted); }
.job-categories li > i { width: .75rem; height: .75rem; border-radius: 50%; }
.job-categories li small { display: block; margin-top: var(--dv-space-1); color: var(--ui-text-muted); }
.job-categories li > span { color: var(--ui-text-muted); font-size: var(--dv-text-2xs); }
.job-categories li > div:last-child,.job-categories__modal > div:last-child { display: flex; gap: var(--dv-space-1); }
.job-categories li > div:last-child { white-space: nowrap; }
.job-categories__modal > div:last-child { justify-content: end; }
@media (max-width: 600px) { .job-categories li { grid-template-columns: auto minmax(0, 1fr); } .job-categories li > span,.job-categories li > div:last-child { grid-column: 2; } }
</style>
