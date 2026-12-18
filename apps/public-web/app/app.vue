<script setup lang="ts">
import dosvitLogoUrl from '@dosvit/design-assets/logo.svg?url'
import { featureIconName } from '@dosvit/feature-registry/feature-icons'
import type { LandingSurfaceBindings } from '@dosvit/landing/runtime/surface'
import { landingSurfaceBindingsKey } from '@dosvit/landing/runtime/surface'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@dosvit/ui/components/alert'
import { Button } from '@dosvit/ui/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@dosvit/ui/components/card'
import { Skeleton } from '@dosvit/ui/components/skeleton'
import { computed, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { usePublicAccessibility } from '@/accessibility/use-public-accessibility'
import { resolvePublicFeatures } from '@/platform/features'
import { publicLandingContributionComponents } from '@/platform/landing-contributions'
import { usePlatformBootstrap } from '@/platform/use-platform-bootstrap'

const route = useRoute()
const siteMenuOpen = ref(false)
const siteMenuButton = ref<HTMLButtonElement | null>(null)
const {
  canDecreaseFontScale,
  canIncreaseFontScale,
  colorScheme,
  cycleColorScheme,
  decreaseFontScale,
  fontScale,
  increaseFontScale,
  isHighContrast,
  mode: accessibilityMode,
  toggle: toggleAccessibility,
} = usePublicAccessibility()
const { data: platformState, pending, refresh } = await usePlatformBootstrap()

const bootstrap = computed(() =>
  platformState.value?.status === 'ready'
    ? platformState.value.bootstrap
    : undefined,
)
const municipality = computed(() => bootstrap.value?.municipality)
const features = computed(() =>
  bootstrap.value
    ? resolvePublicFeatures(bootstrap.value.navigation)
    : undefined,
)
/* Three states rather than a switch: most people never touch this and want
   the operating-system preference, which is what `auto` leaves in place. */
const colorSchemeText = computed(() =>
  colorScheme.value === 'dark'
    ? 'Темна тема'
    : colorScheme.value === 'light'
      ? 'Світла тема'
      : 'Тема системи',
)
const colorSchemeIcon = computed(() =>
  colorScheme.value === 'dark'
    ? 'lucide:moon'
    : colorScheme.value === 'light'
      ? 'lucide:sun'
      : 'lucide:monitor',
)
const colorSchemeLabel = computed(
  () => `${colorSchemeText.value}. Натисніть, щоб змінити оформлення.`,
)

const registryMismatch = computed(() =>
  import.meta.dev ? (features.value?.unknownKeys ?? []) : [],
)
const municipalityMark = computed(() =>
  createMunicipalityMark(
    municipality.value?.shortName ?? municipality.value?.name ?? '',
  ),
)
const currentYear = new Date().getUTCFullYear()
const landingBindings: LandingSurfaceBindings = {
  get municipality() {
    return {
      name: municipality.value?.name ?? 'Громада',
      region: municipality.value?.regionName ?? null,
      logoUrl: municipality.value?.branding?.logoUrl ?? null,
    }
  },
  get shortcuts() {
    return Object.fromEntries(
      (features.value?.enabled ?? []).map((feature) => [
        feature.key,
        {
          featureKey: feature.key,
          label: feature.label,
          path: feature.publicPath,
          icon: featureIconName(feature.key),
          isEnabled: true,
        },
      ]),
    )
  },
  contributions: publicLandingContributionComponents,
}

provide(landingSurfaceBindingsKey, landingBindings)

watch(
  () => route.fullPath,
  () => {
    siteMenuOpen.value = false
  },
)

useHead(() => {
  const title = municipality.value
    ? (municipality.value.branding?.metaTitle ??
      `${municipality.value.shortName} · DOSVIT`)
    : 'DOSVIT'
  const description = municipality.value
    ? (municipality.value.branding?.metaDescription ??
      `Цифровий простір громади ${municipality.value.name}.`)
    : 'Цифровий простір громади на платформі DOSVIT.'
  const shareImageUrl = municipality.value?.branding?.shareImageUrl

  return {
    htmlAttrs: {
      lang: municipality.value?.locale ?? 'uk-UA',
      'data-dosvit-accessibility': accessibilityMode.value,
      'data-dosvit-color-scheme': colorScheme.value,
      'data-dosvit-font-scale': String(fontScale.value),
      'data-dosvit-theme': municipality.value?.theme ?? 'default',
    },
    title,
    meta: [
      { name: 'description', content: description },
      { property: 'og:type', content: 'website' },
      { property: 'og:locale', content: 'uk_UA' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      ...(shareImageUrl
        ? [
            { property: 'og:image', content: shareImageUrl },
            {
              property: 'og:image:alt',
              content: municipality.value?.name ?? 'Громада',
            },
          ]
        : []),
    ],
  }
})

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
  void refresh()
}

function toggleSiteMenu(): void {
  siteMenuOpen.value = !siteMenuOpen.value
}

function closeSiteMenuAndRestoreFocus(): void {
  if (!siteMenuOpen.value) {
    return
  }

  siteMenuOpen.value = false
  siteMenuButton.value?.focus()
}
</script>

<template>
  <div
    v-if="pending || !platformState"
    class="bootstrap-screen"
    aria-busy="true"
    aria-live="polite"
  >
    <Card class="bootstrap-card">
      <CardHeader>
        <Skeleton class="bootstrap-card__mark" />
        <CardTitle>Завантажуємо простір громади</CardTitle>
        <CardDescription>
          Перевіряємо адресу та доступні можливості.
        </CardDescription>
      </CardHeader>
      <CardContent class="bootstrap-card__skeletons">
        <Skeleton />
        <Skeleton />
        <Skeleton />
      </CardContent>
    </Card>
  </div>

  <div
    v-else-if="platformState.status === 'unknown-municipality'"
    class="bootstrap-screen"
  >
    <Card class="bootstrap-card">
      <CardHeader>
        <CardTitle>Громаду не знайдено</CardTitle>
        <CardDescription>
          Ця адреса ще не прив’язана до простору DOSVIT.
        </CardDescription>
      </CardHeader>
      <CardContent class="bootstrap-card__content">
        <Alert variant="destructive">
          <AlertTitle>Невідома адреса</AlertTitle>
          <AlertDescription>
            {{ platformState.hostname }}
          </AlertDescription>
        </Alert>
        <Button type="button" @click="retryBootstrap">
          Спробувати ще раз
        </Button>
      </CardContent>
    </Card>
  </div>

  <div
    v-else-if="platformState.status === 'unavailable'"
    class="bootstrap-screen"
  >
    <Card class="bootstrap-card">
      <CardHeader>
        <CardTitle>Простір тимчасово недоступний</CardTitle>
        <CardDescription>
          Не вдалося завантажити налаштування громади.
        </CardDescription>
      </CardHeader>
      <CardContent class="bootstrap-card__content">
        <Alert>
          <AlertTitle>Адреса запиту</AlertTitle>
          <AlertDescription>
            {{ platformState.hostname }}
          </AlertDescription>
        </Alert>
        <Button type="button" @click="retryBootstrap">
          Повторити
        </Button>
      </CardContent>
    </Card>
  </div>

  <div
    v-else-if="registryMismatch.length > 0"
    class="bootstrap-screen"
  >
    <Card class="bootstrap-card">
      <CardHeader>
        <CardTitle>Збірка не містить увімкнені модулі</CardTitle>
        <CardDescription>
          Оновіть реєстр модулів публічного застосунку.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Alert variant="destructive">
          <AlertTitle>Невідомі ключі модулів</AlertTitle>
          <AlertDescription>
            {{ registryMismatch.join(', ') }}
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  </div>

  <div
    v-else-if="municipality && features"
    class="site-shell"
    :data-dosvit-accessibility="accessibilityMode"
    :data-dosvit-color-scheme="colorScheme"
    :data-dosvit-font-scale="fontScale"
    :data-dosvit-theme="municipality.theme"
  >
    <a class="skip-link" href="#main-content">
      Перейти до основного вмісту
    </a>

    <header class="site-header" @keydown.esc="closeSiteMenuAndRestoreFocus">
      <div class="site-utility">
        <div class="site-utility__inner">
          <p class="site-utility__context">
            {{ municipality.regionName }}
          </p>

          <div class="site-tools">
            <button
              class="site-accessibility-toggle"
              type="button"
              :aria-label="colorSchemeLabel"
              @click="cycleColorScheme"
            >
              <Icon :name="colorSchemeIcon" aria-hidden="true" />
              <span>{{ colorSchemeText }}</span>
            </button>

            <button
              class="site-accessibility-toggle"
              type="button"
              :aria-label="
                isHighContrast
                  ? 'Вимкнути версію для людей із порушенням зору'
                  : 'Увімкнути версію для людей із порушенням зору'
              "
              :aria-pressed="isHighContrast"
              @click="toggleAccessibility"
            >
              <Icon name="lucide:contrast" aria-hidden="true" />
              <span>{{ isHighContrast ? 'Звичайний вигляд' : 'Контраст' }}</span>
            </button>
            <div
              v-if="isHighContrast"
              class="site-font-scale-controls"
              role="group"
              aria-label="Розмір тексту"
            >
              <button
                type="button"
                aria-label="Зменшити розмір тексту"
                :disabled="!canDecreaseFontScale"
                @click="decreaseFontScale"
              >
                <Icon name="lucide:a-arrow-down" aria-hidden="true" />
              </button>
              <output aria-live="polite" :aria-label="`Розмір тексту ${fontScale + 1} із 5`">
                {{ fontScale + 1 }}/5
              </output>
              <button
                type="button"
                aria-label="Збільшити розмір тексту"
                :disabled="!canIncreaseFontScale"
                @click="increaseFontScale"
              >
                <Icon name="lucide:a-arrow-up" aria-hidden="true" />
              </button>
            </div>
            <div class="site-platform">
              <img class="site-platform__logo" :src="dosvitLogoUrl" alt="DOSVIT" />
            </div>
          </div>
        </div>
      </div>

      <div class="site-header__inner">
        <NuxtLink
          class="site-menu-mark"
          to="/"
          :aria-label="`На головну сторінку ${municipality.shortName}`"
        >
          <img
            v-if="municipality.branding?.logoUrl"
            :src="municipality.branding.logoUrl"
            alt=""
            aria-hidden="true"
          />
          <span v-else data-mark aria-hidden="true">{{ municipalityMark }}</span>
          <span class="site-menu-mark__name">{{ municipality.shortName }}</span>
        </NuxtLink>

        <div class="site-header__actions">
          <NuxtLink class="site-search-link" to="/search">
            <Icon name="lucide:search" aria-hidden="true" />
            <span>Пошук</span>
          </NuxtLink>
          <NuxtLink class="site-profile-link" to="/profile">
            Мій профіль
          </NuxtLink>
          <button
            ref="siteMenuButton"
            class="site-menu-toggle"
            type="button"
            aria-controls="site-primary-navigation"
            :aria-expanded="siteMenuOpen"
            @click="toggleSiteMenu"
          >
            <span>Розділи</span>
            <span aria-hidden="true">
              <Icon :name="siteMenuOpen ? 'lucide:x' : 'lucide:menu'" />
            </span>
          </button>
        </div>

        <div
          id="site-primary-navigation"
          class="site-navigation-panel"
          :data-open="siteMenuOpen"
        >
          <nav class="site-nav" aria-label="Головна навігація">
            <NuxtLink to="/">Головна</NuxtLink>
            <NuxtLink
              v-for="feature in features.navigation"
              :key="feature.key"
              :to="feature.publicPath"
            >
              {{ feature.label }}
            </NuxtLink>
          </nav>
        </div>
      </div>
    </header>

    <main id="main-content" class="site-content" tabindex="-1">
      <NuxtPage />
    </main>

    <footer class="site-footer">
      <div class="site-footer__inner">
        <div class="site-footer__identity">
          <span>{{ municipality.name }}</span>
          <span>{{ municipality.regionName }}</span>
          <span>{{ currentYear }} © Усі права захищено</span>
        </div>
        <nav
          v-if="features.extendedNavigation.length > 0"
          class="site-footer__navigation"
          aria-label="Додаткова навігація"
        >
          <NuxtLink
            v-for="feature in features.extendedNavigation"
            :key="feature.key"
            :to="feature.publicPath"
          >
            {{ feature.label }}
          </NuxtLink>
        </nav>
        <img class="site-footer__logo" :src="dosvitLogoUrl" alt="DOSVIT" />
      </div>
    </footer>
  </div>
</template>
