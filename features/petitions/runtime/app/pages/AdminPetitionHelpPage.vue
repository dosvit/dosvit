<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { PetitionWriteDocument } from '@dosvit/contracts/petitions'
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
  'petitions-admin-help',
  () => client.admin.help.get({}),
)
const revision = ref(initial.value?.revision ?? 0)
const content = ref<PetitionWriteDocument>(
  structuredClone(initial.value?.content ?? { type: 'doc', content: [] }),
)
const version = ref(initial.value?.version ?? 'v1')
const effectiveAt = ref(
  petitionLocalDateTime(initial.value?.effectiveAt ?? null),
)
const saving = ref(false)
const actionError = ref('')
const actionMessage = ref('')
const { markSaved } = useUnsavedChanges(
  computed(() => ({
    content: content.value,
    version: version.value,
    effectiveAt: effectiveAt.value,
  })),
)

const save = async (): Promise<void> => {
  saving.value = true
  actionError.value = ''
  actionMessage.value = ''
  try {
    const saved = await client.admin.help.update({
      expectedRevision: revision.value,
      data: {
        content: content.value,
        version: version.value.trim(),
        effectiveAt: petitionIsoDateTime(effectiveAt.value),
      },
    })
    revision.value = saved.revision
    markSaved()
    actionMessage.value = 'Правила оновлено.'
  } catch {
    actionError.value =
      'Правила не збережено. Перевірте текст, версію й дату або оновіть запис.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy petition-help-admin">
    <PetitionsAdminNav />
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Публічна довідка</p><h1 class="dv-page-header__title">Правила та допомога</h1><span class="dv-page-header__lead">Текст сторінки правил і довідкового блоку в огляді петицій.</span></div></header>
    <UAlert v-if="loadError || actionError" color="error" title="Зміни не збережено" :description="actionError || 'Правила не завантажено.'" />
    <UAlert v-if="actionMessage" color="success" title="Готово" :description="actionMessage" />
    <UCard><form @submit.prevent="save"><div class="petition-help-admin__meta"><UFormField label="Редакція правил" required><UInput v-model="version" maxlength="100" /></UFormField><UFormField label="Чинна від" required><UInput v-model="effectiveAt" type="datetime-local" /></UFormField></div><UFormField label="Текст правил" required><RichTextEditor v-model="content" /></UFormField><footer><span aria-live="polite">{{ actionMessage || actionError }}</span><div><UButton to="/petitions/rules" target="_blank" color="neutral" variant="outline">Переглянути публічну сторінку</UButton><UButton type="submit" :loading="saving">Зберегти</UButton></div></footer></form></UCard>
  </main>
</template>

<style scoped>
.petition-help-admin > header p,.petition-help-admin > header h1,.petition-help-admin > header span { margin: 0; }
.petition-help-admin > header p { color: var(--ui-primary); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.petition-help-admin > header h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.petition-help-admin > header span { color: var(--ui-text-muted); }
.petition-help-admin form { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--dv-space-4); }
.petition-help-admin__meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--dv-space-3); }
.petition-help-admin footer,.petition-help-admin footer > div { display: flex; gap: var(--dv-space-2); align-items: center; justify-content: space-between; }
.petition-help-admin footer > span { color: var(--ui-text-muted); font-size: var(--dv-text-xs); }
@media (max-width: 600px) { .petition-help-admin__meta { grid-template-columns: minmax(0, 1fr); } .petition-help-admin footer { align-items: start; flex-direction: column; } }
</style>
