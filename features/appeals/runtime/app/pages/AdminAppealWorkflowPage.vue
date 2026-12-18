<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import { appealTransitionRuleWriteSchema } from '@dosvit/contracts/appeals'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'
import { z } from 'zod'

import { appealBehaviorLabels } from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealsAdminNav from '../components/AppealsAdminNav.vue'

type WorkflowRow = {
  readonly key: string
  readonly id?: string
  fromStatusId: string
  toStatusId: string
  requiresResponse: boolean
  requiresResponsible: boolean
  isActive: boolean
}

const client = useAppealsClient()
const {
  data: references,
  error: loadError,
  pending,
  refresh,
} = await useAsyncData('appeals-admin-workflow', () =>
  client.admin.references({}),
)

let localKey = 0
const createKey = (): string => `workflow-row-${localKey++}`
const rows = ref<WorkflowRow[]>(
  (references.value?.transitionRules ?? []).map((rule) => ({
    key: createKey(),
    id: rule.id,
    fromStatusId: rule.fromStatusId,
    toStatusId: rule.toStatusId,
    requiresResponse: rule.requiresResponse,
    requiresResponsible: rule.requiresResponsible,
    isActive: rule.isActive,
  })),
)

const workflowRevision = ref(references.value?.workflowRevision ?? 0)
const validationMessages = ref<string[]>([])
const actionError = ref('')
const actionMessage = ref('')
const saving = ref(false)

const { markSaved } = useUnsavedChanges(rows)
markSaved()

const activeStatuses = computed(() =>
  (references.value?.statuses ?? []).filter((status) => status.isActive),
)
const fromStatuses = computed(() =>
  activeStatuses.value.filter((status) => !status.isTerminal),
)
const toStatuses = computed(() =>
  activeStatuses.value.filter((status) => !status.isInitial),
)

const statusFor = (id: string) =>
  references.value?.statuses.find((status) => status.id === id)

const add = (): void => {
  rows.value.push({
    key: createKey(),
    fromStatusId: fromStatuses.value[0]?.id ?? '',
    toStatusId: toStatuses.value[0]?.id ?? '',
    requiresResponse: false,
    requiresResponsible: false,
    isActive: true,
  })
}

const remove = (key: string): void => {
  rows.value = rows.value.filter((row) => row.key !== key)
}

const save = async (): Promise<void> => {
  validationMessages.value = []
  actionError.value = ''
  actionMessage.value = ''
  const parsed = z
    .array(appealTransitionRuleWriteSchema)
    .max(1000)
    .safeParse(rows.value.map(({ key: _key, ...row }) => row))
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'маршрут'}: ${issue.message}`,
    )
    return
  }
  saving.value = true
  try {
    const saved = await client.admin.workflow.replace({
      expectedRevision: workflowRevision.value,
      transitions: parsed.data,
    })
    rows.value = saved.map((rule) => ({
      key: createKey(),
      id: rule.id,
      fromStatusId: rule.fromStatusId,
      toStatusId: rule.toStatusId,
      requiresResponse: rule.requiresResponse,
      requiresResponsible: rule.requiresResponsible,
      isActive: rule.isActive,
    }))
    workflowRevision.value += 1
    markSaved()
    actionMessage.value = 'Маршрут розгляду збережено.'
  } catch {
    actionError.value =
      'Маршрут не збережено. Перевірте переходи або оновіть сторінку, якщо його вже змінив інший адміністратор.'
  } finally {
    saving.value = false
  }
}

useHead({ title: 'Маршрут звернень · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy appeals-workflow">
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Керована послідовність</p><h1 class="dv-page-header__title">Маршрут розгляду</h1></div><div class="dv-page-header__aside"><button type="button" @click="add"><UIcon name="i-lucide-plus" aria-hidden="true" /> Додати перехід</button></div></header>
    <AppealsAdminNav />

    <p class="dv-notice">
      Налаштуйте дозволені переходи між станами звернення. Під час збереження всі зміни маршруту застосовуються разом.
    </p>

    <p v-if="pending" class="dv-state" aria-live="polite">Завантажуємо маршрут…</p>
    <section v-else-if="loadError || !references" class="dv-state" role="alert"><h2>Маршрут не завантажено</h2><button type="button" @click="refresh()">Повторити</button></section>

    <form v-else @submit.prevent="save">
      <div v-if="rows.length" class="appeals-workflow__rows">
        <article v-for="(row, index) in rows" :key="row.key">
          <header><span>{{ String(index + 1).padStart(2, '0') }}</span><strong>{{ statusFor(row.fromStatusId)?.label ?? 'Новий перехід' }} → {{ statusFor(row.toStatusId)?.label ?? 'Оберіть стан' }}</strong><button type="button" @click="remove(row.key)">Видалити</button></header>
          <div>
            <label><span>Зі стану</span><select v-model="row.fromStatusId" required><option value="" disabled>Оберіть</option><option v-for="status in fromStatuses" :key="status.id" :value="status.id">{{ status.label }} · {{ appealBehaviorLabels[status.behavior] }}</option></select></label>
            <span aria-hidden="true">→</span>
            <label><span>До стану</span><select v-model="row.toStatusId" required><option value="" disabled>Оберіть</option><option v-for="status in toStatuses" :key="status.id" :value="status.id">{{ status.label }} · {{ appealBehaviorLabels[status.behavior] }}</option></select></label>
          </div>
          <fieldset><legend>Умови переходу</legend><label><input v-model="row.requiresResponse" type="checkbox" /> Потрібна офіційна відповідь</label><label><input v-model="row.requiresResponsible" type="checkbox" /> Потрібен відповідальний</label><label><input v-model="row.isActive" type="checkbox" /> Перехід активний</label></fieldset>
        </article>
      </div>
      <section v-else class="dv-empty"><h2>Маршрут порожній</h2><p>Додайте перший дозволений перехід між станами або збережіть порожній маршрут.</p></section>

      <div v-if="validationMessages.length" class="dv-notice is-danger" role="alert"><strong>Перевірте маршрут</strong><ul><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul></div>
      <p v-if="actionError" class="dv-notice is-danger" role="alert">{{ actionError }}</p>
      <p v-if="actionMessage" class="dv-notice is-success" aria-live="polite">{{ actionMessage }}</p>
      <button class="appeals-workflow__save" type="submit" :disabled="saving">{{ saving ? 'Зберігаємо…' : 'Зберегти весь маршрут' }}</button>
    </form>
  </main>
</template>

<style scoped>

.appeals-workflow > header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.appeals-workflow > header p {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.appeals-workflow h1 {
  margin: var(--dv-space-1) 0;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.appeals-workflow > header span {
  color: var(--dv-text-muted);
}

.appeals-workflow button {
  padding: var(--dv-space-3) var(--dv-space-4);
  border: 0;
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  font: inherit;
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}



.appeals-workflow form {
  display: grid;
  gap: var(--dv-space-4);
}

.appeals-workflow__rows {
  display: grid;
  gap: var(--dv-space-3);
}

.appeals-workflow article {
  display: grid;
  gap: var(--dv-space-4);
  padding: var(--dv-space-4);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
}

.appeals-workflow article > header {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: var(--dv-space-3);
  align-items: center;
  padding-bottom: var(--dv-space-3);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.appeals-workflow article > header span {
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.appeals-workflow article > header button {
  padding: var(--dv-space-2) var(--dv-space-2);
  color: var(--dv-text);
  background: var(--dv-accent-soft);
  font-size: var(--dv-text-xs);
}

.appeals-workflow article > div {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: var(--dv-space-3);
  align-items: end;
}

.appeals-workflow article label {
  display: grid;
  gap: var(--dv-space-1);
}

.appeals-workflow article label span,
.appeals-workflow article legend {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.appeals-workflow select {
  min-height: 2.7rem;
  padding: var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
  font: inherit;
}

.appeals-workflow fieldset {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-4);
  margin: 0;
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
}

.appeals-workflow fieldset label {
  display: flex;
  align-items: center;
  gap: var(--dv-space-1);
}







.appeals-workflow__save {
  justify-self: start;
}

.appeals-workflow__save:disabled {
  background: var(--dv-text-muted);
}

@media (max-width: 48rem) {
  .appeals-workflow > header {
    align-items: flex-start;
    flex-direction: column;
  }

  .appeals-workflow article > div {
    grid-template-columns: 1fr;
  }

  .appeals-workflow article > div > span {
    transform: rotate(90deg);
  }
}
</style>
