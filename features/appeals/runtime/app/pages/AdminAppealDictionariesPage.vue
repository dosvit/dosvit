<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import {
  type AppealStatus,
  type AppealTopic,
  appealStatusUpdateSchema,
  appealStatusWriteSchema,
  appealTopicUpdateSchema,
  appealTopicWriteSchema,
} from '@dosvit/contracts/appeals'
import { useAsyncData, useHead } from 'nuxt/app'
import { computed, ref } from 'vue'

import { appealBehaviorLabels } from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealsAdminNav from '../components/AppealsAdminNav.vue'

const client = useAppealsClient()
const {
  data,
  error: loadError,
  pending,
  refresh,
} = await useAsyncData('appeals-admin-dictionaries', async () => {
  const [topics, statuses] = await Promise.all([
    client.admin.topics.list({ includeInactive: true }),
    client.admin.statuses.list({ includeInactive: true }),
  ])
  return { topics, statuses }
})

const topicEditing = ref<AppealTopic | null>(null)
const topicCode = ref('')
const topicLabel = ref('')
const topicColor = ref('#d9232e')
const topicPosition = ref(0)

const statusEditing = ref<AppealStatus | null>(null)
const statusCode = ref('')
const statusLabel = ref('')
const statusColor = ref('#353d43')
const statusBehavior = ref<
  | 'submitted'
  | 'in-review'
  | 'action-required'
  | 'resolved'
  | 'rejected'
  | 'legacy-other'
>('in-review')
const statusPublic = ref(true)
const statusInitial = ref(false)
const statusTerminal = ref(false)
const statusPosition = ref(0)

const statusBehaviorItems = computed(() => [
  { value: 'submitted' as const, label: 'Подано' },
  { value: 'in-review' as const, label: 'На розгляді' },
  { value: 'action-required' as const, label: 'Потребує дії' },
  { value: 'resolved' as const, label: 'Вирішено' },
  { value: 'rejected' as const, label: 'Відхилено' },
  ...(statusEditing.value?.behavior === 'legacy-other'
    ? [{ value: 'legacy-other' as const, label: 'Архівний стан' }]
    : []),
])

const validationMessages = ref<string[]>([])
const actionError = ref('')
const actionMessage = ref('')
const saving = ref(false)
const drafts = useUnsavedChangesRegistry()
drafts.register('appeal-topic', () => ({
  code: topicCode.value,
  label: topicLabel.value,
  color: topicColor.value,
  position: topicPosition.value,
}))
drafts.register('appeal-status', () => ({
  code: statusCode.value,
  label: statusLabel.value,
  color: statusColor.value,
  behavior: statusBehavior.value,
  isPublic: statusPublic.value,
  isInitial: statusInitial.value,
  isTerminal: statusTerminal.value,
  position: statusPosition.value,
}))

const clearFeedback = (): void => {
  validationMessages.value = []
  actionError.value = ''
  actionMessage.value = ''
}

const resetTopic = (): void => {
  topicEditing.value = null
  topicCode.value = ''
  topicLabel.value = ''
  topicColor.value = '#d9232e'
  topicPosition.value = 0
  drafts.markSaved('appeal-topic')
}

const editTopic = (topic: AppealTopic): void => {
  if (!drafts.canDiscard('appeal-topic')) return
  topicEditing.value = topic
  topicCode.value = topic.code
  topicLabel.value = topic.label
  topicColor.value = topic.color ?? '#73797a'
  topicPosition.value = topic.position
  drafts.markSaved('appeal-topic')
}

const saveTopic = async (): Promise<void> => {
  clearFeedback()
  const base = {
    code: topicCode.value.trim(),
    label: topicLabel.value.trim(),
    color: topicColor.value,
    position: topicPosition.value,
  }
  saving.value = true
  try {
    if (topicEditing.value) {
      const parsed = appealTopicUpdateSchema.safeParse({
        ...base,
        id: topicEditing.value.id,
        expectedRevision: topicEditing.value.revision,
      })
      if (!parsed.success) {
        validationMessages.value = parsed.error.issues.map(
          (issue) => `${issue.path.join('.') || 'тема'}: ${issue.message}`,
        )
        return
      }
      await client.admin.topics.update(parsed.data)
    } else {
      const parsed = appealTopicWriteSchema.safeParse(base)
      if (!parsed.success) {
        validationMessages.value = parsed.error.issues.map(
          (issue) => `${issue.path.join('.') || 'тема'}: ${issue.message}`,
        )
        return
      }
      await client.admin.topics.create(parsed.data)
    }
    await refresh()
    resetTopic()
    actionMessage.value = 'Тему збережено.'
  } catch {
    actionError.value =
      'Тему не збережено. Код має бути унікальним; оновіть сторінку, якщо запис уже змінив інший адміністратор.'
  } finally {
    saving.value = false
  }
}

const toggleTopic = async (topic: AppealTopic): Promise<void> => {
  clearFeedback()
  try {
    const operation = topic.isActive
      ? client.admin.topics.deactivate
      : client.admin.topics.reactivate
    await operation({ id: topic.id, expectedRevision: topic.revision })
    await refresh()
    actionMessage.value = topic.isActive
      ? 'Тему деактивовано.'
      : 'Тему повернуто.'
  } catch {
    actionError.value =
      'Стан теми не змінено. Тема може використовуватися у зверненнях або вже бути змінена іншим адміністратором.'
  }
}

const resetStatus = (): void => {
  statusEditing.value = null
  statusCode.value = ''
  statusLabel.value = ''
  statusColor.value = '#353d43'
  statusBehavior.value = 'in-review'
  statusPublic.value = true
  statusInitial.value = false
  statusTerminal.value = false
  statusPosition.value = 0
  drafts.markSaved('appeal-status')
}

const editStatus = (status: AppealStatus): void => {
  if (!drafts.canDiscard('appeal-status')) return
  statusEditing.value = status
  statusCode.value = status.code
  statusLabel.value = status.label
  statusColor.value = status.color
  statusBehavior.value = status.behavior
  statusPublic.value = status.isPublic
  statusInitial.value = status.isInitial
  statusTerminal.value = status.isTerminal
  statusPosition.value = status.position
  drafts.markSaved('appeal-status')
}

const saveStatus = async (): Promise<void> => {
  clearFeedback()
  const base = {
    code: statusCode.value.trim(),
    label: statusLabel.value.trim(),
    color: statusColor.value,
    behavior: statusBehavior.value,
    isPublic: statusPublic.value,
    isInitial: statusInitial.value,
    isTerminal: statusTerminal.value,
    position: statusPosition.value,
  }
  saving.value = true
  try {
    if (statusEditing.value) {
      const parsed = appealStatusUpdateSchema.safeParse({
        ...base,
        id: statusEditing.value.id,
        expectedRevision: statusEditing.value.revision,
      })
      if (!parsed.success) {
        validationMessages.value = parsed.error.issues.map(
          (issue) => `${issue.path.join('.') || 'стан'}: ${issue.message}`,
        )
        return
      }
      await client.admin.statuses.update(parsed.data)
    } else {
      const parsed = appealStatusWriteSchema.safeParse(base)
      if (!parsed.success) {
        validationMessages.value = parsed.error.issues.map(
          (issue) => `${issue.path.join('.') || 'стан'}: ${issue.message}`,
        )
        return
      }
      await client.admin.statuses.create(parsed.data)
    }
    await refresh()
    resetStatus()
    actionMessage.value = 'Стан збережено.'
  } catch {
    actionError.value =
      'Стан не збережено. Має існувати рівно один активний початковий стан; перевірте код і використання або оновіть сторінку.'
  } finally {
    saving.value = false
  }
}

const toggleStatus = async (status: AppealStatus): Promise<void> => {
  clearFeedback()
  try {
    const operation = status.isActive
      ? client.admin.statuses.deactivate
      : client.admin.statuses.reactivate
    await operation({ id: status.id, expectedRevision: status.revision })
    await refresh()
    actionMessage.value = status.isActive
      ? 'Стан деактивовано.'
      : 'Стан повернуто.'
  } catch {
    actionError.value =
      'Стан не змінено. Початковий або використаний стан може бути захищений правилами цілісності.'
  }
}

useHead({ title: 'Довідники звернень · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy appeals-dictionaries">
    <header class="dv-page-header"><div class="dv-page-header__text"><p class="dv-page-header__eyebrow">Класифікація і стани</p><h1 class="dv-page-header__title">Довідники звернень</h1></div></header>
    <AppealsAdminNav />

    <p v-if="pending" class="dv-state" aria-live="polite">Завантажуємо довідники…</p>
    <section v-else-if="loadError || !data" class="dv-state" role="alert"><h2>Довідники не завантажено</h2><UButton color="neutral" @click="refresh()">Повторити</UButton></section>

    <template v-else>
      <p v-if="actionError" class="dv-notice is-danger" role="alert">{{ actionError }}</p>
      <p v-if="actionMessage" class="dv-notice is-success" aria-live="polite">{{ actionMessage }}</p>
      <div v-if="validationMessages.length" class="dv-notice is-danger" role="alert"><strong>Перевірте форму</strong><ul><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul></div>

      <section class="appeals-dictionaries__section">
        <header><div><span>01</span><h2>Теми</h2></div><p>Тема визначає класифікацію звернення та може мати власний колір.</p></header>
        <div class="dv-layout appeals-dictionaries__layout">
          <div class="dv-table-scroll appeals-dictionaries__table-wrap" tabindex="0" role="region" aria-label="Теми звернень">
            <table><thead><tr><th>Тема</th><th>Код</th><th>Позиція</th><th>Стан</th><th><span class="sr-only">Дії</span></th></tr></thead><tbody>
              <tr v-for="topic in data.topics" :key="topic.id"><td><i :style="{ background: topic.color ?? '#73797a' }" /><strong>{{ topic.label }}</strong></td><td><code>{{ topic.code }}</code></td><td>{{ topic.position }}</td><td>{{ topic.isActive ? 'Активна' : 'Неактивна' }}</td><td><div class="appeals-dictionaries__row-actions"><UButton color="neutral" variant="soft" size="xs" @click="editTopic(topic)">Редагувати</UButton><UButton :color="topic.isActive ? 'warning' : 'success'" variant="ghost" size="xs" @click="toggleTopic(topic)">{{ topic.isActive ? 'Вимкнути' : 'Повернути' }}</UButton></div></td></tr>
              <tr v-if="!data.topics.length"><td colspan="5">Тем ще немає.</td></tr>
            </tbody></table>
          </div>
          <UCard>
            <form class="dv-form appeals-dictionaries__form" @submit.prevent="saveTopic">
              <h3>{{ topicEditing ? 'Редагувати тему' : 'Нова тема' }}</h3>
              <UFormField label="Код" required><UInput v-model="topicCode" maxlength="100" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required /></UFormField>
              <UFormField label="Назва" required><UInput v-model="topicLabel" maxlength="200" required /></UFormField>
              <div class="appeals-dictionaries__compact">
                <UFormField label="Колір"><input v-model="topicColor" class="appeals-dictionaries__color" type="color" /></UFormField>
                <UFormField label="Позиція"><UInput v-model.number="topicPosition" type="number" min="0" max="1000000" /></UFormField>
              </div>
              <div class="dv-actions"><UButton type="submit" :loading="saving">{{ saving ? 'Зберігаємо…' : 'Зберегти' }}</UButton><UButton v-if="topicEditing" color="neutral" variant="ghost" @click="resetTopic">Скасувати</UButton></div>
            </form>
          </UCard>
        </div>
      </section>

      <section class="appeals-dictionaries__section">
        <header><div><span>02</span><h2>Стани</h2></div><p>Рівно один активний стан має бути початковим. Кінцеві стани не можуть мати вихідних переходів.</p></header>
        <div class="dv-layout appeals-dictionaries__layout">
          <div class="dv-table-scroll appeals-dictionaries__table-wrap" tabindex="0" role="region" aria-label="Стани звернень">
            <table><thead><tr><th>Стан</th><th>Поведінка</th><th>Ознаки</th><th>Позиція</th><th><span class="sr-only">Дії</span></th></tr></thead><tbody>
              <tr v-for="status in data.statuses" :key="status.id"><td><i :style="{ background: status.color }" /><strong>{{ status.label }}</strong><small><code>{{ status.code }}</code> · {{ status.isActive ? 'активний' : 'неактивний' }}</small></td><td>{{ appealBehaviorLabels[status.behavior] }}</td><td><span v-if="status.isInitial">Початковий</span><span v-if="status.isTerminal">Кінцевий</span><span v-if="status.isPublic">Публічний</span></td><td>{{ status.position }}</td><td><div class="appeals-dictionaries__row-actions"><UButton color="neutral" variant="soft" size="xs" @click="editStatus(status)">Редагувати</UButton><UButton :color="status.isActive ? 'warning' : 'success'" variant="ghost" size="xs" @click="toggleStatus(status)">{{ status.isActive ? 'Вимкнути' : 'Повернути' }}</UButton></div></td></tr>
            </tbody></table>
          </div>
          <UCard>
            <form class="dv-form appeals-dictionaries__form" @submit.prevent="saveStatus">
              <h3>{{ statusEditing ? 'Редагувати стан' : 'Новий стан' }}</h3>
              <UFormField label="Код" required><UInput v-model="statusCode" maxlength="100" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required /></UFormField>
              <UFormField label="Назва" required><UInput v-model="statusLabel" maxlength="200" required /></UFormField>
              <UFormField label="Поведінка"><USelect v-model="statusBehavior" :items="statusBehaviorItems" value-key="value" /></UFormField>
              <div class="appeals-dictionaries__compact">
                <UFormField label="Колір"><input v-model="statusColor" class="appeals-dictionaries__color" type="color" /></UFormField>
                <UFormField label="Позиція"><UInput v-model.number="statusPosition" type="number" min="0" max="1000000" /></UFormField>
              </div>
              <fieldset class="dv-fieldset appeals-dictionaries__flags">
                <legend class="dv-fieldset__legend">Ознаки</legend>
                <UCheckbox v-model="statusPublic" label="Публічний" />
                <UCheckbox v-model="statusInitial" label="Початковий" />
                <UCheckbox v-model="statusTerminal" label="Кінцевий" />
              </fieldset>
              <div class="dv-actions"><UButton type="submit" :loading="saving">{{ saving ? 'Зберігаємо…' : 'Зберегти' }}</UButton><UButton v-if="statusEditing" color="neutral" variant="ghost" @click="resetStatus">Скасувати</UButton></div>
            </form>
          </UCard>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.appeals-dictionaries__section {
  display: grid;
  gap: var(--dv-space-4);
  padding-top: var(--dv-space-6);
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.appeals-dictionaries__section > header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-4);
}

.appeals-dictionaries__section > header > div {
  display: flex;
  align-items: center;
  gap: var(--dv-space-2);
}

.appeals-dictionaries__section h2 {
  margin: 0;
  font-size: 1.6rem;
}

.appeals-dictionaries__section > header span {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
}

.appeals-dictionaries__section > header p {
  max-width: 38rem;
  margin: 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-sm);
}

.appeals-dictionaries__table-wrap {
  background: var(--dv-surface);
}

/* Sized to fit beside the editor at desktop widths; below that the table
   scrolls inside its own box. */
.appeals-dictionaries table {
  width: 100%;
  min-width: 36rem;
  border-collapse: collapse;
}

.appeals-dictionaries th,
.appeals-dictionaries td {
  padding: var(--dv-space-3);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  text-align: left;
  vertical-align: middle;
}

.appeals-dictionaries tbody tr:last-child td {
  border-bottom: 0;
}

.appeals-dictionaries th {
  color: var(--dv-text-muted);
  background: var(--dv-surface-sunken);
  font-size: var(--dv-text-2xs);
  text-transform: uppercase;
  white-space: nowrap;
}

.appeals-dictionaries td {
  font-size: var(--dv-text-sm);
}

.appeals-dictionaries td i {
  display: inline-block;
  width: 0.75rem;
  height: 0.75rem;
  margin-right: var(--dv-space-2);
  border-radius: 50%;
}

.appeals-dictionaries td small {
  display: block;
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
}

.appeals-dictionaries td > span {
  display: inline-block;
  margin: var(--dv-space-1);
  padding: var(--dv-space-1) var(--dv-space-2);
  background: var(--dv-surface-sunken);
  font-size: var(--dv-text-2xs);
  white-space: nowrap;
}

.appeals-dictionaries__row-actions {
  display: flex;
  gap: var(--dv-space-1);
  justify-content: flex-end;
}

.appeals-dictionaries__form {
  gap: var(--dv-space-4);
}

.appeals-dictionaries__form h3 {
  margin: 0;
  font-size: var(--dv-title-card);
}

.appeals-dictionaries__compact {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--dv-space-3);
}

/* A native colour well, sized to sit on the same line as the kit inputs. */
.appeals-dictionaries__color {
  display: block;
  width: 100%;
  height: 2rem;
  padding: 2px;
  border: var(--dv-border-width) solid var(--dv-border-strong);
  border-radius: var(--dv-radius-sm);
  background: var(--dv-surface);
  cursor: pointer;
}

.appeals-dictionaries__flags {
  grid-template-columns: minmax(0, 1fr);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

@media (max-width: 42rem) {
  .appeals-dictionaries__section > header {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
