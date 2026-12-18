<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  type OpenBudgetMode,
  openBudgetAttachmentMediaTypes,
} from '@dosvit/contracts/open-budget'
import {
  maximumStoredObjectUploadBytes,
  type ReadyStoredObject,
} from '@dosvit/contracts/stored-objects'
import { useDosvitContractClient } from '@dosvit/nuxt-orpc'
import { createVueSafeClientFacade } from '@dosvit/nuxt-orpc/vue-safe-client'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, nextTick, reactive, ref, watchEffect } from 'vue'

import { formatOpenBudgetPeriod } from '../../open-budget-view'
import { useOpenBudgetClient } from '../../use-open-budget-client'

const client = useOpenBudgetClient()
const contractClient = useDosvitContractClient()
const { loadDocumentTags, loadStructureUnits } = createVueSafeClientFacade({
  loadDocumentTags: contractClient.documents.tags.references,
  loadStructureUnits: contractClient.communityStructure.references,
})
const saving = ref(false)
const deletingId = ref<string | null>(null)
const synchronizing = ref(false)
const uploadingAttachment = ref(false)
const uploadError = ref('')
const uploadedAttachments = ref<Record<string, ReadyStoredObject>>({})
const message = ref('')
const form = reactive({
  mode: 'local' as OpenBudgetMode,
  officialBudgetId: '',
  titleText: '',
  relatedDocumentsTagId: '',
  responsibleUnitId: '',
  showParticipationBudget: false,
  attachmentObjectIds: [] as string[],
})

const { data, error, pending, refresh } = await useAsyncData(
  'open-budget-admin-overview',
  () => client.admin.overview({}),
)
const { data: referenceData } = await useAsyncData(
  'open-budget-admin-references',
  async () => {
    const [tags, units] = await Promise.all([
      loadDocumentTags({}).catch(() => []),
      loadStructureUnits({}).catch(() => []),
    ])
    return { tags, units }
  },
)

watchEffect(() => {
  if (!data.value) return
  form.mode = data.value.settings.mode
  form.officialBudgetId = data.value.settings.officialBudgetId ?? ''
  form.titleText = data.value.settings.titleText ?? ''
  form.relatedDocumentsTagId = data.value.settings.relatedDocumentsTagId ?? ''
  form.responsibleUnitId = data.value.settings.responsibleUnitId ?? ''
  form.showParticipationBudget = data.value.settings.showParticipationBudget
  form.attachmentObjectIds = data.value.attachments.map(
    ({ objectId }) => objectId,
  )
})
const { markSaved } = useUnsavedChanges(form)
markSaved()

const uploadAccept = openBudgetAttachmentMediaTypes.join(',')
const allowedAttachmentMediaTypes = new Set<string>(
  openBudgetAttachmentMediaTypes,
)

const attachmentFor = (objectId: string) =>
  uploadedAttachments.value[objectId] ??
  data.value?.attachments.find(
    (attachment) => attachment.objectId === objectId,
  ) ??
  null

const formatFileSize = (sizeBytes: number): string =>
  sizeBytes < 1_024 * 1_024
    ? `${Math.max(1, Math.round(sizeBytes / 1_024))} КБ`
    : `${(sizeBytes / (1_024 * 1_024)).toFixed(1)} МБ`

const removeAttachment = (index: number): void => {
  form.attachmentObjectIds.splice(index, 1)
}

const uploadAttachment = async (event: Event): Promise<void> => {
  const input = event.target as HTMLInputElement
  const file = input.files?.item(0) ?? null
  input.value = ''
  uploadError.value = ''
  if (!file) return
  const mediaType = file.type.split(';', 1)[0]?.trim().toLowerCase()
  if (!mediaType || !allowedAttachmentMediaTypes.has(mediaType)) {
    uploadError.value = 'Дозволені PDF, офісні документи й таблиці.'
    return
  }
  if (file.size < 1 || file.size > maximumStoredObjectUploadBytes) {
    uploadError.value = 'Розмір файла має бути від 1 байта до 10 МБ.'
    return
  }
  if (form.attachmentObjectIds.length >= 10) {
    uploadError.value = 'До бюджету можна додати не більше 10 файлів.'
    return
  }
  uploadingAttachment.value = true
  try {
    const object = await client.uploadFile(file)
    uploadedAttachments.value = {
      ...uploadedAttachments.value,
      [object.id]: object,
    }
    form.attachmentObjectIds.push(object.id)
  } catch {
    uploadError.value = 'Не вдалося завантажити файл. Спробуйте ще раз.'
  } finally {
    uploadingAttachment.value = false
  }
}

const documentTagOptions = computed(() => {
  const selectedId = form.relatedDocumentsTagId
  const options = (referenceData.value?.tags ?? []).filter(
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

const responsibleUnitOptions = computed(() => {
  const selectedId = form.responsibleUnitId
  const options = (referenceData.value?.units ?? []).filter(
    (unit) => unit.kind === 'department' || unit.id === selectedId,
  )
  if (selectedId && !options.some((unit) => unit.id === selectedId)) {
    return [
      {
        id: selectedId,
        slug: 'unavailable',
        kind: 'department' as const,
        label: 'Поточний підрозділ недоступний',
        position: null,
      },
      ...options,
    ]
  }
  return options
})

const nullable = (value: string): string | null => value.trim() || null

const save = async (): Promise<void> => {
  if (!data.value) return
  saving.value = true
  message.value = ''
  try {
    await client.admin.updateSettings({
      expectedRevision: data.value.settings.revision,
      mode: form.mode,
      officialBudgetId: nullable(form.officialBudgetId),
      titleText: nullable(form.titleText),
      relatedDocumentsTagId: nullable(form.relatedDocumentsTagId),
      responsibleUnitId: nullable(form.responsibleUnitId),
      showParticipationBudget: form.showParticipationBudget,
      attachmentObjectIds: [...form.attachmentObjectIds],
    })
    await refresh()
    await nextTick()
    markSaved()
    message.value = 'Налаштування збережено.'
  } catch {
    message.value = 'Не вдалося зберегти. Оновіть сторінку та повторіть.'
  } finally {
    saving.value = false
  }
}

const deletePeriod = async (id: string, revision: number): Promise<void> => {
  deletingId.value = id
  message.value = ''
  try {
    await client.admin.deleteLocalPeriod({ id, expectedRevision: revision })
    await refresh()
    message.value = 'Період видалено.'
  } catch {
    message.value = 'Період не видалено. Оновіть сторінку та повторіть.'
  } finally {
    deletingId.value = null
  }
}

const requestOfficialSync = async (): Promise<void> => {
  synchronizing.value = true
  message.value = ''
  try {
    await client.admin.requestOfficialSync({})
    message.value = 'Оновлення з Open Budget поставлено в чергу.'
  } catch {
    message.value = 'Не вдалося поставити оновлення в чергу. Спробуйте ще раз.'
  } finally {
    synchronizing.value = false
  }
}

useHead({ title: 'Відкритий бюджет · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy budget-admin">
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Прозорі фінанси</p><h1 class="dv-page-header__title">Відкритий бюджет</h1></div></header>
    <p v-if="pending" class="state">Завантажуємо налаштування…</p>
    <section v-else-if="error" class="state" role="alert"><h2>Дані не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section>
    <template v-else-if="data">
      <section class="metrics">
        <article><span>Класифікатори</span><strong>{{ data.classifierCount }}</strong></article>
        <article><span>Статті</span><strong>{{ data.entryCount }}</strong></article>
        <article><span>Значення</span><strong>{{ data.valueCount }}</strong></article>
      </section>

      <form class="settings" @submit.prevent="save">
        <header><div><p>Публічний режим</p><h2>Налаштування</h2></div></header>
        <fieldset>
          <legend>Джерело показників</legend>
          <label class="choice"><input v-model="form.mode" type="radio" value="local" /> Локальні план і факт</label>
          <label class="choice"><input v-model="form.mode" type="radio" value="official" /> Офіційна проєкція Open Budget</label>
        </fieldset>
        <label v-if="form.mode === 'official'"><span>10-значний код бюджету на офіційному порталі</span><input v-model="form.officialBudgetId" required maxlength="10" inputmode="numeric" pattern="[0-9]{10}" /></label>
        <label><span>Заголовок сторінки</span><input v-model="form.titleText" maxlength="200" placeholder="Відкритий бюджет" /></label>
        <div class="twins">
          <label><span>Пов’язані документи</span><select v-model="form.relatedDocumentsTagId"><option value="">Не показувати</option><option v-for="tag in documentTagOptions" :key="tag.id" :value="tag.id" :disabled="!tag.isActive && tag.id !== form.relatedDocumentsTagId">{{ tag.title }}{{ tag.isActive ? '' : ' · неактивний' }}</option></select></label>
          <label><span>Відповідальний підрозділ</span><select v-model="form.responsibleUnitId"><option value="">Не вибрано</option><option v-for="unit in responsibleUnitOptions" :key="unit.id" :value="unit.id">{{ unit.label }}{{ unit.position ? ` · ${unit.position}` : '' }}</option></select></label>
        </div>
        <label class="choice"><input v-model="form.showParticipationBudget" type="checkbox" /> Показувати внесок «Бюджету участі»</label>
        <section class="attachments" aria-labelledby="open-budget-attachments-title">
          <div>
            <strong id="open-budget-attachments-title">Файли бюджету</strong>
            <span>До 10 файлів, кожен до 10 МБ.</span>
          </div>
          <ul v-if="form.attachmentObjectIds.length">
            <li v-for="(objectId, index) in form.attachmentObjectIds" :key="objectId">
              <div>
                <strong>{{ attachmentFor(objectId)?.originalName ?? 'Завантажений файл' }}</strong>
                <small v-if="attachmentFor(objectId)">{{ attachmentFor(objectId)?.mediaType }} · {{ formatFileSize(attachmentFor(objectId)?.sizeBytes ?? 0) }}</small>
              </div>
              <button type="button" @click="removeAttachment(index)">Прибрати</button>
            </li>
          </ul>
          <label class="upload">
            <span>{{ uploadingAttachment ? 'Завантажуємо…' : 'Додати файл' }}</span>
            <input type="file" :accept="uploadAccept" :disabled="uploadingAttachment || form.attachmentObjectIds.length >= 10" @change="uploadAttachment" />
          </label>
          <p v-if="uploadError" class="upload-error" role="alert">{{ uploadError }}</p>
        </section>
        <footer><button type="submit" :disabled="saving">{{ saving ? 'Зберігаємо…' : 'Зберегти' }}</button><span aria-live="polite">{{ message }}</span></footer>
      </form>

      <section class="periods">
        <header><div><p>Локальні дані</p><h2>Періоди</h2></div><span>Оновлення виконується атомарним імпортом цілого кварталу.</span></header>
        <ul v-if="data.periods.length">
          <li v-for="period in data.periods" :key="period.id">
            <div><strong>{{ formatOpenBudgetPeriod(period) }}</strong></div>
            <button type="button" :disabled="deletingId === period.id" @click="deletePeriod(period.id, period.revision)">{{ deletingId === period.id ? 'Видаляємо…' : 'Видалити' }}</button>
          </li>
        </ul>
        <p v-else class="empty">Локальних періодів ще немає.</p>
      </section>

      <section v-if="form.mode === 'official'" class="official-sync">
        <div><p>Офіційне джерело</p><h2>Open Budget</h2><span v-if="data.officialProjection">Останні дані отримано {{ new Date(data.officialProjection.fetchedAt).toLocaleString('uk-UA') }}.</span><span v-else>Офіційні дані ще не отримували.</span></div>
        <button type="button" :disabled="synchronizing" @click="requestOfficialSync">{{ synchronizing ? 'Ставимо в чергу…' : 'Оновити зараз' }}</button>
      </section>
    </template>
  </main>
</template>

<style scoped>
.budget-admin > header p, .settings header p, .periods header p, .official-sync p { margin: 0; color: var(--dv-text); font-size: var(--dv-text-2xs); font-weight: var(--dv-weight-bold); letter-spacing: var(--dv-tracking-caps); text-transform: uppercase; }
.budget-admin h1 { margin: var(--dv-space-1) 0 0; font-size: var(--dv-title-page); letter-spacing: var(--dv-tracking-tight); }
.metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--dv-space-3); }
.metrics article { display: grid; gap: var(--dv-space-2); min-height: 8rem; padding: var(--dv-space-4); background: var(--dv-surface-sunken); }
.metrics span { color: var(--dv-text-muted); font-weight: var(--dv-weight-bold); }
.metrics strong { align-self: end; font-size: 3rem; }
.settings, .periods, .official-sync { display: grid; gap: var(--dv-space-4); padding: var(--dv-space-5); border: var(--dv-border-width) solid var(--dv-border); }
.settings > header, .periods > header { display: flex; justify-content: space-between; gap: var(--dv-space-4); align-items: start; }
.settings h2, .periods h2 { margin: var(--dv-space-1) 0 0; font-size: 1.8rem; }
.settings label:not(.choice) { display: grid; gap: var(--dv-space-1); }
.settings label > span, legend { color: var(--dv-text-muted); font-size: var(--dv-text-xs); font-weight: var(--dv-weight-bold); }
.settings input:not([type='radio']):not([type='checkbox']), .settings select { min-height: 2.7rem; padding: var(--dv-space-2) var(--dv-space-3); border: var(--dv-border-width) solid var(--dv-border); background: var(--dv-surface); font: inherit; }
.settings fieldset { display: flex; gap: var(--dv-space-4); margin: 0; padding: var(--dv-space-3); border: var(--dv-border-width) solid var(--dv-border); }
.choice { display: flex; gap: var(--dv-space-2); align-items: center; font-weight: var(--dv-weight-bold); }
.attachments { display: grid; gap: var(--dv-space-3); padding: var(--dv-space-4); background: var(--dv-surface-sunken); }
.attachments > div, .attachments li { display: flex; justify-content: space-between; gap: var(--dv-space-4); align-items: center; }
.attachments > div span, .attachments small { color: var(--dv-text-muted); font-size: var(--dv-text-xs); }
.attachments ul { display: grid; gap: var(--dv-space-2); margin: 0; padding: 0; list-style: none; }
.attachments li { padding: var(--dv-space-3); background: var(--dv-surface); }
.attachments li div { display: grid; gap: var(--dv-space-1); min-width: 0; }
.attachments li strong { overflow-wrap: anywhere; }
.attachments li button { min-height: 2.2rem; padding: var(--dv-space-2) var(--dv-space-3); border: 0; color: var(--dv-text-inverse); background: var(--dv-accent); font: inherit; font-weight: var(--dv-weight-bold); }
.upload { display: inline-flex; width: fit-content; padding: var(--dv-space-3) var(--dv-space-3); color: var(--dv-text-inverse); background: var(--dv-surface-inverse); font-weight: var(--dv-weight-bold); cursor: pointer; }
.settings .upload > span { color: var(--dv-text-inverse); }
.upload input { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.upload-error { margin: 0; color: var(--dv-text); font-weight: var(--dv-weight-bold); }
.twins { display: grid; grid-template-columns: 1fr 1fr; gap: var(--dv-space-3); }
.settings footer { display: flex; gap: var(--dv-space-4); align-items: center; }
.settings button, .periods button, .state button, .official-sync button { min-height: 2.7rem; padding: var(--dv-space-2) var(--dv-space-3); border: 0; color: var(--dv-text-inverse); background: var(--dv-surface-inverse); font: inherit; font-weight: var(--dv-weight-bold); }
.settings button:disabled, .periods button:disabled, .official-sync button:disabled { opacity: .55; }
.periods ul { display: grid; gap: var(--dv-space-2); margin: 0; padding: 0; list-style: none; }
.periods li { display: flex; justify-content: space-between; gap: var(--dv-space-4); align-items: center; padding: var(--dv-space-3); background: var(--dv-surface-sunken); }
.periods li div { display: grid; gap: var(--dv-space-1); }
.periods small { color: var(--dv-text-muted); }
.periods button { background: var(--dv-accent); }
.empty, .state { padding: var(--dv-space-12) var(--dv-space-4); border: 1px dashed var(--dv-border-strong); text-align: center; }
.official-sync { grid-template-columns: 1fr auto; align-items: center; }.official-sync h2 { margin: var(--dv-space-1) 0; }.official-sync span { color: var(--dv-text-muted); }
@media (max-width: 48rem) { .metrics, .twins, .official-sync { grid-template-columns: 1fr; } .settings > header, .periods > header, .settings fieldset { flex-direction: column; } }
</style>
