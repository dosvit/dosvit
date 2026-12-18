<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type { SurveyCategory } from '@dosvit/contracts/survey'
import { ukrainianPlural } from '@dosvit/localization'
import { useAsyncData } from 'nuxt/app'
import { reactive, ref } from 'vue'
import { useSurveyClient } from '../../use-survey-client'
import SurveyAdminNav from '../components/SurveyAdminNav.vue'

const client = useSurveyClient()
const recordForms = {
  one: 'запис',
  few: 'записи',
  many: 'записів',
} as const
const { data, error, pending, refresh } = await useAsyncData(
  'survey-admin-categories',
  () => client.admin.categories.list({ includeInactive: true }),
)
const creating = reactive({
  name: '',
  slug: '',
  color: '#d9232e' as string | null,
})
const editing = ref<SurveyCategory | null>(null)
const editDraft = reactive({ name: '', slug: '', color: null as string | null })
const actionError = ref('')
const saving = ref(false)
const drafts = useUnsavedChangesRegistry()
drafts.register('survey-category-create', creating)
drafts.register('survey-category-edit', editDraft)

const beginEdit = (category: SurveyCategory): void => {
  if (!drafts.canDiscard('survey-category-edit')) return
  editing.value = category
  editDraft.name = category.name
  editDraft.slug = category.slug
  editDraft.color = category.color
  drafts.markSaved('survey-category-edit')
}

const create = async (): Promise<void> => {
  actionError.value = ''
  saving.value = true
  try {
    await client.admin.categories.create({
      name: creating.name.trim(),
      slug: creating.slug.trim().toLowerCase(),
      color: creating.color,
    })
    creating.name = ''
    creating.slug = ''
    creating.color = '#d9232e'
    drafts.markSaved('survey-category-create')
    await refresh()
  } catch {
    actionError.value =
      'Категорію не створено. Перевірте назву, slug і унікальність.'
  } finally {
    saving.value = false
  }
}

const update = async (): Promise<void> => {
  if (!editing.value) return
  actionError.value = ''
  saving.value = true
  try {
    await client.admin.categories.update({
      id: editing.value.id,
      expectedRevision: editing.value.revision,
      name: editDraft.name.trim(),
      slug: editDraft.slug.trim().toLowerCase(),
      color: editDraft.color,
    })
    editing.value = null
    drafts.markSaved('survey-category-edit')
    await refresh()
  } catch {
    actionError.value = 'Зміни не збережено. Оновіть список і спробуйте ще раз.'
  } finally {
    saving.value = false
  }
}

const archive = async (category: SurveyCategory): Promise<void> => {
  if (!globalThis.confirm(`Архівувати категорію «${category.name}»?`)) return
  actionError.value = ''
  try {
    await client.admin.categories.archive({
      id: category.id,
      expectedRevision: category.revision,
    })
    await refresh()
  } catch {
    actionError.value =
      'Категорію не архівовано. Вона може використовуватися чернеткою або вже змінена.'
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy survey-categories">
    <SurveyAdminNav />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Довідник</p>
        <h1 class="dv-page-header__title">Категорії опитувань</h1>
        <span class="dv-page-header__lead">Колір допомагає швидко впізнати тему в публічному каталозі.</span>
      </div>
      <UButton to="/survey" color="neutral" variant="ghost">До опитувань</UButton>
    </header>

    <UAlert v-if="error" color="error" title="Категорії не завантажено" />
    <UAlert v-if="actionError" color="error" title="Дію не виконано" :description="actionError" />

    <div class="dv-layout survey-categories__layout">
      <UCard>
        <template #header><h2>Нова категорія</h2></template>
        <form class="dv-form survey-categories__form" @submit.prevent="create">
          <UFormField label="Назва" required>
            <UInput v-model="creating.name" maxlength="200" />
          </UFormField>
          <UFormField label="Slug" required hint="латиниця, цифри, - або _">
            <UInput v-model="creating.slug" maxlength="160" placeholder="miskyi-prostir" />
          </UFormField>
          <UFormField label="Колір">
            <div class="survey-categories__color">
              <input v-model="creating.color" type="color" aria-label="Колір нової категорії" />
              <UInput v-model="creating.color" maxlength="7" placeholder="#d9232e" />
              <UButton type="button" color="neutral" variant="ghost" @click="creating.color = null">
                Без кольору
              </UButton>
            </div>
          </UFormField>
          <UButton type="submit" :loading="saving" :disabled="!creating.name.trim() || !creating.slug.trim()">
            Створити
          </UButton>
        </form>
      </UCard>

      <section aria-labelledby="survey-category-list-title">
        <header>
          <h2 id="survey-category-list-title">Усі категорії</h2>
          <span>
            {{
              pending
                ? 'Оновлюємо…'
                : `${data?.length ?? 0} ${ukrainianPlural(data?.length ?? 0, recordForms)}`
            }}
          </span>
        </header>
        <ul>
          <li v-for="category in data ?? []" :key="category.id" :data-inactive="!category.isActive">
            <i :style="{ background: category.color ?? '#afb3b4' }" />
            <div>
              <b>{{ category.name }}</b>
              <small>{{ category.slug }}</small>
            </div>
            <span>{{ category.isActive ? 'Активна' : 'Архів' }}</span>
            <div>
              <UButton
                size="sm"
                color="neutral"
                variant="ghost"
                :disabled="!category.isActive"
                @click="beginEdit(category)"
              >
                Змінити
              </UButton>
              <UButton
                size="sm"
                color="error"
                variant="ghost"
                :disabled="!category.isActive"
                @click="archive(category)"
              >
                Архівувати
              </UButton>
            </div>
          </li>
        </ul>
      </section>
    </div>

    <UModal :open="editing !== null" title="Редагування категорії" @update:open="editing = null">
      <template #body>
        <form class="dv-form survey-categories__form" @submit.prevent="update">
          <UFormField label="Назва" required><UInput v-model="editDraft.name" maxlength="200" /></UFormField>
          <UFormField label="Slug" required><UInput v-model="editDraft.slug" maxlength="160" /></UFormField>
          <UFormField label="Колір">
            <div class="survey-categories__color">
              <input v-model="editDraft.color" type="color" aria-label="Колір категорії" />
              <UInput v-model="editDraft.color" maxlength="7" />
              <UButton type="button" color="neutral" variant="ghost" @click="editDraft.color = null">
                Без кольору
              </UButton>
            </div>
          </UFormField>
          <div class="survey-categories__modal-actions">
            <UButton type="button" color="neutral" variant="outline" @click="editing = null">Скасувати</UButton>
            <UButton type="submit" :loading="saving">Зберегти</UButton>
          </div>
        </form>
      </template>
    </UModal>
  </main>
</template>

<style scoped>

.survey-categories > header,
.survey-categories__layout > section > header {
  display: flex;
  gap: var(--dv-space-5);
  align-items: end;
  justify-content: space-between;
}

.survey-categories > header p,
.survey-categories > header h1,
.survey-categories > header span,
.survey-categories h2 {
  margin: 0;
}

.survey-categories > header p {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-categories > header h1 {
  margin: var(--dv-space-1) 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.survey-categories > header span,
.survey-categories__layout > section > header span {
  color: var(--ui-text-muted);
}



.survey-categories__form {
  display: grid;
  gap: var(--dv-space-4);
}

.survey-categories__color {
  display: grid;
  grid-template-columns: 2.6rem 1fr auto;
  gap: var(--dv-space-2);
  align-items: center;
}

.survey-categories__color input[type='color'] {
  width: 2.6rem;
  height: 2.2rem;
  padding: var(--dv-space-1);
  background: transparent;
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.3rem;
}

.survey-categories__layout > section {
  display: grid;
  gap: var(--dv-space-3);
}

.survey-categories__layout ul {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  overflow: hidden;
  background: var(--ui-bg);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.55rem;
  list-style: none;
}

.survey-categories__layout li {
  display: grid;
  grid-template-columns: auto 1fr auto auto;
  gap: var(--dv-space-3);
  align-items: center;
  padding: var(--dv-space-3);
  border-bottom: var(--dv-border-width) solid var(--ui-border);
}

.survey-categories__layout li:last-child {
  border-bottom: 0;
}

.survey-categories__layout li[data-inactive='true'] {
  opacity: 0.6;
}

.survey-categories__layout li > i {
  width: 0.75rem;
  height: 2.5rem;
  border-radius: 999px;
}

.survey-categories__layout li > div:nth-child(2) {
  display: grid;
  gap: var(--dv-space-1);
}

.survey-categories__layout li small,
.survey-categories__layout li > span {
  color: var(--ui-text-muted);
  font-size: var(--dv-text-2xs);
}

.survey-categories__layout li > div:last-child,
.survey-categories__modal-actions {
  display: flex;
  gap: var(--dv-space-1);
}

.survey-categories__modal-actions {
  justify-content: flex-end;
}

@media (max-width: 780px) {

}

@media (max-width: 600px) {
  .survey-categories > header {
    align-items: flex-start;
    flex-direction: column;
  }

  .survey-categories__layout li {
    grid-template-columns: auto 1fr;
  }

  .survey-categories__layout li > span,
  .survey-categories__layout li > div:last-child {
    grid-column: 2;
  }
}
</style>
