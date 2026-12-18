<script setup lang="ts">
import { useUnsavedChangesRegistry } from '@dosvit/admin-forms/unsaved-changes'
import type {
  PlatformFeatureList,
  PlatformFeatureState,
} from '@dosvit/contracts/platform'
import { ORPCError } from '@orpc/client'
import { createError, refreshNuxtData, useAsyncData } from 'nuxt/app'
import { computed, ref } from 'vue'

import { featureIcon } from '@/platform/feature-icons'
import { type AdminFeature, adminFeatureRegistry } from '@/platform/features'
import { usePlatformClient } from '@/platform/platform-client'

type PendingFeatureChange = {
  readonly feature: AdminFeature
  readonly state: PlatformFeatureState
  readonly enabled: boolean
}

type PendingNavigationChange = {
  readonly feature: AdminFeature
  readonly state: PlatformFeatureState
  navigationEnabled: boolean
  navigationOrder: number
  adminNavigationEnabled: boolean
  extendedNavigationEnabled: boolean
  extendedNavigationOrder: number
  setAsDefault: boolean
}

defineOptions({ name: 'MunicipalityFeaturesPage' })

function isFeatureAdministrationAuthorizationError(error: unknown): boolean {
  let current = error
  while (current instanceof Error) {
    if (
      current instanceof ORPCError &&
      (current.code === 'UNAUTHORIZED' || current.code === 'FORBIDDEN')
    ) {
      return true
    }
    current = current.cause
  }
  return false
}

const client = usePlatformClient()
const {
  data: featureAdministration,
  error: loadError,
  refresh,
} = await useAsyncData<PlatformFeatureList>(
  'platform-feature-administration',
  () => client.features.list({}),
)

if (!featureAdministration.value) {
  const unauthorized = isFeatureAdministrationAuthorizationError(
    loadError.value,
  )
  throw createError({
    statusCode: unauthorized ? 403 : 503,
    message: unauthorized
      ? 'Недостатньо прав для керування модулями громади'
      : 'Налаштування модулів тимчасово недоступні',
    cause: loadError.value,
  })
}

const pendingChange = ref<PendingFeatureChange | null>(null)
const pendingNavigation = ref<PendingNavigationChange | null>(null)
const savingFeatureKey = ref<string | null>(null)
const notice = ref('')
const failure = ref('')
const unsaved = useUnsavedChangesRegistry()
unsaved.register('feature-navigation', () =>
  pendingNavigation.value
    ? {
        navigationEnabled: pendingNavigation.value.navigationEnabled,
        navigationOrder: pendingNavigation.value.navigationOrder,
        adminNavigationEnabled: pendingNavigation.value.adminNavigationEnabled,
        extendedNavigationEnabled:
          pendingNavigation.value.extendedNavigationEnabled,
        extendedNavigationOrder:
          pendingNavigation.value.extendedNavigationOrder,
        setAsDefault: pendingNavigation.value.setAsDefault,
      }
    : null,
)

const enabledCount = computed(
  () =>
    featureAdministration.value?.features.filter((feature) => feature.enabled)
      .length ?? 0,
)

const availableFeatures = computed(() =>
  (featureAdministration.value?.features ?? []).flatMap((state) => {
    const feature = adminFeatureRegistry.get(state.key)
    return feature ? [{ feature, state }] : []
  }),
)

const unavailableKeys = computed(() =>
  (featureAdministration.value?.features ?? [])
    .filter((state) => !adminFeatureRegistry.has(state.key))
    .map((state) => state.key),
)

const defaultFeatureLabel = computed(() => {
  const key = featureAdministration.value?.defaultFeatureKey
  return key ? (adminFeatureRegistry.get(key)?.label ?? key) : 'Не визначено'
})

function requestFeatureChange(
  feature: AdminFeature,
  state: PlatformFeatureState,
  enabled: boolean,
): void {
  if (enabled === state.enabled) {
    return
  }
  if (!enabled && enabledCount.value <= 1) {
    failure.value =
      'У громаді має залишатися щонайменше один увімкнений модуль.'
    return
  }

  notice.value = ''
  failure.value = ''
  pendingChange.value = { feature, state, enabled }
}

async function applyFeatureChange(): Promise<void> {
  const change = pendingChange.value
  if (!change) {
    return
  }

  savingFeatureKey.value = change.feature.key
  notice.value = ''
  failure.value = ''

  try {
    featureAdministration.value = await client.features.setEnabled({
      featureKey: change.feature.key,
      enabled: change.enabled,
      expectedRevision: change.state.revision,
    })
    notice.value = change.enabled
      ? `Модуль «${change.feature.label}» увімкнено.`
      : `Модуль «${change.feature.label}» вимкнено. Його дані збережено.`
    pendingChange.value = null
    await refreshNuxtData('dosvit-platform-bootstrap')
  } catch {
    failure.value =
      'Не вдалося змінити стан. Дані могли оновитися в іншій вкладці — перелік перезавантажено.'
    pendingChange.value = null
    await refresh()
  } finally {
    savingFeatureKey.value = null
  }
}

function editNavigation(
  feature: AdminFeature,
  state: PlatformFeatureState,
): void {
  if (pendingNavigation.value && !unsaved.canDiscard('feature-navigation')) {
    return
  }
  notice.value = ''
  failure.value = ''
  pendingNavigation.value = {
    feature,
    state,
    navigationEnabled: state.navigationEnabled,
    navigationOrder: state.navigationOrder,
    adminNavigationEnabled: state.adminNavigationEnabled,
    extendedNavigationEnabled: state.extendedNavigationEnabled,
    extendedNavigationOrder:
      state.extendedNavigationOrder ?? state.navigationOrder,
    setAsDefault: state.isDefault,
  }
  unsaved.markSaved('feature-navigation')
}

function closeNavigation(open = false): void {
  if (open || !pendingNavigation.value) return
  if (!unsaved.canDiscard('feature-navigation')) return
  pendingNavigation.value = null
  unsaved.markSaved('feature-navigation')
}

async function applyNavigationChange(): Promise<void> {
  const change = pendingNavigation.value
  if (!change) {
    return
  }

  if (
    !Number.isInteger(change.navigationOrder) ||
    (change.extendedNavigationEnabled &&
      !Number.isInteger(change.extendedNavigationOrder))
  ) {
    failure.value = 'Порядок навігації має бути цілим числом.'
    return
  }

  savingFeatureKey.value = change.feature.key
  notice.value = ''
  failure.value = ''

  try {
    const commonInput = {
      featureKey: change.feature.key,
      navigationEnabled: change.navigationEnabled,
      navigationOrder: change.navigationOrder,
      adminNavigationEnabled: change.adminNavigationEnabled,
      setAsDefault: change.setAsDefault,
      expectedRevision: change.state.revision,
    }
    featureAdministration.value = change.extendedNavigationEnabled
      ? await client.features.configureNavigation({
          ...commonInput,
          extendedNavigationEnabled: true,
          extendedNavigationOrder: change.extendedNavigationOrder,
        })
      : await client.features.configureNavigation({
          ...commonInput,
          extendedNavigationEnabled: false,
          extendedNavigationOrder: null,
        })
    notice.value = `Навігацію модуля «${change.feature.label}» оновлено.`
    pendingNavigation.value = null
    unsaved.markSaved('feature-navigation')
    await refreshNuxtData('dosvit-platform-bootstrap')
  } catch {
    failure.value =
      'Не вдалося зберегти навігацію. Дані могли оновитися в іншій вкладці — закрийте редактор, оновіть перелік і повторіть.'
  } finally {
    savingFeatureKey.value = null
  }
}
</script>

<template>
  <main class="dv-page is-wide dv-stack is-cozy feature-management">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow feature-management__eyebrow">Налаштування громади</p>
        <h1 class="dv-page-header__title">Модулі громади</h1>
        <p class="dv-page-header__lead">
          Визначайте, які можливості доступні мешканцям і працівникам. Вимкнення
          приховує модуль, але не видаляє його записи чи налаштування.
        </p>
      </div>
      <UBadge color="neutral" variant="subtle">
        {{ enabledCount }} з {{ availableFeatures.length }} увімкнено
      </UBadge>
    </header>

    <div class="feature-management__status" aria-live="polite">
      <UAlert
        v-if="failure"
        color="error"
        variant="subtle"
        title="Зміну не виконано"
        :description="failure"
      />
      <UAlert
        v-else-if="notice"
        color="success"
        variant="subtle"
        title="Стан оновлено"
        :description="notice"
      />
      <UAlert
        v-if="unavailableKeys.length > 0"
        color="warning"
        variant="subtle"
        title="Частина модулів недоступна"
        description="Деякі налаштовані модулі зараз недоступні. Зверніться до служби підтримки."
      />
    </div>

    <section class="feature-management__summary" aria-label="Стан модулів">
      <UCard>
        <span>Доступно</span>
        <strong>{{ availableFeatures.length }}</strong>
        <small>Можливості, які підтримує DOSVIT</small>
      </UCard>
      <UCard>
        <span>Увімкнено</span>
        <strong>{{ enabledCount }}</strong>
        <small>Доступні на сайті та в панелі керування</small>
      </UCard>
      <UCard>
        <span>Головний модуль</span>
        <strong>{{ defaultFeatureLabel }}</strong>
        <small>Відкривається як основний розділ громади</small>
      </UCard>
    </section>

    <section class="feature-catalog" aria-labelledby="feature-catalog-title">
      <div class="feature-catalog__heading">
        <div>
          <p>Каталог</p>
          <h2 id="feature-catalog-title">Доступні модулі</h2>
        </div>
        <p>Зміни набувають чинності одразу після підтвердження.</p>
      </div>

      <div class="feature-catalog__list">
        <article
          v-for="item in availableFeatures"
          :key="item.feature.key"
          class="feature-row"
          :data-enabled="item.state.enabled"
        >
          <span class="feature-row__mark" aria-hidden="true">
            <UIcon :name="featureIcon(item.feature.key)" />
          </span>
          <div class="feature-row__copy">
            <div>
              <h3>{{ item.feature.label }}</h3>
              <UBadge
                v-if="item.state.isDefault"
                color="info"
                variant="subtle"
              >
                Головний
              </UBadge>
            </div>
            <p>{{ item.feature.description }}</p>
            <small>
              {{ item.state.enabled ? 'Модуль доступний' : 'Модуль приховано' }}
              <template v-if="item.state.navigationEnabled">
                · у меню сайту
              </template>
              <template v-if="item.state.adminNavigationEnabled">
                · в обраному панелі
              </template>
              <template v-if="item.state.extendedNavigationEnabled">
                · у підвалі
              </template>
            </small>
          </div>
          <div class="feature-row__action">
            <UButton
              type="button"
              color="neutral"
              variant="outline"
              size="sm"
              :disabled="savingFeatureKey !== null"
              @click="editNavigation(item.feature, item.state)"
            >
              Навігація
            </UButton>
            <div class="feature-row__toggle">
              <span>{{ item.state.enabled ? 'Увімкнено' : 'Вимкнено' }}</span>
              <USwitch
                :model-value="item.state.enabled"
                :loading="savingFeatureKey === item.feature.key"
                :disabled="
                  savingFeatureKey !== null ||
                  (item.state.enabled && enabledCount <= 1)
                "
                :aria-label="`${item.state.enabled ? 'Вимкнути' : 'Увімкнути'} модуль ${item.feature.label}`"
                @update:model-value="
                  requestFeatureChange(
                    item.feature,
                    item.state,
                    Boolean($event),
                  )
                "
              />
            </div>
          </div>
        </article>
      </div>
    </section>

    <UModal
      :open="pendingChange !== null"
      :title="pendingChange?.enabled ? 'Увімкнути модуль?' : 'Вимкнути модуль?'"
      @update:open="pendingChange = null"
    >
      <template #body>
        <div v-if="pendingChange" class="feature-confirmation">
          <p>
            <strong>{{ pendingChange.feature.label }}</strong>
            <template v-if="pendingChange.enabled">
              стане доступним на сайті громади та в панелі керування.
            </template>
            <template v-else>
              зникне з публічного сайту й панелі керування. Усі дані та
              налаштування залишаться збереженими.
            </template>
          </p>
          <UAlert
            v-if="!pendingChange.enabled && pendingChange.state.isDefault"
            color="warning"
            variant="subtle"
            title="Зміниться головний модуль"
            description="Система автоматично вибере наступний увімкнений модуль."
          />
          <div class="dv-actions feature-confirmation__actions">
            <UButton
              type="button"
              color="neutral"
              variant="outline"
              @click="pendingChange = null"
            >
              Скасувати
            </UButton>
            <UButton
              type="button"
              :color="pendingChange.enabled ? 'primary' : 'error'"
              :loading="savingFeatureKey === pendingChange.feature.key"
              @click="applyFeatureChange"
            >
              {{ pendingChange.enabled ? 'Увімкнути' : 'Вимкнути' }}
            </UButton>
          </div>
        </div>
      </template>
    </UModal>

    <UModal
      :open="pendingNavigation !== null"
      title="Навігація модуля"
      @update:open="closeNavigation"
    >
      <template #body>
        <form
          v-if="pendingNavigation"
          class="navigation-editor"
          @submit.prevent="applyNavigationChange"
        >
          <header>
            <strong>{{ pendingNavigation.feature.label }}</strong>
            <p>
              Кожна зона навігації налаштовується окремо. Вимкнений модуль
              зберігає ці значення до повторного ввімкнення.
            </p>
          </header>

          <section>
            <UCheckbox
              v-model="pendingNavigation.navigationEnabled"
              label="Показувати в основному меню сайту"
            />
            <UFormField label="Порядок в основному меню">
              <UInput
                v-model.number="pendingNavigation.navigationOrder"
                type="number"
                :disabled="!pendingNavigation.navigationEnabled"
              />
            </UFormField>
          </section>

          <section>
            <UCheckbox
              v-model="pendingNavigation.adminNavigationEnabled"
              label="Показувати в обраному панелі керування"
            />
          </section>

          <section>
            <UCheckbox
              v-model="pendingNavigation.extendedNavigationEnabled"
              label="Показувати в додатковому меню підвалу"
            />
            <UFormField label="Порядок у підвалі">
              <UInput
                v-model.number="pendingNavigation.extendedNavigationOrder"
                type="number"
                :disabled="!pendingNavigation.extendedNavigationEnabled"
              />
            </UFormField>
          </section>

          <section>
            <UCheckbox
              v-model="pendingNavigation.setAsDefault"
              label="Відкривати як головний модуль громади"
              :disabled="
                pendingNavigation.state.isDefault ||
                !pendingNavigation.state.enabled
              "
            />
            <small v-if="!pendingNavigation.state.enabled">
              Спочатку ввімкніть модуль, щоб зробити його головним.
            </small>
          </section>

          <div class="dv-actions navigation-editor__actions">
            <UButton
              type="button"
              color="neutral"
              variant="outline"
              @click="closeNavigation()"
            >
              Скасувати
            </UButton>
            <UButton
              type="submit"
              :loading="savingFeatureKey === pendingNavigation.feature.key"
            >
              Зберегти навігацію
            </UButton>
          </div>
        </form>
      </template>
    </UModal>
  </main>
</template>

<style scoped>
.feature-management__eyebrow,
.feature-catalog__heading > div > p {
  margin: 0 0 var(--dv-space-2);
  color: var(--dv-accent);
  font-size: var(--dv-text-2xs);
  font-weight: var(--dv-weight-bold);
  letter-spacing: var(--dv-tracking-caps);
  text-transform: uppercase;
}

h1,
h2,
h3,
p {
  margin-top: 0;
}

h1 {
  margin-bottom: var(--dv-space-2);
  font-size: var(--dv-title-page);
  letter-spacing: var(--dv-tracking-tight);
  line-height: var(--dv-leading-tight);
}



.feature-management__status {
  display: grid;
  gap: var(--dv-space-2);
  margin-bottom: var(--dv-space-4);
}

.feature-management__summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--dv-space-3);
  margin-bottom: var(--dv-space-6);
}

.feature-management__summary :deep(.divide-y) {
  height: 100%;
}

.feature-management__summary span,
.feature-management__summary small {
  display: block;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.feature-management__summary strong {
  display: block;
  margin: var(--dv-space-2) 0;
  font-size: var(--dv-text-xl);
  letter-spacing: var(--dv-tracking-tight);
}

.feature-catalog {
  overflow: hidden;
  background: white;
  border: var(--dv-border-width) solid var(--dv-border);
  box-shadow: var(--dv-shadow-md);
}

.feature-catalog__heading {
  display: flex;
  gap: var(--dv-space-6);
  align-items: flex-end;
  justify-content: space-between;
  padding: var(--dv-space-6) var(--dv-space-6);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.feature-catalog__heading h2,
.feature-catalog__heading p {
  margin-bottom: 0;
}

.feature-catalog__heading > p {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.feature-row {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  gap: var(--dv-space-4);
  align-items: center;
  padding: var(--dv-space-5) var(--dv-space-6);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.feature-row:last-child {
  border-bottom: 0;
}

.feature-row:not([data-enabled='true']) {
  background: var(--dv-surface);
}

.feature-row__mark {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  color: white;
  background: var(--dv-text);
  font-size: var(--dv-text-lg);
}

.feature-row:not([data-enabled='true']) .feature-row__mark {
  color: var(--dv-text-muted);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
}

.feature-row__copy > div {
  display: flex;
  gap: var(--dv-space-2);
  align-items: center;
}

.feature-row h3,
.feature-row p {
  margin-bottom: var(--dv-space-1);
}

.feature-row h3 {
  font-size: var(--dv-text-md);
}

.feature-row p,
.feature-row small,
.feature-row__action > span {
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
}

.feature-row__action {
  display: grid;
  min-width: 154px;
  gap: var(--dv-space-3);
  justify-items: end;
}

.feature-row__toggle {
  display: flex;
  gap: var(--dv-space-3);
  align-items: center;
}

.feature-confirmation {
  display: grid;
  gap: var(--dv-space-4);
}

.feature-confirmation p {
  margin-bottom: 0;
  line-height: var(--dv-leading-normal);
}

.feature-confirmation__actions {
  display: flex;
  gap: var(--dv-space-2);
  justify-content: flex-end;
}

.navigation-editor {
  display: grid;
  gap: var(--dv-space-4);
}

.navigation-editor header p,
.navigation-editor section small {
  margin: var(--dv-space-1) 0 0;
  color: var(--dv-text-muted);
  font-size: var(--dv-text-xs);
  line-height: var(--dv-leading-normal);
}

.navigation-editor section {
  display: grid;
  gap: var(--dv-space-3);
  padding: var(--dv-space-3);
  background: var(--dv-surface-sunken);
  border: var(--dv-border-width) solid var(--dv-border);
}

.navigation-editor__actions {
  display: flex;
  gap: var(--dv-space-2);
  justify-content: flex-end;
}

@media (max-width: 760px) {
  .feature-management__heading,
  .feature-catalog__heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .feature-management__summary {
    grid-template-columns: 1fr;
  }

  .feature-row {
    grid-template-columns: 40px minmax(0, 1fr);
    padding: var(--dv-space-5);
  }

  .feature-row__action {
    grid-column: 2;
    grid-template-columns: auto 1fr;
    justify-items: stretch;
  }

  .feature-row__toggle {
    justify-content: flex-end;
  }
}
</style>
