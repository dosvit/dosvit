import { appealsFeatureDefinition } from '@dosvit/appeals/definition'
import { broadcastsFeatureDefinition } from '@dosvit/broadcasts/definition'
import { budgetSimulatorFeatureDefinition } from '@dosvit/budget-simulator/definition'
import { calendarFeatureDefinition } from '@dosvit/calendar/definition'
import { communityStructureFeatureDefinition } from '@dosvit/community-structure/definition'
import type {
  PlatformBootstrap,
  PlatformLegacyRoute,
} from '@dosvit/contracts/platform'
import { documentsFeatureDefinition } from '@dosvit/documents/definition'
import { eDataSpendingFeatureDefinition } from '@dosvit/e-data-spending/definition'
import { economicProfileFeatureDefinition } from '@dosvit/economic-profile/definition'
import { enterprisesRegistryFeatureDefinition } from '@dosvit/enterprises-registry/definition'
import { createFeatureRegistry } from '@dosvit/feature-registry'
import { genderEqualityFeatureDefinition } from '@dosvit/gender-equality/definition'
import { investmentProjectsFeatureDefinition } from '@dosvit/invest-projects/definition'
import { jobsFeatureDefinition } from '@dosvit/jobs-feature/definition'
import { landingFeatureDefinition } from '@dosvit/landing/definition'
import { linksFeatureDefinition } from '@dosvit/links/definition'
import { municipalityProfileFeatureDefinition } from '@dosvit/municipality-profile/definition'
import { newsFeatureDefinition } from '@dosvit/news/definition'
import { openBudgetFeatureDefinition } from '@dosvit/open-budget/definition'
import { participationBudgetFeatureDefinition } from '@dosvit/participation-budget/definition'
import { petitionsFeatureDefinition } from '@dosvit/petitions/definition'
import { prozorroTendersFeatureDefinition } from '@dosvit/prozorro-tenders/definition'
import { publicDiscussionsFeatureDefinition } from '@dosvit/public-discussions/definition'
import { servicesFeatureDefinition } from '@dosvit/services/definition'
import { staticPagesFeatureDefinition } from '@dosvit/static-pages/definition'
import { surveyFeatureDefinition } from '@dosvit/survey/definition'

export type PublicFeature = {
  readonly key: string
  readonly label: string
  readonly publicPath: string
  readonly description: string
}

const municipalityProfileFeature = {
  key: municipalityProfileFeatureDefinition.key,
  label: municipalityProfileFeatureDefinition.label,
  publicPath: municipalityProfileFeatureDefinition.publicPath,
  description: 'Відомості, контакти та розташування громади',
} satisfies PublicFeature

const broadcastsFeature = {
  key: broadcastsFeatureDefinition.key,
  label: broadcastsFeatureDefinition.label,
  publicPath: broadcastsFeatureDefinition.publicPath,
  description: 'Засідання ради, записи трансляцій та оглядові камери',
} satisfies PublicFeature

const budgetSimulatorFeature = {
  key: budgetSimulatorFeatureDefinition.key,
  label: budgetSimulatorFeatureDefinition.label,
  publicPath: budgetSimulatorFeatureDefinition.publicPath,
  description: 'Безпечний перехід до зовнішнього симулятора бюджету громади',
} satisfies PublicFeature

const participationBudgetFeature = {
  key: participationBudgetFeatureDefinition.key,
  label: participationBudgetFeatureDefinition.label,
  publicPath: participationBudgetFeatureDefinition.publicPath,
  description: 'Проєкти мешканців, етапи сесії та перехід до голосування',
} satisfies PublicFeature

const calendarFeature = {
  key: calendarFeatureDefinition.key,
  label: calendarFeatureDefinition.label,
  publicPath: calendarFeatureDefinition.publicPath,
  description: 'Події громади, розклад та пов’язані матеріали',
} satisfies PublicFeature

const staticPagesFeature = {
  key: staticPagesFeatureDefinition.key,
  label: staticPagesFeatureDefinition.label,
  publicPath: staticPagesFeatureDefinition.publicPath,
  description: 'Офіційні довідкові сторінки та корисні матеріали',
} satisfies PublicFeature

const communityStructureFeature = {
  key: communityStructureFeatureDefinition.key,
  label: communityStructureFeatureDefinition.label,
  publicPath: communityStructureFeatureDefinition.publicPath,
  description: 'Підрозділи, посадові особи та депутати громади',
} satisfies PublicFeature

const enterprisesRegistryFeature = {
  key: enterprisesRegistryFeatureDefinition.key,
  label: enterprisesRegistryFeatureDefinition.label,
  publicPath: enterprisesRegistryFeatureDefinition.publicPath,
  description: 'Каталог підприємств, установ, товарів і послуг',
} satisfies PublicFeature

const documentsFeature = {
  key: documentsFeatureDefinition.key,
  label: documentsFeatureDefinition.label,
  publicPath: documentsFeatureDefinition.publicPath,
  description: 'Офіційні рішення, розпорядження, додатки та архіви',
} satisfies PublicFeature

const economicProfileFeature = {
  key: economicProfileFeatureDefinition.key,
  label: economicProfileFeatureDefinition.label,
  publicPath: economicProfileFeatureDefinition.publicPath,
  description: 'Економіка, населення, інфраструктура та стратегія громади',
} satisfies PublicFeature

const linksFeature = {
  key: linksFeatureDefinition.key,
  label: linksFeatureDefinition.label,
  publicPath: linksFeatureDefinition.publicPath,
  description: 'Посилання на зовнішні сервіси та корисні ресурси',
} satisfies PublicFeature

const newsFeature = {
  key: newsFeatureDefinition.key,
  label: newsFeatureDefinition.label,
  publicPath: newsFeatureDefinition.publicPath,
  description: 'Офіційні новини, оголошення та події громади',
} satisfies PublicFeature

const landingFeature = {
  key: landingFeatureDefinition.key,
  label: landingFeatureDefinition.label,
  publicPath: landingFeatureDefinition.publicPath,
  description: 'Компонування офіційної головної сторінки громади',
} satisfies PublicFeature

const servicesFeature = {
  key: servicesFeatureDefinition.key,
  label: servicesFeatureDefinition.label,
  publicPath: servicesFeatureDefinition.publicPath,
  description: 'Каталог муніципальних послуг, інструкцій і шаблонів',
} satisfies PublicFeature

const investmentProjectsFeature = {
  key: investmentProjectsFeatureDefinition.key,
  label: investmentProjectsFeatureDefinition.label,
  publicPath: investmentProjectsFeatureDefinition.publicPath,
  description: 'Каталог інвестиційних можливостей і проєктів громади',
} satisfies PublicFeature

const publicDiscussionsFeature = {
  key: publicDiscussionsFeatureDefinition.key,
  label: publicDiscussionsFeatureDefinition.label,
  publicPath: publicDiscussionsFeatureDefinition.publicPath,
  description: 'Проєкти актів, консультації та участь мешканців',
} satisfies PublicFeature

const surveyFeature = {
  key: surveyFeatureDefinition.key,
  label: surveyFeatureDefinition.label,
  publicPath: surveyFeatureDefinition.publicPath,
  description: 'Опитування мешканців, участь і відкриті результати',
} satisfies PublicFeature

const appealsFeature = {
  key: appealsFeatureDefinition.key,
  label: appealsFeatureDefinition.label,
  publicPath: appealsFeatureDefinition.publicPath,
  description: 'Подання, відкритий журнал і розгляд звернень громадян',
} satisfies PublicFeature

const petitionsFeature = {
  key: petitionsFeatureDefinition.key,
  label: petitionsFeatureDefinition.label,
  publicPath: petitionsFeatureDefinition.publicPath,
  description: 'Ініціативи мешканців, збір підписів та офіційні відповіді',
} satisfies PublicFeature

const jobsFeature = {
  key: jobsFeatureDefinition.key,
  label: jobsFeatureDefinition.label,
  publicPath: jobsFeatureDefinition.publicPath,
  description: 'Вакансії громади, умови конкурсів та подання резюме',
} satisfies PublicFeature

const prozorroTendersFeature = {
  key: prozorroTendersFeatureDefinition.key,
  label: prozorroTendersFeatureDefinition.label,
  publicPath: prozorroTendersFeatureDefinition.publicPath,
  description: 'Відкриті закупівлі установ і підприємств громади',
} satisfies PublicFeature

const openBudgetFeature = {
  key: openBudgetFeatureDefinition.key,
  label: openBudgetFeatureDefinition.label,
  publicPath: openBudgetFeatureDefinition.publicPath,
  description: 'Планові й фактичні показники бюджету громади',
} satisfies PublicFeature

const eDataSpendingFeature = {
  key: eDataSpendingFeatureDefinition.key,
  label: eDataSpendingFeatureDefinition.label,
  publicPath: eDataSpendingFeatureDefinition.publicPath,
  description: 'Транзакції та договори установ і підприємств громади',
} satisfies PublicFeature

const genderEqualityFeature = {
  key: genderEqualityFeatureDefinition.key,
  label: genderEqualityFeatureDefinition.label,
  publicPath: genderEqualityFeatureDefinition.publicPath,
  description: 'Рівні права, можливості та гендерна політика громади',
} satisfies PublicFeature

/**
 * A feature only has routes when its Nuxt module is listed here at build time.
 * Platform bootstrap may enable a compiled feature, but cannot inject code.
 */
export const publicFeatureNuxtModules = [
  '@dosvit/broadcasts/nuxt/public',
  '@dosvit/budget-simulator/nuxt/public',
  '@dosvit/participation-budget/nuxt/public',
  '@dosvit/calendar/nuxt/public',
  '@dosvit/landing/nuxt/public',
  '@dosvit/municipality-profile/nuxt/public',
  '@dosvit/static-pages/nuxt/public',
  '@dosvit/community-structure/nuxt/public',
  '@dosvit/enterprises-registry/nuxt/public',
  '@dosvit/documents/nuxt/public',
  '@dosvit/economic-profile/nuxt/public',
  '@dosvit/links/nuxt/public',
  '@dosvit/news/nuxt/public',
  '@dosvit/services/nuxt/public',
  '@dosvit/invest-projects/nuxt/public',
  '@dosvit/public-discussions/nuxt/public',
  '@dosvit/survey/nuxt/public',
  '@dosvit/appeals/nuxt/public',
  '@dosvit/petitions/nuxt/public',
  '@dosvit/jobs-feature/nuxt/public',
  '@dosvit/prozorro-tenders/nuxt/public',
  '@dosvit/open-budget/nuxt/public',
  '@dosvit/e-data-spending/nuxt/public',
  '@dosvit/gender-equality/nuxt/public',
] as const

export const publicFeatureRegistry = createFeatureRegistry(
  [
    broadcastsFeature,
    budgetSimulatorFeature,
    participationBudgetFeature,
    calendarFeature,
    landingFeature,
    municipalityProfileFeature,
    staticPagesFeature,
    communityStructureFeature,
    enterprisesRegistryFeature,
    documentsFeature,
    economicProfileFeature,
    linksFeature,
    newsFeature,
    servicesFeature,
    investmentProjectsFeature,
    publicDiscussionsFeature,
    surveyFeature,
    appealsFeature,
    petitionsFeature,
    jobsFeature,
    prozorroTendersFeature,
    openBudgetFeature,
    eDataSpendingFeature,
    genderEqualityFeature,
  ],
  {
    pathFor: (feature) => feature.publicPath,
    reservedPaths: ['/', '/search'],
    surface: 'public host',
  },
)

export type ResolvedPublicFeatures = {
  readonly enabled: readonly PublicFeature[]
  readonly navigation: readonly PublicFeature[]
  readonly extendedNavigation: readonly PublicFeature[]
  readonly unknownKeys: readonly string[]
  readonly defaultPath: string
}

export function resolvePublicFeatures(
  navigation: PlatformBootstrap['navigation'],
): ResolvedPublicFeatures {
  const enabled: PublicFeature[] = []
  const visibleNavigation: PublicFeature[] = []
  const extendedNavigation: {
    readonly feature: PublicFeature
    readonly order: number
    readonly generalOrder: number
  }[] = []
  const unknownKeys: string[] = []
  const orderedFeatures = [...navigation.enabledFeatures].sort(
    (left, right) => left.navigationOrder - right.navigationOrder,
  )

  for (const enabledFeature of orderedFeatures) {
    const compiledFeature = publicFeatureRegistry.get(enabledFeature.key)

    if (!compiledFeature) {
      unknownKeys.push(enabledFeature.key)
      continue
    }

    enabled.push(compiledFeature)

    if (navigation.menuEnabled && enabledFeature.navigationEnabled) {
      visibleNavigation.push(compiledFeature)
    }

    if (enabledFeature.extendedNavigationEnabled) {
      extendedNavigation.push({
        feature: compiledFeature,
        order:
          enabledFeature.extendedNavigationOrder ??
          enabledFeature.navigationOrder,
        generalOrder: enabledFeature.navigationOrder,
      })
    }
  }

  const defaultFeature = enabled.find(
    (feature) => feature.key === navigation.defaultFeatureKey,
  )

  return {
    enabled,
    navigation: visibleNavigation,
    extendedNavigation: extendedNavigation
      .sort(
        (left, right) =>
          left.order - right.order ||
          left.generalOrder - right.generalOrder ||
          left.feature.key.localeCompare(right.feature.key),
      )
      .map(({ feature }) => feature),
    unknownKeys,
    defaultPath: defaultFeature?.publicPath ?? enabled[0]?.publicPath ?? '/',
  }
}

export function findPublicFeatureByPath(
  path: string,
): PublicFeature | undefined {
  for (const feature of publicFeatureRegistry.values()) {
    if (
      path === feature.publicPath ||
      path.startsWith(`${feature.publicPath}/`)
    ) {
      return feature
    }
  }

  return undefined
}

const publicHostOwnedPaths = new Set(['/', '/profile', '/search'])

export function isPublicHostOwnedPath(path: string): boolean {
  return publicHostOwnedPaths.has(path)
}

export function resolvePublicLegacyRedirect(
  path: string,
  route: PlatformLegacyRoute | null,
  navigation: PlatformBootstrap['navigation'],
): string | null {
  if (!route || route.fromPath !== path) {
    return null
  }

  const featureEnabled = navigation.enabledFeatures.some(
    (feature) => feature.key === route.featureKey,
  )
  if (!featureEnabled) {
    return null
  }

  const feature = publicFeatureRegistry.get(route.featureKey)
  if (
    !feature ||
    feature.publicPath === path ||
    route.toPath === path ||
    findPublicFeatureByPath(route.toPath)?.key !== route.featureKey
  ) {
    return null
  }

  return route.toPath
}
