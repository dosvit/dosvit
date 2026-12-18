<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData } from 'nuxt/app'
import { ref } from 'vue'
import { useSurveyClient } from '../../use-survey-client'
import SurveyAdminNav from '../components/SurveyAdminNav.vue'

const client = useSurveyClient()
const { data, error, refresh } = await useAsyncData('survey-admin-about', () =>
  client.admin.about.get({}),
)
const content = ref(data.value ? structuredClone(data.value.content) : null)
const saving = ref(false)
const saveError = ref('')
const saved = ref(false)
const { markSaved } = useUnsavedChanges(content)
markSaved()

const resetContent = (): void => {
  if (data.value) {
    content.value = structuredClone(data.value.content)
    markSaved()
  }
}

const save = async (): Promise<void> => {
  if (!data.value || !content.value) return
  saving.value = true
  saveError.value = ''
  saved.value = false
  try {
    await client.admin.about.update({
      expectedRevision: data.value.revision,
      content: content.value,
    })
    await refresh()
    if (data.value) {
      content.value = structuredClone(data.value.content)
      markSaved()
    }
    saved.value = true
  } catch {
    saveError.value =
      'Зміни не збережено. Можливо, сторінку вже оновив інший редактор.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy survey-admin-about">
    <SurveyAdminNav />
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Пояснення для мешканців</p>
        <h1 class="dv-page-header__title">Про опитування</h1>
        <span class="dv-page-header__lead">Цей текст показується на публічній сторінці розділу.</span>
      </div>
      <UButton to="/survey" color="neutral" variant="ghost">До списку</UButton>
    </header>

    <UAlert
      v-if="error"
      color="error"
      title="Текст не завантажено"
      description="Перевірте право на читання Survey."
    />
    <UAlert v-if="saveError" color="error" title="Не збережено" :description="saveError" />
    <UAlert
      v-if="saved"
      color="success"
      title="Збережено"
      description="Публічна сторінка вже використовує новий текст."
    />

    <form v-if="data && content" @submit.prevent="save">
      <UCard>
        <template #header>
          <div class="survey-admin-about__card-title">
            <div>
              <h2>Зміст сторінки</h2>
              <p>Цей текст відображається на публічній сторінці опитувань.</p>
            </div>
            <UButton to="/survey/about" target="_blank" color="neutral" variant="soft" size="sm">
              Відкрити публічну
            </UButton>
          </div>
        </template>
        <UFormField label="Текст" required>
          <RichTextEditor v-model="content" />
        </UFormField>
      </UCard>
      <footer>
        <UButton type="button" color="neutral" variant="outline" @click="resetContent">
          Скасувати зміни
        </UButton>
        <UButton type="submit" :loading="saving">Зберегти</UButton>
      </footer>
    </form>
  </main>
</template>

<style scoped>

.survey-admin-about > header,
.survey-admin-about__card-title {
  display: flex;
  gap: var(--dv-space-5);
  align-items: end;
  justify-content: space-between;
}

.survey-admin-about > header p,
.survey-admin-about > header h1,
.survey-admin-about > header span,
.survey-admin-about__card-title h2,
.survey-admin-about__card-title p {
  margin: 0;
}

.survey-admin-about > header p {
  color: var(--ui-primary);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.survey-admin-about > header h1 {
  margin: var(--dv-space-1) 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.survey-admin-about > header span,
.survey-admin-about__card-title p {
  color: var(--ui-text-muted);
}

.survey-admin-about form {
  display: grid;
  gap: var(--dv-space-4);
}

.survey-admin-about__card-title {
  align-items: center;
}

.survey-admin-about__card-title h2 {
  font-size: var(--dv-text-xl);
}

.survey-admin-about__card-title p {
  margin-top: var(--dv-space-1);
  font-size: var(--dv-text-xs);
}

.survey-admin-about form > footer {
  position: sticky;
  bottom: 0.75rem;
  display: flex;
  gap: var(--dv-space-2);
  justify-content: flex-end;
  padding: var(--dv-space-3);
  background: color-mix(in srgb, var(--ui-bg) 94%, transparent);
  border: var(--dv-border-width) solid var(--ui-border);
  border-radius: 0.55rem;
}

@media (max-width: 620px) {
  .survey-admin-about > header,
  .survey-admin-about__card-title {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
