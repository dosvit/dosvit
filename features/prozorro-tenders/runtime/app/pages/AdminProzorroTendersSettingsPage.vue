<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, nextTick, ref, watchEffect } from 'vue'

import { useProzorroTendersClient } from '../../use-prozorro-tenders-client'
import ProzorroAdminNav from '../components/ProzorroAdminNav.vue'

const client = useProzorroTendersClient()
const { loadDocumentTags } = createVueSafeClientFacade({
  loadDocumentTags: useDosvitContractClient().documents.tags.references,
})
const relatedDocumentsTagId = ref('')
const feedback = ref('')
const saving = ref(false)

const { data, error, pending, refresh } = await useAsyncData(
  'prozorro-tenders-admin-settings',
  () => client.admin.overview({}),
)
const { data: documentTags } = await useAsyncData(
  'prozorro-tenders-document-tags',
  async () => {
    try {
      return await loadDocumentTags({})
    } catch {
      return []
    }
  },
)

watchEffect(() => {
  relatedDocumentsTagId.value = data.value?.settings.relatedDocumentsTagId ?? ''
})
const { markSaved } = useUnsavedChanges(relatedDocumentsTagId)
markSaved()

const documentTagOptions = computed(() => {
  const selectedId = relatedDocumentsTagId.value
  const options = (documentTags.value ?? []).filter(
    (tag) => tag.isActive || tag.id === selectedId,
  )
  if (selectedId && !options.some((tag) => tag.id === selectedId)) {
    return [
      {
        id: selectedId,
        title: 'Поточний тег недоступний',
        color: null,
        isActive: false,
      },
      ...options,
    ]
  }
  return options
})

const save = async (): Promise<void> => {
  if (!data.value) {
    return
  }
  saving.value = true
  feedback.value = ''
  try {
    const updated = await client.admin.updateSettings({
      expectedRevision: data.value.settings.revision,
      relatedDocumentsTagId: relatedDocumentsTagId.value.trim() || null,
    })
    data.value = { ...data.value, settings: updated }
    await nextTick()
    markSaved()
    feedback.value = 'Налаштування збережено.'
  } catch {
    feedback.value = 'Не вдалося зберегти. Оновіть сторінку й повторіть.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Налаштування Prozorro · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy prozorro-settings">
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Конфігурація</p><h1 class="dv-page-header__title">Налаштування Prozorro</h1></div></header>
    <ProzorroAdminNav />
    <p v-if="pending" class="state">Завантажуємо налаштування…</p>
    <section v-else-if="error" class="state" role="alert"><h2>Налаштування не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section>
    <form v-else-if="data" @submit.prevent="save">
      <div>
        <label for="related-documents-tag">Тег пов’язаних документів</label>
        <select
          id="related-documents-tag"
          v-model="relatedDocumentsTagId"
        >
          <option value="">Не показувати пов’язані документи</option>
          <option
            v-for="tag in documentTagOptions"
            :key="tag.id"
            :value="tag.id"
            :disabled="!tag.isActive && tag.id !== relatedDocumentsTagId"
          >
            {{ tag.title }}{{ tag.isActive ? '' : ' · неактивний' }}
          </option>
        </select>
        <small>Опубліковані документи з обраним тегом з’являться поруч із даними про закупівлі.</small>
      </div>
      <footer>
        <button type="submit" :disabled="saving">{{ saving ? 'Зберігаємо…' : 'Зберегти' }}</button>
      </footer>
      <p v-if="feedback" aria-live="polite">{{ feedback }}</p>
    </form>
  </main>
</template>

<style scoped>
.prozorro-settings > header p { margin: 0; color: var(--dv-text); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.prozorro-settings h1 { margin: var(--dv-space-1) 0 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.prozorro-settings form { display: grid; gap: var(--dv-space-5); padding: var(--dv-section-gap); border: var(--dv-border-width) solid var(--dv-border); background: var(--dv-surface-sunken); }
.prozorro-settings form > div { display: grid; gap: var(--dv-space-2); }
.prozorro-settings label { font-weight: var(--dv-weight-bold); }
.prozorro-settings select { min-height: 2.8rem; padding: var(--dv-space-2) var(--dv-space-3); border: var(--dv-border-width) solid var(--dv-border); background: var(--dv-surface); font: inherit; }
.prozorro-settings small { max-width: 55rem; color: var(--dv-text-muted); line-height: var(--dv-leading-normal); }
.prozorro-settings footer { display: flex; align-items: center; justify-content: flex-end; gap: var(--dv-space-4); padding-top: var(--dv-space-4); border-top: var(--dv-border-width) solid var(--dv-border); }
.prozorro-settings button { padding: var(--dv-space-3) var(--dv-space-4); border: 0; color: var(--dv-accent-contrast); background: var(--dv-accent); font: inherit; font-weight: var(--dv-weight-bold); cursor: pointer; }
.prozorro-settings button:disabled { opacity: 0.55; cursor: wait; }
.prozorro-settings form > p { margin: 0; padding: var(--dv-space-3); background: var(--dv-surface); }
.state { padding: var(--dv-space-16) var(--dv-space-8); border: 1px dashed var(--dv-border-strong); text-align: center; }
</style>
