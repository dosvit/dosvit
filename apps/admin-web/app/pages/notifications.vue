<!-- biome-ignore lint/style/useVueMultiWordComponentNames: Nuxt page filenames intentionally define route paths. -->
<script setup lang="ts">
import { useUnsavedChanges } from '@dosvit/admin-forms/unsaved-changes'
import type {
  NotificationRequestDetail,
  NotificationRequestState,
} from '@dosvit/contracts/notifications'
import { computed, reactive, ref } from 'vue'

import { useNotificationsClient } from '@/notifications/notifications-client'

defineOptions({ name: 'NotificationAdministrationPage' })

const client = useNotificationsClient()
const requestPage = ref(1)
const suppressionPage = ref(1)
const selected = ref<NotificationRequestDetail | null>(null)
const detailPending = ref(false)
const activeAction = ref('')
const notice = ref('')
const actionError = ref('')
const requestFilters = reactive({
  state: '' as '' | NotificationRequestState,
  featureKey: '',
  recipientQuery: '',
})
const activeSuppressionsOnly = ref(true)
const suppressionQuery = ref('')
const suppressionDraft = reactive({
  recipientEmail: '',
  featureKey: '',
  templateKey: '',
  reasonCode: 'manual-suppression',
})
const { markSaved: markSuppressionSaved } = useUnsavedChanges(suppressionDraft)

const requestPageSize = 20
const suppressionPageSize = 20

const {
  data: requests,
  error: requestsError,
  pending: requestsPending,
  refresh: refreshRequests,
} = await useAsyncData('notification-administration:requests', () =>
  client.listRequests({
    page: requestPage.value,
    pageSize: requestPageSize,
    states: requestFilters.state ? [requestFilters.state] : undefined,
    featureKey: requestFilters.featureKey.trim() || undefined,
    recipientQuery: requestFilters.recipientQuery,
  }),
)

const {
  data: suppressions,
  error: suppressionsError,
  pending: suppressionsPending,
  refresh: refreshSuppressions,
} = await useAsyncData('notification-administration:suppressions', () =>
  client.listSuppressions({
    page: suppressionPage.value,
    pageSize: suppressionPageSize,
    activeOnly: activeSuppressionsOnly.value,
    recipientQuery: suppressionQuery.value,
  }),
)

const requestPageCount = computed(() =>
  Math.max(1, Math.ceil((requests.value?.total ?? 0) / requestPageSize)),
)
const suppressionPageCount = computed(() =>
  Math.max(
    1,
    Math.ceil((suppressions.value?.total ?? 0) / suppressionPageSize),
  ),
)

const requestStates: readonly {
  readonly value: '' | NotificationRequestState
  readonly label: string
}[] = [
  { value: '', label: 'Усі стани' },
  { value: 'pending', label: 'У черзі' },
  { value: 'processing', label: 'Обробляється' },
  { value: 'delivered', label: 'Доставлено' },
  { value: 'failed', label: 'Помилка' },
  { value: 'suppressed', label: 'Заблоковано' },
  { value: 'cancelled', label: 'Скасовано' },
]

const stateLabel = (state: NotificationRequestState): string =>
  requestStates.find((option) => option.value === state)?.label ?? state

const stateColor = (
  state: NotificationRequestState,
): 'error' | 'neutral' | 'success' | 'warning' => {
  if (state === 'delivered') return 'success'
  if (state === 'failed') return 'error'
  if (state === 'pending' || state === 'processing') return 'warning'
  return 'neutral'
}

const attemptOutcomeLabel = (
  outcome: NotificationRequestDetail['attempts'][number]['outcome'],
): string => {
  if (outcome === 'delivered') return 'Доставлено'
  if (outcome === 'temporary-failure') return 'Тимчасова помилка'
  return 'Остаточна помилка'
}

const formatDate = (value: string | null): string => {
  if (!value) return '—'
  return new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

const clearFeedback = (): void => {
  notice.value = ''
  actionError.value = ''
}

const runAction = async (
  key: string,
  success: string,
  operation: () => Promise<unknown>,
): Promise<void> => {
  activeAction.value = key
  clearFeedback()
  try {
    await operation()
    await Promise.all([refreshRequests(), refreshSuppressions()])
    if (selected.value) {
      selected.value = await client.getRequest({
        requestId: selected.value.request.id,
      })
    }
    notice.value = success
  } catch {
    actionError.value =
      'Операцію не виконано. Оновіть дані й перевірте поточний стан запису.'
  } finally {
    activeAction.value = ''
  }
}

const searchRequests = async (): Promise<void> => {
  requestPage.value = 1
  selected.value = null
  await refreshRequests()
}

const changeRequestPage = async (page: number): Promise<void> => {
  requestPage.value = page
  selected.value = null
  await refreshRequests()
}

const searchSuppressions = async (): Promise<void> => {
  suppressionPage.value = 1
  await refreshSuppressions()
}

const changeSuppressionPage = async (page: number): Promise<void> => {
  suppressionPage.value = page
  await refreshSuppressions()
}

const openRequest = async (requestId: string): Promise<void> => {
  detailPending.value = true
  clearFeedback()
  try {
    selected.value = await client.getRequest({ requestId })
  } catch {
    actionError.value = 'Не вдалося завантажити історію доставки.'
  } finally {
    detailPending.value = false
  }
}

const createSuppression = async (): Promise<void> => {
  const recipientEmail = suppressionDraft.recipientEmail
  await runAction(
    'create-suppression',
    'Блокування доставки додано.',
    async () => {
      await client.createSuppression({
        recipientEmail,
        featureKey: suppressionDraft.featureKey.trim() || null,
        templateKey: suppressionDraft.templateKey.trim() || null,
        reasonCode: suppressionDraft.reasonCode,
      })
      suppressionDraft.recipientEmail = ''
      suppressionDraft.featureKey = ''
      suppressionDraft.templateKey = ''
      suppressionDraft.reasonCode = 'manual-suppression'
      markSuppressionSaved()
    },
  )
}

useHead({ title: 'Доставка повідомлень · Керування' })
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy notifications-page">
    <header class="dv-page-header notifications-heading">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Керування доставкою</p>
        <h1 class="dv-page-header__title">Доставка повідомлень</h1>
        <span class="dv-page-header__lead">
          Переглядайте чергу та історію спроб, повторюйте безпечні доставки й
          керуйте блокуваннями одержувачів у базі поточної громади.
        </span>
      </div>
      <UIcon name="i-lucide-mail-check" aria-hidden="true" />
    </header>

    <UAlert
      v-if="requestsError || suppressionsError"
      color="error"
      variant="subtle"
      title="Операційні дані недоступні"
      description="Перевірте підключення до бази громади або зверніться до адміністратора доступу."
    />
    <UAlert
      v-else-if="actionError"
      color="error"
      variant="subtle"
      title="Дію не виконано"
      :description="actionError"
    />
    <UAlert
      v-else-if="notice"
      color="success"
      variant="subtle"
      title="Готово"
      :description="notice"
    />
    <section class="notification-metrics" aria-label="Стан черги повідомлень">
      <article>
        <span>Очікують</span>
        <strong>{{ requests?.metrics.pending ?? 0 }}</strong>
      </article>
      <article>
        <span>Обробляються</span>
        <strong>{{ requests?.metrics.processing ?? 0 }}</strong>
      </article>
      <article>
        <span>Помилки</span>
        <strong>{{ requests?.metrics.failed ?? 0 }}</strong>
      </article>
      <article>
        <span>Заблоковані</span>
        <strong>{{ requests?.metrics.suppressed ?? 0 }}</strong>
      </article>
      <article>
        <span>Доставлені</span>
        <strong>{{ requests?.metrics.delivered ?? 0 }}</strong>
      </article>
    </section>

    <section class="operations-panel" aria-labelledby="delivery-history-title">
      <header class="section-heading">
        <div>
          <p>Журнал</p>
          <h2 id="delivery-history-title">Запити на доставку</h2>
        </div>
        <span>{{ requests?.total ?? 0 }} записів</span>
      </header>

      <form class="notification-filters" @submit.prevent="searchRequests">
        <label>
          <span>Стан</span>
          <select v-model="requestFilters.state" name="state">
            <option
              v-for="option in requestStates"
              :key="option.value || 'all'"
              :value="option.value"
            >
              {{ option.label }}
            </option>
          </select>
        </label>
        <label>
          <span>Модуль</span>
          <input
            v-model="requestFilters.featureKey"
            name="featureKey"
            maxlength="64"
            placeholder="petitions"
          />
        </label>
        <label>
          <span>Пошта одержувача</span>
          <input
            v-model="requestFilters.recipientQuery"
            name="recipientQuery"
            maxlength="254"
            placeholder="name@example.test"
          />
        </label>
        <UButton type="submit" :loading="requestsPending">
          Застосувати
        </UButton>
      </form>

      <div
        class="dv-table-scroll table-scroll"
        role="region"
        aria-labelledby="delivery-history-title"
        tabindex="0"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Стан</th>
              <th scope="col">Тип повідомлення</th>
              <th scope="col">Одержувач</th>
              <th scope="col">Спроби</th>
              <th scope="col">Оновлено</th>
              <th scope="col"><span class="visually-hidden">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="request in requests?.items ?? []" :key="request.id">
              <td>
                <UBadge :color="stateColor(request.state)" variant="subtle">
                  {{ stateLabel(request.state) }}
                </UBadge>
              </td>
              <td>
                <strong>{{ request.featureKey }}</strong>
                <small>{{ request.templateKey }} · v{{ request.templateVersion }}</small>
              </td>
              <td>
                <strong>{{ request.recipientDisplayName ?? 'Без імені' }}</strong>
                <small>{{ request.recipientEmail }}</small>
              </td>
              <td>{{ request.attemptCount }}</td>
              <td>{{ formatDate(request.updatedAt) }}</td>
              <td>
                <UButton
                  type="button"
                  color="neutral"
                  variant="outline"
                  size="sm"
                  :loading="detailPending && selected?.request.id === request.id"
                  @click="openRequest(request.id)"
                >
                  Історія
                </UButton>
              </td>
            </tr>
            <tr v-if="!requestsPending && !requests?.items.length">
              <td colspan="6" class="empty-cell">За фільтрами записів немає.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <nav class="pagination" aria-label="Сторінки журналу доставки">
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          :disabled="requestPage <= 1"
          @click="changeRequestPage(requestPage - 1)"
        >
          Назад
        </UButton>
        <span>Сторінка {{ requestPage }} з {{ requestPageCount }}</span>
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          :disabled="requestPage >= requestPageCount"
          @click="changeRequestPage(requestPage + 1)"
        >
          Далі
        </UButton>
      </nav>
    </section>

    <section
      v-if="selected"
      class="operations-panel request-detail"
      aria-labelledby="request-detail-title"
    >
      <header class="section-heading">
        <div>
          <p>Деталі</p>
          <h2 id="request-detail-title">{{ selected.request.templateKey }}</h2>
        </div>
        <UBadge :color="stateColor(selected.request.state)" variant="subtle">
          {{ stateLabel(selected.request.state) }}
        </UBadge>
      </header>
      <dl>
        <div><dt>Ідентифікатор</dt><dd>{{ selected.request.id }}</dd></div>
        <div><dt>Одержувач</dt><dd>{{ selected.request.recipientEmail }}</dd></div>
        <div><dt>Доступно з</dt><dd>{{ formatDate(selected.request.availableAt) }}</dd></div>
        <div><dt>Помилка</dt><dd>{{ selected.request.lastErrorCode ?? '—' }}</dd></div>
        <div><dt>Ідентифікатор провайдера</dt><dd>{{ selected.request.providerMessageId ?? '—' }}</dd></div>
      </dl>
      <div class="detail-actions">
        <UButton
          v-if="['failed', 'suppressed', 'cancelled'].includes(selected.request.state)"
          type="button"
          :loading="activeAction === `retry:${selected.request.id}`"
          @click="
            runAction(
              `retry:${selected.request.id}`,
              'Запит повернуто до черги.',
              () => client.retryRequest({ requestId: selected!.request.id }),
            )
          "
        >
          Повторити доставку
        </UButton>
        <UButton
          v-if="['pending', 'failed'].includes(selected.request.state)"
          type="button"
          color="neutral"
          variant="outline"
          :loading="activeAction === `cancel:${selected.request.id}`"
          @click="
            runAction(
              `cancel:${selected.request.id}`,
              'Запит скасовано.',
              () => client.cancelRequest({ requestId: selected!.request.id }),
            )
          "
        >
          Скасувати
        </UButton>
      </div>
      <div
        class="dv-table-scroll table-scroll"
        role="region"
        aria-label="Історія спроб доставки"
        tabindex="0"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Спроба</th>
              <th scope="col">Результат</th>
              <th scope="col">Код / ідентифікатор</th>
              <th scope="col">Завершено</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="attempt in selected.attempts" :key="attempt.id">
              <td>{{ attempt.attemptNumber }}</td>
              <td>{{ attemptOutcomeLabel(attempt.outcome) }}</td>
              <td>{{ attempt.errorCode ?? attempt.providerMessageId ?? '—' }}</td>
              <td>{{ formatDate(attempt.completedAt) }}</td>
            </tr>
            <tr v-if="selected.attempts.length === 0">
              <td colspan="4" class="empty-cell">Спроб доставки ще не було.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="operations-panel" aria-labelledby="suppressions-title">
      <header class="section-heading">
        <div>
          <p>Безпека доставки</p>
          <h2 id="suppressions-title">Блокування одержувачів</h2>
        </div>
        <span>{{ suppressions?.total ?? 0 }} записів</span>
      </header>

      <form class="suppression-form" @submit.prevent="createSuppression">
        <label>
          <span>Електронна пошта</span>
          <input
            v-model="suppressionDraft.recipientEmail"
            name="suppressionEmail"
            type="email"
            maxlength="254"
            required
          />
        </label>
        <label>
          <span>Модуль (необов’язково)</span>
          <input
            v-model="suppressionDraft.featureKey"
            name="suppressionFeature"
            maxlength="64"
            placeholder="petitions"
          />
        </label>
        <label>
          <span>Шаблон (необов’язково)</span>
          <input
            v-model="suppressionDraft.templateKey"
            name="suppressionTemplate"
            maxlength="96"
            placeholder="petition-published"
          />
        </label>
        <label>
          <span>Причина</span>
          <input
            v-model="suppressionDraft.reasonCode"
            name="suppressionReason"
            maxlength="64"
            required
          />
        </label>
        <UButton type="submit" :loading="activeAction === 'create-suppression'">
          Додати блокування
        </UButton>
      </form>

      <form class="suppression-search" @submit.prevent="searchSuppressions">
        <label>
          <span>Пошук за адресою</span>
          <input v-model="suppressionQuery" maxlength="254" />
        </label>
        <label class="checkbox-label">
          <input v-model="activeSuppressionsOnly" type="checkbox" />
          <span>Лише активні</span>
        </label>
        <UButton type="submit" color="neutral" variant="outline">
          Застосувати
        </UButton>
      </form>

      <div
        class="dv-table-scroll table-scroll"
        role="region"
        aria-labelledby="suppressions-title"
        tabindex="0"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Одержувач</th>
              <th scope="col">Область</th>
              <th scope="col">Причина</th>
              <th scope="col">Створено</th>
              <th scope="col"><span class="visually-hidden">Дії</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="suppression in suppressions?.items ?? []" :key="suppression.id">
              <td>{{ suppression.recipientEmail }}</td>
              <td>
                {{ suppression.featureKey ?? 'Усі модулі' }}
                <small v-if="suppression.templateKey">{{ suppression.templateKey }}</small>
              </td>
              <td>{{ suppression.reasonCode }}</td>
              <td>{{ formatDate(suppression.createdAt) }}</td>
              <td>
                <UButton
                  v-if="suppression.liftedAt === null"
                  type="button"
                  color="neutral"
                  variant="outline"
                  size="sm"
                  :loading="activeAction === `lift:${suppression.id}`"
                  @click="
                    runAction(
                      `lift:${suppression.id}`,
                      'Блокування знято.',
                      () =>
                        client.liftSuppression({
                          suppressionId: suppression.id,
                        }),
                    )
                  "
                >
                  Зняти
                </UButton>
                <span v-else>Знято {{ formatDate(suppression.liftedAt) }}</span>
              </td>
            </tr>
            <tr v-if="!suppressionsPending && !suppressions?.items.length">
              <td colspan="5" class="empty-cell">Блокувань за фільтрами немає.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <nav class="pagination" aria-label="Сторінки блокувань доставки">
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          :disabled="suppressionPage <= 1"
          @click="changeSuppressionPage(suppressionPage - 1)"
        >
          Назад
        </UButton>
        <span>Сторінка {{ suppressionPage }} з {{ suppressionPageCount }}</span>
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          :disabled="suppressionPage >= suppressionPageCount"
          @click="changeSuppressionPage(suppressionPage + 1)"
        >
          Далі
        </UButton>
      </nav>
    </section>
  </main>
</template>

<style scoped>

.notifications-heading,
.section-heading,
.pagination,
.detail-actions {
  display: flex;
  gap: var(--dv-space-4);
  align-items: center;
  justify-content: space-between;
}

.notifications-heading p,
.section-heading p {
  margin: 0;
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

.notifications-heading h1 {
  margin: var(--dv-space-1) 0 var(--dv-space-2);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
}

.notifications-heading span,
.section-heading > span,
.pagination,
td small {
  color: var(--dv-text-muted);
}

.notifications-heading > svg {
  flex: 0 0 auto;
  width: clamp(3.5rem, 8vw, 6rem);
  height: clamp(3.5rem, 8vw, 6rem);
  padding: var(--dv-space-4);
  color: white;
  background: var(--dosvit-gradient);
}

.notification-metrics {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--dv-space-3);
}

.notification-metrics article,
.operations-panel {
  border: var(--dv-border-width) solid var(--dv-border);
  background: white;
}

.notification-metrics article {
  display: grid;
  gap: var(--dv-space-1);
  padding: var(--dv-space-4);
}

.notification-metrics span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

.notification-metrics strong {
  font-size: 2rem;
}

.operations-panel {
  display: grid;
  gap: var(--dv-space-4);
  padding: clamp(1rem, 2vw, 1.5rem);
}

.section-heading h2 {
  margin: var(--dv-space-1) 0 0;
  font-size: var(--dv-title-section);
}

.notification-filters,
.suppression-form,
.suppression-search {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  gap: var(--dv-space-3);
  align-items: end;
}

.suppression-form {
  grid-template-columns: repeat(4, minmax(0, 1fr)) auto;
  padding: var(--dv-space-4);
  background: var(--dv-surface-sunken);
}

.suppression-search {
  grid-template-columns: minmax(14rem, 1fr) auto auto;
}

label {
  display: grid;
  gap: var(--dv-space-2);
}

label > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
}

input,
select {
  width: 100%;
  min-height: 2.65rem;
  padding: var(--dv-space-3) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border-strong);
  border-radius: 0;
  background: white;
  color: inherit;
  font: inherit;
}

.checkbox-label {
  display: flex;
  min-height: 2.65rem;
  align-items: center;
  gap: var(--dv-space-2);
}

.checkbox-label input {
  width: 1.1rem;
  min-height: 1.1rem;
}

.table-scroll {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: var(--dv-space-3) var(--dv-space-3);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  text-align: left;
  vertical-align: top;
}

th {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  letter-spacing: var(--dv-tracking-wide);
  text-transform: uppercase;
}

td strong,
td small {
  display: block;
}

td small {
  margin-top: var(--dv-space-1);
  font-size: var(--dv-text-xs);
}

.empty-cell {
  padding: var(--dv-space-8);
  color: var(--dv-text-muted);
  text-align: center;
}

.request-detail dl {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--dv-space-3);
  margin: 0;
}

.request-detail dl > div {
  min-width: 0;
  padding: var(--dv-space-3);
  background: var(--dv-surface-sunken);
}

.request-detail dt {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  text-transform: uppercase;
}

.request-detail dd {
  overflow-wrap: anywhere;
  margin: var(--dv-space-1) 0 0;
}

.detail-actions {
  justify-content: flex-start;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 70rem) {
  .notification-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .notification-filters,
  .suppression-form,
  .request-detail dl {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 44rem) {
  .notifications-heading > svg {
    display: none;
  }

  .notification-metrics,
  .notification-filters,
  .suppression-form,
  .suppression-search,
  .request-detail dl {
    grid-template-columns: 1fr;
  }

  .section-heading,
  .pagination {
    align-items: flex-start;
    flex-wrap: wrap;
  }
}
</style>
