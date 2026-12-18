<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { JobSettingsWrite } from '@dosvit/contracts/jobs'
import { useAsyncData } from 'nuxt/app'
import { ref } from 'vue'
import { useJobsClient } from '../../use-jobs-client'
import JobsAdminNav from '../components/JobsAdminNav.vue'

const client = useJobsClient()
const { data: initial, error: loadError } = await useAsyncData(
  'jobs-admin-settings',
  () => client.admin.settings.get({}),
)
const revision = ref(initial.value?.revision ?? 0)
const draft = ref<JobSettingsWrite>(
  initial.value
    ? {
        addressMode: initial.value.addressMode,
        addressFields: structuredClone(initial.value.addressFields),
        requireBirthDate: initial.value.requireBirthDate,
        requirePhone: initial.value.requirePhone,
        requireEmail: initial.value.requireEmail,
      }
    : {
        addressMode: 'none',
        addressFields: {
          latitude: false,
          longitude: false,
          postcode: false,
          country: false,
          countryCode: false,
          locality: false,
          region: false,
          district: false,
          street: false,
          building: false,
          apartment: false,
        },
        requireBirthDate: false,
        requirePhone: false,
        requireEmail: false,
      },
)
const saving = ref(false)
const actionError = ref('')
const actionMessage = ref('')
const { markSaved } = useUnsavedChanges(draft)

const setCoordinateRequirement = (value: boolean | 'indeterminate'): void => {
  const required = value === true
  draft.value.addressFields.latitude = required
  draft.value.addressFields.longitude = required
}

const save = async (): Promise<void> => {
  saving.value = true
  actionError.value = ''
  actionMessage.value = ''
  try {
    const saved = await client.admin.settings.update({
      expectedRevision: revision.value,
      data: draft.value,
    })
    revision.value = saved.revision
    markSaved()
    actionMessage.value = 'Вимоги до профілю збережено.'
  } catch {
    actionError.value =
      'Налаштування не збережено. Перевірте поля або оновіть сторінку після конфлікту.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy job-settings">
    <JobsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Допуск до подання</p><h1 class="dv-page-header__title">Вимоги до профілю</h1><span class="dv-page-header__lead">Сервер перевіряє ці дані під час подання заявки. Налаштування не змінюють уже створені знімки кандидатів.</span></div></header>
    <UAlert v-if="loadError || actionError" color="error" title="Налаштування не збережено" :description="actionError || 'Дані не завантажено.'" />
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />
    <form @submit.prevent="save">
      <UCard><template #header><h2>Основні дані</h2></template><div class="job-settings__checks"><UCheckbox v-model="draft.requireBirthDate" label="Вимагати дату народження" /><UCheckbox v-model="draft.requirePhone" label="Вимагати телефон" /><UCheckbox v-model="draft.requireEmail" label="Вимагати email" /></div></UCard>
      <UCard><template #header><h2>Адреса кандидата</h2></template><UFormField label="Яка адреса потрібна"><USelect v-model="draft.addressMode" value-key="value" :items="[{ value: 'registration', label: 'Реєстрації' }, { value: 'living', label: 'Проживання' }, { value: 'either', label: 'Будь-яка з двох' }, { value: 'both', label: 'Обидві адреси' }, { value: 'none', label: 'Не вимагати адресу' }]" /></UFormField><div class="job-settings__fields" :data-disabled="draft.addressMode === 'none'"><UCheckbox v-model="draft.addressFields.country" label="Країна" :disabled="draft.addressMode === 'none'" /><UCheckbox v-model="draft.addressFields.countryCode" label="Код країни" :disabled="draft.addressMode === 'none'" /><UCheckbox v-model="draft.addressFields.region" label="Область" :disabled="draft.addressMode === 'none'" /><UCheckbox v-model="draft.addressFields.district" label="Район" :disabled="draft.addressMode === 'none'" /><UCheckbox v-model="draft.addressFields.locality" label="Населений пункт" :disabled="draft.addressMode === 'none'" /><UCheckbox v-model="draft.addressFields.street" label="Вулиця" :disabled="draft.addressMode === 'none'" /><UCheckbox v-model="draft.addressFields.building" label="Будинок" :disabled="draft.addressMode === 'none'" /><UCheckbox v-model="draft.addressFields.apartment" label="Квартира" :disabled="draft.addressMode === 'none'" /><UCheckbox v-model="draft.addressFields.postcode" label="Поштовий індекс" :disabled="draft.addressMode === 'none'" /><UCheckbox :model-value="draft.addressFields.latitude" label="Координати" :disabled="draft.addressMode === 'none'" @update:model-value="setCoordinateRequirement" /></div><p>Широта і довгота завжди вимагаються разом.</p></UCard>
      <footer><span aria-live="polite">{{ actionMessage || actionError }}</span><UButton type="submit" :loading="saving">Зберегти налаштування</UButton></footer>
    </form>
  </main>
</template>

<style scoped>
.job-settings > header p,.job-settings > header h1,.job-settings > header span,.job-settings h2 { margin: 0; }
.job-settings > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.job-settings > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.job-settings > header span,.job-settings form footer,.job-settings form :deep(.rounded-lg) > p { color: var(--ui-text-muted); }
.job-settings form { display: grid; gap: var(--dv-space-4); }
.job-settings__checks { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-3); }
.job-settings__fields { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-3); margin-top: var(--dv-space-4); padding-top: var(--dv-space-4); border-top: var(--dv-border-width) solid var(--ui-border); }
.job-settings__fields[data-disabled='true'] { opacity: .55; }
.job-settings form :deep(.rounded-lg) > p { margin: var(--dv-space-4) 0 0; font-size: var(--dv-text-xs); }
.job-settings footer { display: flex; align-items: center; justify-content: space-between; font-size: var(--dv-text-xs); }
@media (max-width: 650px) { .job-settings__checks,.job-settings__fields { grid-template-columns: 1fr; } }
</style>
