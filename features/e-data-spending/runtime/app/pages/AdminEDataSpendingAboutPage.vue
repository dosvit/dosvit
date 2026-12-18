<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData, useHead } from 'nuxt/app'
import { ref } from 'vue'

import { useEDataSpendingClient } from '../../use-e-data-spending-client'
import EDataSpendingAdminNav from '../components/EDataSpendingAdminNav.vue'

const client = useEDataSpendingClient()
const { data, error, pending, refresh } = await useAsyncData(
  'e-data-spending-admin-about',
  () => client.admin.getAbout({}),
)
const fallback: TiptapDocument = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
}
const content = ref<TiptapDocument>(
  structuredClone(data.value?.document ?? fallback),
)
const saving = ref(false)
const message = ref('')
const { markSaved } = useUnsavedChanges(content)
markSaved()

const reset = (): void => {
  content.value = structuredClone(data.value?.document ?? fallback)
  markSaved()
  message.value = ''
}
const save = async (): Promise<void> => {
  if (!data.value) return
  saving.value = true
  message.value = ''
  try {
    await client.admin.updateAbout({
      expectedRevision: data.value.revision,
      document: content.value,
    })
    await refresh()
    reset()
    message.value = 'Текст збережено.'
  } catch {
    message.value =
      'Не вдалося зберегти. Оновіть сторінку: текст міг змінити інший редактор.'
  } finally {
    saving.value = false
  }
}
useHead({ title: 'Про використання коштів · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy about-admin"><header class="dv-page-header"><div class="dv-page-header__text"><div><p class="dv-page-header__eyebrow">Прозорі фінанси</p><h1 class="dv-page-header__title">Про розділ</h1><span class="dv-page-header__lead">Поясніть мешканцям, які дані публікує цей розділ і як ними користуватися.</span></div></div></header><EDataSpendingAdminNav /><p v-if="pending" class="state">Завантажуємо текст…</p><section v-else-if="error" class="state" role="alert"><h2>Текст не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section><form v-else-if="data" @submit.prevent="save"><header><div><h2>Пояснення для мешканців</h2></div><a href="/e-data-spending/about" target="_blank">Відкрити публічну <UIcon name="i-lucide-external-link" aria-hidden="true" /></a></header><RichTextEditor v-model="content" /><footer><span aria-live="polite">{{ message }}</span><div><button type="button" class="secondary" @click="reset">Скасувати зміни</button><button type="submit" :disabled="saving">{{ saving ? 'Зберігаємо…' : 'Зберегти' }}</button></div></footer></form></main>
</template>

<style scoped>.about-admin > header p { margin: 0; color: var(--dv-text); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }.about-admin h1 { margin: var(--dv-space-1) 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }.about-admin > header span, form header p { color: var(--dv-text-muted); }.about-admin form { display: grid; gap: var(--dv-space-4); padding: var(--dv-space-5); border: var(--dv-border-width) solid var(--dv-border); }.about-admin form > header, .about-admin form > footer, .about-admin form > footer div { display: flex; justify-content: space-between; gap: var(--dv-space-4); align-items: center; }.about-admin form h2, .about-admin form p { margin: 0; }.about-admin form a { color: var(--dv-text); font-weight: var(--dv-weight-bold); }.about-admin button, .state button { min-height: 2.7rem; padding: var(--dv-space-2) var(--dv-space-3); border: 0; color: var(--dv-accent-contrast); background: var(--dv-accent); font: inherit; font-weight: var(--dv-weight-bold); }.about-admin button.secondary { color: var(--dv-text-subtle); background: var(--dv-surface-sunken); }.about-admin button:disabled { opacity: .55; }.state { padding: var(--dv-space-16) var(--dv-space-8); border: 1px dashed var(--dv-border-strong); text-align: center; }
@media (max-width: 42rem) { .about-admin form > header, .about-admin form > footer { align-items: stretch; flex-direction: column; } }
</style>
