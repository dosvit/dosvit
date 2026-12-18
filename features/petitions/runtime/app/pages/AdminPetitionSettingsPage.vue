<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { PetitionSettingsWrite } from '@dosvit/contracts/petitions'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData } from 'nuxt/app'
import { computed, ref } from 'vue'
import {
  petitionIsoDateTime,
  petitionLocalDateTime,
} from '../../petitions-view'
import { usePetitionsClient } from '../../use-petitions-client'
import PetitionsAdminNav from '../components/PetitionsAdminNav.vue'

const client = usePetitionsClient()
const { data: initial, error: loadError } = await useAsyncData(
  'petitions-admin-settings',
  async () => {
    const [settings, references] = await Promise.all([
      client.admin.settings.get({}),
      client.admin.references({}),
    ])
    return { settings, references }
  },
)

const currentRevision = ref(initial.value?.settings.revision ?? 0)
const effectiveAt = ref(
  petitionLocalDateTime(initial.value?.settings.consent.effectiveAt ?? null),
)
const draft = ref<PetitionSettingsWrite>({
  requiredSignatureCount: initial.value?.settings.requiredSignatureCount ?? 100,
  signatureDurationDays: initial.value?.settings.signatureDurationDays ?? 90,
  profileRequirements: structuredClone(
    initial.value?.settings.profileRequirements ?? {
      addressMode: 'either',
      requireBirthDate: true,
      requirePhone: true,
      requireEmail: true,
      prohibitAuthorSignature: true,
    },
  ),
  consent: {
    content: structuredClone(
      initial.value?.settings.consent.content ?? { type: 'doc', content: [] },
    ),
    version: initial.value?.settings.consent.version ?? 'v1',
    effectiveAt:
      initial.value?.settings.consent.effectiveAt ?? new Date().toISOString(),
  },
  relatedNewsIds:
    initial.value?.settings.relatedNews.map((item) => item.id) ?? [],
  relatedDocumentIds:
    initial.value?.settings.relatedDocuments.map((item) => item.id) ?? [],
  moderationReminderHours:
    initial.value?.settings.moderationReminderHours ?? null,
  responseReminderHours: initial.value?.settings.responseReminderHours ?? null,
})
const saving = ref(false)
const actionError = ref('')
const actionMessage = ref('')
const { markSaved } = useUnsavedChanges(
  computed(() => ({ draft: draft.value, effectiveAt: effectiveAt.value })),
)

const save = async (): Promise<void> => {
  actionError.value = ''
  actionMessage.value = ''
  saving.value = true
  try {
    draft.value.consent.effectiveAt = petitionIsoDateTime(effectiveAt.value)
    const saved = await client.admin.settings.update({
      expectedRevision: currentRevision.value,
      data: draft.value,
    })
    currentRevision.value = saved.revision
    markSaved()
    actionMessage.value = 'Налаштування збережено.'
  } catch {
    actionError.value =
      'Налаштування не збережено. Перевірте значення або оновіть сторінку після конфлікту.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy petition-settings">
    <PetitionsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Політика участі</p><h1 class="dv-page-header__title">Налаштування петицій</h1><span class="dv-page-header__lead">Зміни застосовуються до нових петицій; оприлюднені записи зберігають власний поріг і термін.</span></div></header>
    <UAlert v-if="loadError || actionError" color="error" title="Налаштування не збережено" :description="actionError || 'Дані не завантажено.'" />
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />
    <form @submit.prevent="save">
      <UCard><template #header><h2>Поріг і термін</h2></template><div class="dv-grid petition-settings__grid"><UFormField label="Необхідно підписів" required><UInput v-model.number="draft.requiredSignatureCount" type="number" min="1" max="10000000" /></UFormField><UFormField label="Днів на збір" required><UInput v-model.number="draft.signatureDurationDays" type="number" min="1" max="3650" /></UFormField><UFormField label="Нагадати про модерацію через, год"><UInput v-model.number="draft.moderationReminderHours" type="number" min="1" :max="24 * 365" /></UFormField><UFormField label="Нагадати про відповідь через, год"><UInput v-model.number="draft.responseReminderHours" type="number" min="1" :max="24 * 365" /></UFormField></div></UCard>
      <UCard><template #header><h2>Вимоги до профілю</h2></template><div class="dv-grid petition-settings__grid"><UFormField label="Адреса"><USelect v-model="draft.profileRequirements.addressMode" value-key="value" :items="[{ label: 'Реєстрація', value: 'registration' }, { label: 'Проживання', value: 'living' }, { label: 'Будь-яка', value: 'either' }, { label: 'Обидві', value: 'both' }, { label: 'Не вимагати', value: 'none' }]" /></UFormField><UCheckbox v-model="draft.profileRequirements.requireBirthDate" label="Вимагати дату народження" /><UCheckbox v-model="draft.profileRequirements.requirePhone" label="Вимагати телефон" /><UCheckbox v-model="draft.profileRequirements.requireEmail" label="Вимагати email" /><UCheckbox v-model="draft.profileRequirements.prohibitAuthorSignature" label="Автор не підписує власну петицію" /></div></UCard>
      <UCard><template #header><h2>Текст згоди підписанта</h2></template><div class="dv-grid petition-settings__grid"><UFormField label="Редакція згоди" required><UInput v-model="draft.consent.version" maxlength="100" /></UFormField><UFormField label="Чинна від" required><UInput v-model="effectiveAt" type="datetime-local" /></UFormField></div><div class="petition-settings__editor"><RichTextEditor v-model="draft.consent.content" /></div></UCard>
      <UCard><template #header><h2>Пов’язані матеріали</h2></template><div class="dv-grid petition-settings__grid"><UFormField label="Новини"><USelect v-model="draft.relatedNewsIds" multiple value-key="value" placeholder="Не обрано" :items="(initial?.references.news ?? []).map((item) => ({ label: item.title, value: item.id }))" /></UFormField><UFormField label="Документи"><USelect v-model="draft.relatedDocumentIds" multiple value-key="value" placeholder="Не обрано" :items="(initial?.references.documents ?? []).map((item) => ({ label: item.title, value: item.id }))" /></UFormField></div></UCard>
      <footer><span aria-live="polite">{{ actionMessage || actionError }}</span><UButton type="submit" :loading="saving">Зберегти налаштування</UButton></footer>
    </form>
  </main>
</template>

<style scoped>
.petition-settings > header p,.petition-settings > header h1,.petition-settings > header span,.petition-settings h2 { margin: 0; }
.petition-settings > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petition-settings > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.petition-settings > header span { color: var(--ui-text-muted); }
.petition-settings form { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--dv-space-4); }
.petition-settings__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--dv-space-4); align-items: end; }
.petition-settings__editor { margin-top: var(--dv-space-4); }
.petition-settings footer { display: flex; align-items: center; justify-content: space-between; color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
@media (max-width: 650px) { .petition-settings__grid { grid-template-columns: minmax(0, 1fr); } }
</style>
