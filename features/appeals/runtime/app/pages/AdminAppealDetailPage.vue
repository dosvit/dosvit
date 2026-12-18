<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import {
  type AppealAdminDetail,
  appealTransitionInputSchema,
  emptyAppealDocument,
} from '@dosvit/contracts/appeals'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import RichTextEditor from '@dosvit/rich-text/vue'
import { useAsyncData, useHead, useRoute } from 'nuxt/app'
import { computed, ref } from 'vue'

import {
  appealSourceLabels,
  appealTypeLabels,
  formatAppealDateTime,
} from '../../appeals-view'
import { useAppealsClient } from '../../use-appeals-client'
import AppealFiles from '../components/AppealFiles.vue'
import AppealRichText from '../components/AppealRichText.vue'
import AppealStatusBadge from '../components/AppealStatusBadge.vue'
import AppealsAdminNav from '../components/AppealsAdminNav.vue'

const route = useRoute()
const client = useAppealsClient()
const id = typeof route.params.id === 'string' ? route.params.id : ''
const {
  data: loaded,
  error,
  pending,
  refresh,
} = await useAsyncData(`appeal-admin:${id}`, async () => {
  const [appeal, references] = await Promise.all([
    client.admin.get({ id }),
    client.admin.references({}),
  ])
  return { appeal, references }
})

const current = ref<AppealAdminDetail | null>(loaded.value?.appeal ?? null)
const targetStatusId = ref('')
const reason = ref('')
const includeResponse = ref(false)
const response = ref<TiptapDocument>(structuredClone(emptyAppealDocument))
const responsibleValue = ref('')
const saving = ref(false)
const actionError = ref('')
const actionMessage = ref('')
const validationMessages = ref<string[]>([])
const { markSaved } = useUnsavedChanges(() => ({
  targetStatusId: targetStatusId.value,
  reason: reason.value,
  includeResponse: includeResponse.value,
  response: response.value,
  responsibleValue: responsibleValue.value,
}))
markSaved()

const availableRules = computed(() => {
  if (!current.value || !loaded.value) return []
  return loaded.value.references.transitionRules.filter(
    (rule) => rule.isActive && rule.fromStatusId === current.value?.status.id,
  )
})

const selectedRule = computed(() =>
  availableRules.value.find((rule) => rule.toStatusId === targetStatusId.value),
)

const statusFor = (statusId: string) =>
  loaded.value?.references.statuses.find((status) => status.id === statusId)

const transition = async (): Promise<void> => {
  if (!current.value) return
  validationMessages.value = []
  actionError.value = ''
  actionMessage.value = ''
  const [kind, referenceId] = responsibleValue.value.split(':', 2)
  const responsible = referenceId
    ? kind === 'unit'
      ? ({ kind: 'community-structure-unit', id: referenceId } as const)
      : ({ kind: 'enterprise', id: referenceId } as const)
    : null
  const parsed = appealTransitionInputSchema.safeParse({
    id: current.value.id,
    expectedRevision: current.value.revision,
    targetStatusId: targetStatusId.value,
    reason: reason.value.trim() || null,
    response: includeResponse.value ? response.value : null,
    responsible,
  })
  if (!parsed.success) {
    validationMessages.value = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'форма'}: ${issue.message}`,
    )
    return
  }
  saving.value = true
  try {
    current.value = await client.admin.transition(parsed.data)
    targetStatusId.value = ''
    reason.value = ''
    responsibleValue.value = ''
    includeResponse.value = false
    response.value = structuredClone(emptyAppealDocument)
    markSaved()
    actionMessage.value = 'Стан звернення оновлено й записано в історію.'
  } catch {
    actionError.value =
      'Перехід не виконано. Перевірте обов’язкову відповідь і відповідального або оновіть сторінку, якщо звернення вже змінив інший працівник.'
  } finally {
    saving.value = false
  }
}

useHead({
  title: computed(() =>
    current.value
      ? `${current.value.number} · Керування`
      : 'Звернення · Керування',
  ),
})
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy appeal-admin-detail">
    <AppealsAdminNav />
    <p v-if="pending" class="dv-state" aria-live="polite">Завантажуємо запис…</p>
    <section v-else-if="error || !current || !loaded" class="dv-state" role="alert">
      <h1>Запис не відкрито</h1>
      <p>Перевірте дозвіл, ідентифікатор або стан модуля.</p>
      <button type="button" @click="refresh()">Повторити</button>
    </section>

    <template v-else>
      <header class="appeal-admin-detail__heading">
        <div>
          <p>{{ appealTypeLabels[current.type] }} · {{ appealSourceLabels[current.source] }}</p>
          <h1>{{ current.number }}</h1>
          <div class="appeal-admin-detail__badges">
            <AppealStatusBadge :behavior="current.status.behavior" :label="current.status.label" />
            <span :class="current.isPublic ? 'public' : 'private'">{{ current.isPublic ? 'Публічне' : 'Приватне' }}</span>
          </div>
        </div>
        <NuxtLink to="/appeals/list"><UIcon name="i-lucide-arrow-left" aria-hidden="true" /> До журналу</NuxtLink>
      </header>

      <div class="dv-layout is-rail-start appeal-admin-detail__layout">
        <aside class="appeal-admin-detail__facts">
          <section>
            <span>Автор</span><strong>{{ current.author.displayName }}</strong>
            <a v-if="current.author.email" :href="`mailto:${current.author.email}`">{{ current.author.email }}</a>
            <a v-if="current.author.phone" :href="`tel:${current.author.phone}`">{{ current.author.phone }}</a>
          </section>
          <section v-if="current.submittedBy.actorId !== current.author.actorId">
            <span>Зареєстрував</span><strong>{{ current.submittedBy.displayName }}</strong>
          </section>
          <section>
            <span>Тема</span><strong>{{ current.topic.label }}</strong>
          </section>
          <section>
            <span>Повна адреса</span><strong>{{ current.address?.displayLabel ?? 'Не вказана' }}</strong>
            <small v-if="current.address">{{ current.address.provider === 'legacy-unverified' ? 'Імпортована, не перевірена' : current.address.provider }}</small>
          </section>
          <section>
            <span>Відповідальний</span><strong>{{ current.responsible?.title ?? 'Не призначено' }}</strong>
            <small v-if="current.responsible?.isHistorical">Архівний запис</small>
          </section>
          <section>
            <span>Подано</span><time :datetime="current.createdAt">{{ formatAppealDateTime(current.createdAt) }}</time>
            <span>Оновлено</span><time :datetime="current.updatedAt">{{ formatAppealDateTime(current.updatedAt) }}</time>
          </section>
        </aside>

        <div class="appeal-admin-detail__content">
          <section class="appeal-admin-detail__text">
            <p>Текст звернення</p>
            <AppealRichText :html="current.bodyHtml" />
          </section>
          <AppealFiles :media="current.media" :download="(relationId) => client.admin.download({ relationId })" />
          <section class="appeal-admin-detail__response">
            <p>Офіційна відповідь</p>
            <AppealRichText v-if="current.responseHtml" :html="current.responseHtml" />
            <span v-else>Відповіді ще немає.</span>
          </section>

          <section class="appeal-admin-detail__transition">
            <header><p>Наступна дія</p><h2>Змінити стан</h2></header>
            <p v-if="!availableRules.length" class="dv-notice">
              Для поточного стану немає активних переходів. Перевірте маршрут розгляду.
            </p>
            <form v-else @submit.prevent="transition">
              <label>
                <span>Новий стан</span>
                <select v-model="targetStatusId" required>
                  <option value="" disabled>Оберіть перехід</option>
                  <option v-for="rule in availableRules" :key="rule.id" :value="rule.toStatusId">{{ statusFor(rule.toStatusId)?.label ?? 'Невідомий стан' }}</option>
                </select>
              </label>
              <label>
                <span>Відповідальний підрозділ або підприємство</span>
                <select v-model="responsibleValue">
                  <option value="">Залишити поточного</option>
                  <optgroup label="Підрозділи">
                    <option v-for="unit in loaded.references.communityStructureUnits" :key="unit.id" :value="`unit:${unit.id}`">{{ unit.label }}</option>
                  </optgroup>
                  <optgroup label="Підприємства">
                    <option v-for="enterprise in loaded.references.enterprises" :key="enterprise.id" :value="`enterprise:${enterprise.id}`">{{ enterprise.title }}</option>
                  </optgroup>
                </select>
                <small v-if="selectedRule?.requiresResponsible">Для цього переходу відповідальний обов’язковий.</small>
                <small v-else>За потреби оберіть нового відповідального для цього етапу.</small>
              </label>
              <label>
                <span>Службова примітка</span>
                <textarea v-model="reason" maxlength="1000" rows="3" placeholder="Необов’язкова причина переходу" />
              </label>
              <label class="appeal-admin-detail__response-toggle">
                <input v-model="includeResponse" type="checkbox" />
                <span>Додати або замінити офіційну відповідь</span>
              </label>
              <p v-if="selectedRule?.requiresResponse" class="appeal-admin-detail__required">Для цього переходу відповідь обов’язкова.</p>
              <RichTextEditor v-if="includeResponse || selectedRule?.requiresResponse" v-model="response" />
              <div v-if="validationMessages.length" class="dv-notice is-danger" role="alert"><strong>Перевірте форму</strong><ul><li v-for="message in validationMessages" :key="message">{{ message }}</li></ul></div>
              <p v-if="actionError" class="dv-notice is-danger" role="alert">{{ actionError }}</p>
              <p v-if="actionMessage" class="dv-notice is-success" aria-live="polite">{{ actionMessage }}</p>
              <button type="submit" :disabled="saving || !targetStatusId">{{ saving ? 'Зберігаємо…' : 'Провести перехід' }}</button>
            </form>
          </section>

          <section class="appeal-admin-detail__history">
            <p>Незмінний журнал</p><h2>Історія розгляду</h2>
            <ol>
              <li v-for="event in [...current.history].reverse()" :key="event.id">
                <i :style="{ background: event.toStatus.color }" aria-hidden="true" />
                <div>
                  <strong>{{ event.toStatus.label }}</strong>
                  <span>{{ event.actor.displayName }} · {{ formatAppealDateTime(event.createdAt) }}</span>
                  <p v-if="event.reason">{{ event.reason }}</p>
                  <small v-if="event.imported">Імпортовано з попередньої системи</small>
                </div>
              </li>
            </ol>
          </section>
        </div>
      </div>
    </template>
  </main>
</template>

<style scoped>

.appeal-admin-detail__heading {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--dv-space-4);
  padding: var(--dv-space-6) 0;
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.appeal-admin-detail__heading p,
.appeal-admin-detail__text > p,
.appeal-admin-detail__response > p,
.appeal-admin-detail__transition header p,
.appeal-admin-detail__history > p {
  margin: 0;
  color: var(--dv-text);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.appeal-admin-detail h1 {
  margin: var(--dv-space-1) 0 var(--dv-space-3);
  font-family: ui-monospace, monospace;
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.appeal-admin-detail__heading > a {
  color: var(--dv-text);
  font-weight: var(--dv-weight-bold);
  text-decoration: none;
}

.appeal-admin-detail__badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-2);
}

.appeal-admin-detail__badges > span:not(:first-child) {
  padding: var(--dv-space-1) var(--dv-space-2);
  color: var(--dv-text-subtle);
  background: var(--dv-surface-sunken);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
}

.appeal-admin-detail__badges > span.public {
  color: var(--dv-text);
  background: var(--dv-success-soft);
}

.appeal-admin-detail__badges > span.private {
  color: var(--dv-text);
  background: var(--dv-warning-soft);
}



.appeal-admin-detail__facts {
  display: grid;
  border-top: 0.35rem solid var(--dv-text);
  background: var(--dv-surface-sunken);
}

.appeal-admin-detail__facts section {
  display: grid;
  gap: var(--dv-space-1);
  padding: var(--dv-space-4);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.appeal-admin-detail__facts span,
.appeal-admin-detail__facts small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
}

.appeal-admin-detail__facts a {
  color: var(--dv-text);
}

.appeal-admin-detail__content {
  display: grid;
  gap: var(--dv-space-12);
}

.appeal-admin-detail__text,
.appeal-admin-detail__response,
.appeal-admin-detail__transition,
.appeal-admin-detail__history {
  display: grid;
  gap: var(--dv-space-4);
}

.appeal-admin-detail__response {
  padding: var(--dv-space-6);
  border-left: 0.35rem solid var(--dv-warning);
  background: var(--dv-warning-soft);
}

.appeal-admin-detail__transition {
  padding: clamp(1.2rem, 4vw, 2rem);
  border: var(--dv-border-width) solid var(--dv-border);
}

.appeal-admin-detail__transition h2,
.appeal-admin-detail__history h2 {
  margin: var(--dv-space-1) 0 0;
  font-size: 1.7rem;
}

.appeal-admin-detail__transition form {
  display: grid;
  gap: var(--dv-space-4);
}

.appeal-admin-detail__transition label {
  display: grid;
  gap: var(--dv-space-1);
}

.appeal-admin-detail__transition label > span,
.appeal-admin-detail__transition label > small {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.appeal-admin-detail__transition select,
.appeal-admin-detail__transition textarea {
  padding: var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-surface);
  font: inherit;
}

.appeal-admin-detail__response-toggle {
  display: flex !important;
  align-items: center;
  gap: var(--dv-space-2) !important;
}

.appeal-admin-detail__transition button,
.appeal-admin-detail__state button {
  justify-self: start;
  padding: var(--dv-space-3) var(--dv-space-4);
  border: 0;
  color: var(--dv-text-inverse);
  background: var(--dv-surface-inverse);
  font: inherit;
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.appeal-admin-detail__transition button:disabled {
  background: var(--dv-text-muted);
  cursor: not-allowed;
}

.appeal-admin-detail__notice,
.appeal-admin-detail__required {
  margin: 0;
  padding: var(--dv-space-3);
  color: var(--dv-text);
  background: var(--dv-warning-soft);
}





.appeal-admin-detail__history ol {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.appeal-admin-detail__history li {
  display: grid;
  grid-template-columns: 0.8rem 1fr;
  gap: var(--dv-space-4);
  padding: var(--dv-space-4) 0;
  border-top: var(--dv-border-width) solid var(--dv-border);
}

.appeal-admin-detail__history i {
  width: 0.8rem;
  height: 0.8rem;
  margin-top: var(--dv-space-1);
  border-radius: 50%;
}

.appeal-admin-detail__history span,
.appeal-admin-detail__history small {
  display: block;
  margin-top: var(--dv-space-1);
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.appeal-admin-detail__history li p {
  margin-bottom: 0;
}



@media (max-width: 54rem) {


  .appeal-admin-detail__heading {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
