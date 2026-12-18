<script setup lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports lint/correctness/noUnusedVariables: Vue script-setup bindings are consumed by the template.
import dosvitLogoUrl from '@dosvit/design-assets/logo.svg?url'
import type { LandingSurfaceBindings } from '@dosvit/landing/runtime/surface'
import { landingSurfaceBindingsKey } from '@dosvit/landing/runtime/surface'
import { computed, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAdminAuthorization } from '@/auth/authorization-client'
import { featureIcon } from '@/platform/feature-icons'
import { adminFeatureRegistry, resolveAdminFeatures } from '@/platform/features'
import { usePlatformBootstrap } from '@/platform/use-platform-bootstrap'

const route = useRoute()
const adminMenuOpen = ref(false)
const adminMenuButton = ref<HTMLButtonElement | null>(null)
const { data: platformState, pending, refresh } = await usePlatformBootstrap()
const {
  data: authorizationState,
  pending: authorizationPending,
  refresh: refreshAuthorization,
} = await useAdminAuthorization()

const bootstrap = computed(() =>
  platformState.value?.status === 'ready'
    ? platformState.value.bootstrap
    : undefined,
)
const municipality = computed(() => bootstrap.value?.municipality)
const grantedScopes = computed<readonly string[] | undefined>(() =>
  authorizationState.value?.status === 'unrestricted'
    ? undefined
    : authorizationState.value?.status === 'ready'
      ? authorizationState.value.scopes
      : [],
)
const features = computed(() =>
  bootstrap.value && authorizationState.value?.status !== 'unavailable'
    ? resolveAdminFeatures(bootstrap.value.navigation, grantedScopes.value)
    : undefined,
)
const hasAdminScope = (scope: string): boolean =>
  grantedScopes.value === undefined || grantedScopes.value.includes(scope)
const canManageFeatures = computed(() =>
  hasAdminScope('municipality-features:manage'),
)
const canManageMembers = computed(() => hasAdminScope('members:manage'))
const canManageNotifications = computed(() =>
  hasAdminScope('notifications:manage'),
)
const canEditStaffProfile = computed(() => hasAdminScope('staff-profile:self'))
const canOperatePlatform = computed(() => hasAdminScope('platform:operate'))
const registryMismatch = computed(() =>
  import.meta.dev ? (features.value?.unknownKeys ?? []) : [],
)
const municipalityMark = computed(() =>
  createMunicipalityMark(
    municipality.value?.shortName ?? municipality.value?.name ?? '',
  ),
)
const landingBindings: LandingSurfaceBindings = {
  get municipality() {
    return {
      name: municipality.value?.name ?? 'Громада',
      region: municipality.value?.regionName ?? null,
      logoUrl: municipality.value?.branding?.logoUrl ?? null,
    }
  },
  get shortcuts() {
    const enabledKeys = new Set(
      bootstrap.value?.navigation.enabledFeatures.map((feature) => feature.key),
    )
    return Object.fromEntries(
      [...adminFeatureRegistry.values()].map((feature) => [
        feature.key,
        {
          featureKey: feature.key,
          label: feature.label,
          path: feature.publicPath,
          icon: null,
          isEnabled: enabledKeys.has(feature.key),
        },
      ]),
    )
  },
  contributions: {},
}

provide(landingSurfaceBindingsKey, landingBindings)

watch(
  () => route.fullPath,
  () => {
    adminMenuOpen.value = false
  },
)

useHead(() => ({
  htmlAttrs: {
    lang: municipality.value?.locale ?? 'uk-UA',
    'data-dosvit-theme': municipality.value?.theme ?? 'default',
  },
  title: municipality.value
    ? `Керування · ${municipality.value.shortName} · DOSVIT`
    : 'Керування · DOSVIT',
  meta: [
    {
      name: 'description',
      content: municipality.value
        ? `Керування цифровим простором громади ${municipality.value.name}.`
        : 'Панель керування громадою на платформі DOSVIT.',
    },
  ],
}))

function createMunicipalityMark(name: string): string {
  const words = name
    .trim()
    .split(/\s+/u)
    .filter((word) => word.length > 0)

  if (words.length === 0) {
    return 'D'
  }

  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toLocaleUpperCase('uk-UA')
}

function retryBootstrap(): void {
  void Promise.all([refresh(), refreshAuthorization()])
}

function toggleAdminMenu(): void {
  adminMenuOpen.value = !adminMenuOpen.value
}

function closeAdminMenuAndRestoreFocus(): void {
  if (!adminMenuOpen.value) {
    return
  }

  adminMenuOpen.value = false
  adminMenuButton.value?.focus()
}
</script>

<template>
  <UApp>
    <div
      v-if="pending || authorizationPending || !platformState || !authorizationState"
      class="admin-bootstrap-screen"
      aria-busy="true"
      aria-live="polite"
    >
      <UCard class="admin-bootstrap-card">
        <div class="admin-bootstrap-card__heading">
          <USkeleton class="admin-bootstrap-card__mark" />
          <div>
            <USkeleton class="admin-bootstrap-card__title" />
            <USkeleton class="admin-bootstrap-card__description" />
          </div>
        </div>
        <div class="admin-bootstrap-card__lines">
          <USkeleton />
          <USkeleton />
          <USkeleton />
        </div>
      </UCard>
    </div>

    <div
      v-else-if="platformState.status === 'unknown-municipality'"
      class="admin-bootstrap-screen"
    >
      <UCard class="admin-bootstrap-card">
        <template #header>
          <div>
            <h1>Громаду не знайдено</h1>
            <p>Ця адреса не має простору керування DOSVIT.</p>
          </div>
        </template>
        <UAlert
          color="error"
          variant="subtle"
          title="Невідома адреса"
          :description="platformState.hostname"
        />
        <template #footer>
          <UButton type="button" @click="retryBootstrap">
            Спробувати ще раз
          </UButton>
        </template>
      </UCard>
    </div>

    <div
      v-else-if="platformState.status === 'unavailable'"
      class="admin-bootstrap-screen"
    >
      <UCard class="admin-bootstrap-card">
        <template #header>
          <div>
            <h1>Панель тимчасово недоступна</h1>
            <p>Не вдалося завантажити налаштування громади.</p>
          </div>
        </template>
        <UAlert
          color="warning"
          variant="subtle"
          title="Адреса запиту"
          :description="platformState.hostname"
        />
        <template #footer>
          <UButton type="button" @click="retryBootstrap">
            Повторити
          </UButton>
        </template>
      </UCard>
    </div>

    <div
      v-else-if="authorizationState.status === 'unavailable'"
      class="admin-bootstrap-screen"
    >
      <UCard class="admin-bootstrap-card">
        <template #header>
          <div>
            <h1>Не вдалося перевірити доступ</h1>
            <p>Панель не показує модулі без підтверджених повноважень.</p>
          </div>
        </template>
        <UAlert
          color="warning"
          variant="subtle"
          title="Повторіть перевірку"
          description="Сеанс не втрачено. Спробуйте завантажити дозволи ще раз."
        />
        <template #footer>
          <UButton type="button" @click="retryBootstrap">
            Повторити
          </UButton>
        </template>
      </UCard>
    </div>

    <div
      v-else-if="registryMismatch.length > 0"
      class="admin-bootstrap-screen"
    >
      <UCard class="admin-bootstrap-card">
        <template #header>
          <div>
            <h1>Збірка не містить увімкнені модулі</h1>
            <p>Оновіть реєстр модулів адміністративного застосунку.</p>
          </div>
        </template>
        <UAlert
          color="error"
          variant="subtle"
          title="Невідомі ключі модулів"
          :description="registryMismatch.join(', ')"
        />
      </UCard>
    </div>

    <div
      v-else-if="municipality && features"
      class="admin-shell"
      :data-dosvit-theme="municipality.theme"
    >
      <a class="skip-link" href="#admin-main-content">
        Перейти до основного вмісту
      </a>

      <aside
        class="admin-sidebar"
        @keydown.esc="closeAdminMenuAndRestoreFocus"
      >
        <NuxtLink
          class="admin-brand"
          to="/"
          :aria-label="`Панель керування ${municipality.shortName}`"
        >
          <img class="admin-brand__logo" :src="dosvitLogoUrl" alt="DOSVIT" />
          <span>
            <small>Керування громадою</small>
          </span>
        </NuxtLink>

        <button
          ref="adminMenuButton"
          class="admin-menu-toggle"
          type="button"
          aria-controls="admin-primary-navigation"
          :aria-expanded="adminMenuOpen"
          @click="toggleAdminMenu"
        >
          <span>Модулі</span>
          <span aria-hidden="true">
            <UIcon
              :name="adminMenuOpen ? 'i-lucide-x' : 'i-lucide-menu'"
            />
          </span>
        </button>

        <nav
          id="admin-primary-navigation"
          class="admin-nav"
          aria-label="Навігація панелі керування"
          :data-open="adminMenuOpen"
        >
          <p>Робочий простір</p>
          <UButton
            to="/"
            color="neutral"
            variant="ghost"
            class="admin-nav__link"
          >
            <UIcon name="i-lucide-house" aria-hidden="true" />
            Огляд
          </UButton>
          <UButton
            v-if="canManageFeatures"
            to="/settings/features"
            color="neutral"
            variant="ghost"
            class="admin-nav__link"
          >
            <UIcon name="i-lucide-layout-grid" aria-hidden="true" />
            Модулі громади
          </UButton>
          <UButton
            v-if="canManageFeatures"
            to="/settings/import"
            color="neutral"
            variant="ghost"
            class="admin-nav__link"
          >
            <UIcon name="i-lucide-file-up" aria-hidden="true" />
            Імпорт даних
          </UButton>
          <UButton
            v-if="canOperatePlatform"
            to="/platform"
            color="neutral"
            variant="ghost"
            class="admin-nav__link"
          >
            <UIcon name="i-lucide-landmark" aria-hidden="true" />
            Реєстр громад
          </UButton>
          <UButton
            v-if="canManageMembers"
            to="/team"
            color="neutral"
            variant="ghost"
            class="admin-nav__link"
          >
            <UIcon name="i-lucide-users" aria-hidden="true" />
            Команда та доступ
          </UButton>
          <UButton
            v-if="canManageNotifications"
            to="/notifications"
            color="neutral"
            variant="ghost"
            class="admin-nav__link"
          >
            <UIcon name="i-lucide-mail-check" aria-hidden="true" />
            Доставка повідомлень
          </UButton>
          <UButton
            v-if="canEditStaffProfile"
            to="/staff-profile"
            color="neutral"
            variant="ghost"
            class="admin-nav__link"
          >
            <UIcon name="i-lucide-id-card" aria-hidden="true" />
            Мій профіль працівника
          </UButton>
          <UButton
            to="/support"
            color="neutral"
            variant="ghost"
            class="admin-nav__link"
          >
            <UIcon name="i-lucide-life-buoy" aria-hidden="true" />
            Підтримка
          </UButton>

          <template v-if="features.navigation.length > 0">
            <p>Увімкнені модулі</p>
            <UButton
              v-for="feature in features.navigation"
              :key="feature.key"
              :to="feature.adminPath"
              color="neutral"
              variant="ghost"
              class="admin-nav__link"
            >
              <UIcon :name="featureIcon(feature.key)" aria-hidden="true" />
              {{ feature.label }}
            </UButton>
          </template>
        </nav>

        <div class="admin-sidebar__municipality">
          <UAvatar
            :src="municipality.branding?.logoUrl ?? undefined"
            :text="municipalityMark"
            :alt="`Герб громади ${municipality.shortName}`"
            size="sm"
            class="admin-sidebar__avatar"
          />
          <div>
            <strong>{{ municipality.shortName }}</strong>
            <small>{{ municipality.regionName }}</small>
          </div>
        </div>
      </aside>

      <div class="admin-workspace">
        <header class="admin-topbar">
          <div class="admin-topbar__context">
            <UBadge color="neutral" variant="subtle">
              {{ municipality.theme }}
            </UBadge>
            <span>{{ municipality.hostname }}</span>
          </div>
          <div class="admin-topbar__right">
            <div class="admin-topbar__municipality">
              <strong>{{ municipality.name }}</strong>
              <small>{{ municipality.timezone }}</small>
            </div>
            <AdminIdentityStatus />
          </div>
        </header>

        <main id="admin-main-content" class="admin-content" tabindex="-1">
          <NuxtPage />
        </main>
      </div>
    </div>
  </UApp>
</template>
