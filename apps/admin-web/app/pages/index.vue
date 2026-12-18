<script setup lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports lint/correctness/noUnusedVariables: Vue script-setup bindings are consumed by the template.
import { ukrainianPlural } from '@dosvit/localization'
import { computed } from 'vue'

import { useAdminAuthorization } from '@/auth/authorization-client'
import { featureIcon } from '@/platform/feature-icons'
import { resolveAdminFeatures } from '@/platform/features'
import { usePlatformBootstrap } from '@/platform/use-platform-bootstrap'

const { data: platformState } = await usePlatformBootstrap()
const { data: authorizationState } = await useAdminAuthorization()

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
  bootstrap.value
    ? resolveAdminFeatures(bootstrap.value.navigation, grantedScopes.value)
    : undefined,
)
const currentYear = new Date().getUTCFullYear()
const moduleForms = {
  one: 'модуль',
  few: 'модулі',
  many: 'модулів',
} as const

function formatModuleCount(count: number): string {
  return `${count} ${ukrainianPlural(count, moduleForms)}`
}
</script>

<template>
  <main v-if="municipality && features" class="dashboard">
    <header class="dv-page-header">
      <div class="dv-page-header__text">
        <p class="dv-page-header__eyebrow">Огляд</p>
        <h1 class="dv-page-header__title">{{ municipality.shortName }}</h1>
        <span class="dv-page-header__lead">
          Керуйте цифровим простором {{ municipality.name }}.
        </span>
      </div>
      <span class="dashboard__date">
        {{ municipality.timezone }} · {{ currentYear }}
      </span>
    </header>

    <section class="dashboard__summary" aria-label="Стан громади">
      <UCard class="dashboard-summary-card">
        <span>Громада</span>
        <strong>{{ municipality.shortName }}</strong>
        <small>{{ municipality.regionName }}</small>
      </UCard>
      <UCard class="dashboard-summary-card">
        <span>Увімкнено модулів</span>
        <strong>{{ features.enabled.length }}</strong>
        <small>
          У навігації: {{ features.navigation.length }}
        </small>
      </UCard>
      <UCard class="dashboard-summary-card">
        <span>Публічний сайт</span>
        <UBadge color="success" variant="subtle" class="dashboard__active">
          Активний
        </UBadge>
        <small>{{ municipality.hostname }}</small>
      </UCard>
    </section>

    <UCard class="dashboard__modules">
      <template #header>
        <div class="dashboard-modules__header">
          <div>
            <p>Модулі громади</p>
            <h2>Увімкнені можливості</h2>
          </div>
          <UBadge color="neutral" variant="subtle">
            {{ formatModuleCount(features.enabled.length) }}
          </UBadge>
        </div>
      </template>

      <div v-if="features.enabled.length > 0" class="dashboard-module-list">
        <UCard
          v-for="feature in features.enabled"
          :key="feature.key"
          class="dashboard-module"
        >
          <div class="dashboard-module__body">
            <span class="dashboard-module__icon" aria-hidden="true">
              <UIcon :name="featureIcon(feature.key)" />
            </span>
            <span>
              <strong>{{ feature.label }}</strong>
              <small>{{ feature.description }}</small>
            </span>
            <UBadge color="neutral" variant="subtle">
              {{ feature.publicPath }}
            </UBadge>
            <UButton
              :to="feature.adminPath"
              color="neutral"
              variant="ghost"
              size="sm"
              trailing-icon="i-lucide-arrow-right"
            >
              Керувати
            </UButton>
          </div>
        </UCard>
      </div>

      <UAlert
        v-else
        color="neutral"
        variant="subtle"
        title="Модулі ще не увімкнені"
        description="Після увімкнення можливості вона з’явиться в цьому списку."
      />
    </UCard>
  </main>
</template>
