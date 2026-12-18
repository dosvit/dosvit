<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import { appealSettingsWriteSchema } from '@dosvit/contracts/appeals'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData, useHead } from 'nuxt/app'
import { ref } from 'vue'

import {
  type AppealAddressMode,
  appealAddressModeLabels,
  appealIsoDateTime,
  appealLocalDateTime,
} from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealsAdminNav from '../components/AppealsAdminNav.vue'

const client = useAppealsClient()
const {
  data: loaded,
  error: loadError,
  pending,
  refresh,
} = await useAsyncData('appeals-admin-settings', async () => {
  const [settings, references] = await Promise.all([
    client.admin.settings.get({}),
    client.admin.references({}),
  ])
  return { settings, references }
})

const initial = loaded.value?.settings
const revision = ref(initial?.revision ?? 0)
const addressMode = ref<AppealAddressMode>(
  initial?.profileRequirements.addressMode ?? 'none',
)
const requireBirthDate = ref(
  initial?.profileRequirements.requireBirthDate ?? false,
)
const requirePhone = ref(initial?.profileRequirements.requirePhone ?? false)
const requireEmail = ref(initial?.profileRequirements.requireEmail ?? false)
const requireSocialStatus = ref(
  initial?.profileRequirements.requireSocialStatus ?? false,
)
const requirePreferentialCategory = ref(
  initial?.profileRequirements.requirePreferentialCategory ?? false,
)
const rulesContent = ref<TiptapDocument>(
  initial?.rules.content ?? { type: 'doc', content: [{ type: 'paragraph' }] },
)
const rulesVersion = ref(initial?.rules.version ?? '')
const rulesEffectiveAt = ref(
  initial ? appealLocalDateTime(initial.rules.effectiveAt) : '',
)
const termsContent = ref<TiptapDocument>(
  initial?.terms.content ?? { type: 'doc', content: [{ type: 'paragraph' }] },
)
const termsVersion = ref(initial?.terms.version ?? '')
const termsEffectiveAt = ref(
  initial ? appealLocalDateTime(initial.terms.effectiveAt) : '',
)
const relatedDocumentIds = ref(
  initial?.relatedDocuments.map(({ id }) => id) ?? [],
)
const reminderAfterHours = ref<number | null>(
  initial?.reminderAfterHours ?? null,
)
const validationMessages = ref<string[]>([])
const actionError = ref('')
const actionMessage = ref('')
const saving = ref(false)

const { markSaved } = useUnsavedChanges(() => ({
  addressMode: addressMode.value,
  requireBirthDate: requireBirthDate.value,
  requirePhone: requirePhone.value,
  requireEmail: requireEmail.value,
  requireSocialStatus: requireSocialStatus.value,
  requirePreferentialCategory: requirePreferentialCategory.value,
  rulesContent: rulesContent.value,
  rulesVersion: rulesVersion.value,
  rulesEffectiveAt: rulesEffectiveAt.value,
  termsContent: termsContent.value,
  termsVersion: termsVersion.value,
  termsEffectiveAt: termsEffectiveAt.value,
  relatedDocumentIds: relatedDocumentIds.value,
  reminderAfterHours: reminderAfterHours.value,
}))
markSaved()

const toggleDocument = (id: string, checked: boolean): void => {
  relatedDocumentIds.value = checked
    ? [...new Set([...relatedDocumentIds.value, id])]
    : relatedDocumentIds.value.filter((item) => item !== id)
}

const save = async (): Promise<void> => {
  validationMessages.value = []
  actionError.value = ''
  actionMessage.value = ''
  const parsed = appealSettingsWriteSchema.safeParse({
    profileRequirements: {
      addressMode: addressMode.value,
      requireBirthDate: requireBirthDate.value,
      requirePhone: requirePhone.value,
      requireEmail: requireEmail.value,
      requireSocialStatus: requireSocialStatus.value,
      requirePreferentialCategory: requirePreferentialCategory.value,
    },
    rules: {
      content: rulesContent.value,
      version: rulesVersion.value.trim(),
      effectiveAt: appealIsoDateTime(rulesEffectiveAt.value),
    },
    terms: {
      content: termsContent.value,
      version: termsVersion.value.trim(),
      effectiveAt: appealIsoDateTime(termsEffectiveAt.value),
    },
    relatedDocumentIds: relatedDocumentIds.value,
    reminderAfterHours: reminderAfterHours.value,
  })
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'форма'}: ${issue.message}`,
    )
    return
  }
  saving.value = true
  try {
    const saved = await client.admin.settings.update({
      expectedRevision: revision.value,
      data: parsed.data,
    })
    revision.value = saved.revision
    markSaved()
    actionMessage.value = 'Налаштування та публічні тексти оновлено.'
  } catch {
    actionError.value =
      'Зміни не збережено. Перевірте документи або оновіть сторінку, якщо налаштування вже змінив інший адміністратор.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Налаштування звернень · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy appeals-settings">
    <header class="dv-page-header"><div class="dv-page-header__text"><div><p class="dv-page-header__eyebrow">Політика громади</p><h1 class="dv-page-header__title">Налаштування звернень</h1></div></div></header>
    <AppealsAdminNav />

    <p v-if="pending" class="dv-state" aria-live="polite">Завантажуємо налаштування…</p>
    <section v-else-if="loadError || !loaded" class="dv-state" role="alert"><h2>Налаштування не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section>

    <form v-else @submit.prevent="save">
      <section>
        <span class="appeals-settings__step">01 · Профіль</span><h2>Вимоги до даних мешканця</h2>
        <label><span>Адресний режим</span><select v-model="addressMode"><option v-for="(label, value) in appealAddressModeLabels" :key="value" :value="value">{{ label }}</option></select></label>
        <fieldset><legend>Обов’язкові поля профілю</legend><label><input v-model="requireBirthDate" type="checkbox" /> Дата народження</label><label><input v-model="requirePhone" type="checkbox" /> Телефон</label><label><input v-model="requireEmail" type="checkbox" /> Електронна пошта</label><label><input v-model="requireSocialStatus" type="checkbox" /> Соціальний статус</label><label><input v-model="requirePreferentialCategory" type="checkbox" /> Пільгова категорія</label></fieldset>
      </section>

      <section>
        <span class="appeals-settings__step">02 · Правила</span><h2>Публічні правила подання</h2>
        <div class="appeals-settings__columns"><label><span>Версія</span><input v-model="rulesVersion" type="text" maxlength="100" required /></label><label><span>Чинні від</span><input v-model="rulesEffectiveAt" type="datetime-local" required /></label></div>
        <RichTextEditor v-model="rulesContent" />
      </section>

      <section>
        <span class="appeals-settings__step">03 · Строки</span><h2>Публічний порядок розгляду</h2>
        <div class="appeals-settings__columns"><label><span>Версія</span><input v-model="termsVersion" type="text" maxlength="100" required /></label><label><span>Чинний від</span><input v-model="termsEffectiveAt" type="datetime-local" required /></label></div>
        <RichTextEditor v-model="termsContent" />
      </section>

      <section>
        <span class="appeals-settings__step">04 · Документи</span><h2>Нормативна основа</h2>
        <div v-if="loaded.references.documents.length" class="dv-file-list appeals-settings__documents">
          <label v-for="document in loaded.references.documents" :key="document.id"><input type="checkbox" :checked="relatedDocumentIds.includes(document.id)" @change="toggleDocument(document.id, ($event.target as HTMLInputElement).checked)" /><span><strong>{{ document.title }}</strong><small>{{ document.type.title }} · {{ document.number ?? 'без номера' }}</small></span></label>
        </div>
        <p v-else class="dv-notice">У модулі документів немає доступних посилань.</p>
      </section>

      <section>
        <span class="appeals-settings__step">05 · Нагадування</span><h2>Контроль строків</h2>
        <label><span>Через скільки годин нагадувати</span><input v-model.number="reminderAfterHours" type="number" min="1" max="8760" placeholder="Не налаштовано" /><small>Це лише політика строку. Механізм фонової доставки налаштовується окремо через Inngest і постачальника повідомлень.</small></label>
      </section>

      <div v-if="validationMessages.length" class="dv-notice is-danger" role="alert"><strong>Перевірте форму</strong><ul><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul></div>
      <p v-if="actionError" class="dv-notice is-danger" role="alert">{{ actionError }}</p>
      <p v-if="actionMessage" class="dv-notice is-success" aria-live="polite">{{ actionMessage }}</p>
      <button class="appeals-settings__save" type="submit" :disabled="saving">{{ saving ? 'Зберігаємо…' : 'Зберегти налаштування' }}</button>
    </form>
  </main>
</template>

<style scoped>

.appeals-settings > header p,
.appeals-settings__step {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.appeals-settings h1 {
  margin: var(--dv-space-1) 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.appeals-settings > header span {
  color: var(--dv-text-muted);
}

.appeals-settings form {
  display: grid;
  max-width: 62rem;
  margin: var(--dv-space-4) auto 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.appeals-settings form > section {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-8) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.appeals-settings h2 {
  margin: 0;
  font-size: 1.65rem;
}

.appeals-settings label {
  display: grid;
  gap: var(--dv-space-1);
}

.appeals-settings label > span:first-child,
.appeals-settings label > small,
.appeals-settings legend {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.appeals-settings input[type='text'],
.appeals-settings input[type='number'],
.appeals-settings input[type='datetime-local'],
.appeals-settings select {
  min-height: 2.75rem;
  padding: var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
  font: inherit;
}

.appeals-settings fieldset {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-3);
  margin: 0;
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-border);
}

.appeals-settings fieldset label {
  display: flex;
  align-items: center;
  gap: var(--dv-space-1);
}

.appeals-settings__columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--dv-space-4);
}

.appeals-settings__documents {
  display: grid;
  gap: 1px;
  padding: 1px;
  background: var(--dv-surface-muted);
}

.appeals-settings__documents label {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--dv-space-3);
  align-items: start;
  padding: var(--dv-space-4);
  background: var(--dv-surface);
}

.appeals-settings__documents span,
.appeals-settings__documents strong,
.appeals-settings__documents small {
  display: block;
}

.appeals-settings__documents small {
  margin-top: var(--dv-space-1);
}







.appeals-settings__save,
.appeals-settings__state button {
  justify-self: start;
  margin-top: var(--dv-space-6);
  padding: var(--dv-space-3) var(--dv-space-4);
  border: 0;
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  font: inherit;
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.appeals-settings__save:disabled {
  background: var(--dv-text-muted);
}



@media (max-width: 42rem) {
  .appeals-settings__columns {
    grid-template-columns: 1fr;
  }
}
</style>
