import { appealsFeatureDefinition } from '@dosvit/appeals/definition'
import { broadcastsFeatureDefinition } from '@dosvit/broadcasts/definition'
import { budgetSimulatorFeatureDefinition } from '@dosvit/budget-simulator/definition'
import { calendarFeatureDefinition } from '@dosvit/calendar/definition'
import { communityStructureFeatureDefinition } from '@dosvit/community-structure/definition'
import type { PlatformBootstrap } from '@dosvit/contracts/platform'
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

export type AdminFeature = {
  readonly key: string
  readonly label: string
  readonly adminPath: string
  readonly publicPath: string
  readonly description: string
}

const municipalityProfileFeature = {
  key: municipalityProfileFeatureDefinition.key,
  label: municipalityProfileFeatureDefinition.label,
  adminPath: municipalityProfileFeatureDefinition.adminPath,
  publicPath: municipalityProfileFeatureDefinition.publicPath,
  description: 'Основні відомості, контакти та розташування',
} satisfies AdminFeature

const broadcastsFeature = {
  key: broadcastsFeatureDefinition.key,
  label: broadcastsFeatureDefinition.label,
  adminPath: broadcastsFeatureDefinition.adminPath,
  publicPath: broadcastsFeatureDefinition.publicPath,
  description: 'Трансляції, записи, публікація та довідкові тексти',
} satisfies AdminFeature

const budgetSimulatorFeature = {
  key: budgetSimulatorFeatureDefinition.key,
  label: budgetSimulatorFeatureDefinition.label,
  adminPath: budgetSimulatorFeatureDefinition.adminPath,
  publicPath: budgetSimulatorFeatureDefinition.publicPath,
  description: 'Шлях громади у зовнішньому симуляторі бюджету',
} satisfies AdminFeature

const participationBudgetFeature = {
  key: participationBudgetFeatureDefinition.key,
  label: participationBudgetFeatureDefinition.label,
  adminPath: participationBudgetFeatureDefinition.adminPath,
  publicPath: participationBudgetFeatureDefinition.publicPath,
  description: 'Адреса зовнішньої платформи та стан збереженого огляду',
} satisfies AdminFeature

const calendarFeature = {
  key: calendarFeatureDefinition.key,
  label: calendarFeatureDefinition.label,
  adminPath: calendarFeatureDefinition.adminPath,
  publicPath: calendarFeatureDefinition.publicPath,
  description: 'Події, типи, позначки та публікація',
} satisfies AdminFeature

const staticPagesFeature = {
  key: staticPagesFeatureDefinition.key,
  label: staticPagesFeatureDefinition.label,
  adminPath: staticPagesFeatureDefinition.adminPath,
  publicPath: staticPagesFeatureDefinition.publicPath,
  description: 'Довідкові сторінки, групи та публікація',
} satisfies AdminFeature

const communityStructureFeature = {
  key: communityStructureFeatureDefinition.key,
  label: communityStructureFeatureDefinition.label,
  adminPath: communityStructureFeatureDefinition.adminPath,
  publicPath: communityStructureFeatureDefinition.publicPath,
  description: 'Підрозділи, посадові особи та депутати',
} satisfies AdminFeature

const enterprisesRegistryFeature = {
  key: enterprisesRegistryFeatureDefinition.key,
  label: enterprisesRegistryFeatureDefinition.label,
  adminPath: enterprisesRegistryFeatureDefinition.adminPath,
  publicPath: enterprisesRegistryFeatureDefinition.publicPath,
  description: 'Каталог підприємств, довідники та пропозиції',
} satisfies AdminFeature

const documentsFeature = {
  key: documentsFeatureDefinition.key,
  label: documentsFeatureDefinition.label,
  adminPath: documentsFeatureDefinition.adminPath,
  publicPath: documentsFeatureDefinition.publicPath,
  description: 'Документи, класифікатори, зв’язки та архіви',
} satisfies AdminFeature

const economicProfileFeature = {
  key: economicProfileFeatureDefinition.key,
  label: economicProfileFeatureDefinition.label,
  adminPath: economicProfileFeatureDefinition.adminPath,
  publicPath: economicProfileFeatureDefinition.publicPath,
  description: 'Розділи економічного профілю, матеріали та видимість',
} satisfies AdminFeature

const linksFeature = {
  key: linksFeatureDefinition.key,
  label: linksFeatureDefinition.label,
  adminPath: linksFeatureDefinition.adminPath,
  publicPath: linksFeatureDefinition.publicPath,
  description: 'Зовнішні посилання, кольори та видимість',
} satisfies AdminFeature

const newsFeature = {
  key: newsFeatureDefinition.key,
  label: newsFeatureDefinition.label,
  adminPath: newsFeatureDefinition.adminPath,
  publicPath: newsFeatureDefinition.publicPath,
  description: 'Новини, редакційні позначки та публікація',
} satisfies AdminFeature

const landingFeature = {
  key: landingFeatureDefinition.key,
  label: landingFeatureDefinition.label,
  adminPath: landingFeatureDefinition.adminPath,
  publicPath: landingFeatureDefinition.publicPath,
  description: 'Обкладинка, блоки, партнери й корисні посилання',
} satisfies AdminFeature

const servicesFeature = {
  key: servicesFeatureDefinition.key,
  label: servicesFeatureDefinition.label,
  adminPath: servicesFeatureDefinition.adminPath,
  publicPath: servicesFeatureDefinition.publicPath,
  description: 'Розділи послуг, інструкції, тарифи та шаблони',
} satisfies AdminFeature

const investmentProjectsFeature = {
  key: investmentProjectsFeatureDefinition.key,
  label: investmentProjectsFeatureDefinition.label,
  adminPath: investmentProjectsFeatureDefinition.adminPath,
  publicPath: investmentProjectsFeatureDefinition.publicPath,
  description: 'Інвестиційні проєкти, публікація, матеріали та довідники',
} satisfies AdminFeature

const publicDiscussionsFeature = {
  key: publicDiscussionsFeatureDefinition.key,
  label: publicDiscussionsFeatureDefinition.label,
  adminPath: publicDiscussionsFeatureDefinition.adminPath,
  publicPath: publicDiscussionsFeatureDefinition.publicPath,
  description: 'Проєкти актів, консультації, модерація та довідники',
} satisfies AdminFeature

const surveyFeature = {
  key: surveyFeatureDefinition.key,
  label: surveyFeatureDefinition.label,
  adminPath: surveyFeatureDefinition.adminPath,
  publicPath: surveyFeatureDefinition.publicPath,
  description: 'Анкети, публікація, результати та модерація відповідей',
} satisfies AdminFeature

const appealsFeature = {
  key: appealsFeatureDefinition.key,
  label: appealsFeatureDefinition.label,
  adminPath: appealsFeatureDefinition.adminPath,
  publicPath: appealsFeatureDefinition.publicPath,
  description: 'Журнал, маршрути, відповіді та довідники звернень',
} satisfies AdminFeature

const petitionsFeature = {
  key: petitionsFeatureDefinition.key,
  label: petitionsFeatureDefinition.label,
  adminPath: petitionsFeatureDefinition.adminPath,
  publicPath: petitionsFeatureDefinition.publicPath,
  description: 'Модерація, підписи, відповіді та політика електронних петицій',
} satisfies AdminFeature

const jobsFeature = {
  key: jobsFeatureDefinition.key,
  label: jobsFeatureDefinition.label,
  adminPath: jobsFeatureDefinition.adminPath,
  publicPath: jobsFeatureDefinition.publicPath,
  description: 'Вакансії, відгуки кандидатів, довідники та налаштування',
} satisfies AdminFeature

const prozorroTendersFeature = {
  key: prozorroTendersFeatureDefinition.key,
  label: prozorroTendersFeatureDefinition.label,
  adminPath: prozorroTendersFeatureDefinition.adminPath,
  publicPath: prozorroTendersFeatureDefinition.publicPath,
  description: 'Синхронізація закупівель, замовники та стан імпорту',
} satisfies AdminFeature

const openBudgetFeature = {
  key: openBudgetFeatureDefinition.key,
  label: openBudgetFeatureDefinition.label,
  adminPath: openBudgetFeatureDefinition.adminPath,
  publicPath: openBudgetFeatureDefinition.publicPath,
  description: 'Режим бюджету, локальні періоди та офіційна проєкція',
} satisfies AdminFeature

const eDataSpendingFeature = {
  key: eDataSpendingFeatureDefinition.key,
  label: eDataSpendingFeatureDefinition.label,
  adminPath: eDataSpendingFeatureDefinition.adminPath,
  publicPath: eDataSpendingFeatureDefinition.publicPath,
  description: 'Стан імпорту, агрегати та довідковий текст',
} satisfies AdminFeature

const genderEqualityFeature = {
  key: genderEqualityFeatureDefinition.key,
  label: genderEqualityFeatureDefinition.label,
  adminPath: genderEqualityFeatureDefinition.adminPath,
  publicPath: genderEqualityFeatureDefinition.publicPath,
  description: 'Десять матеріалів та пов’язані новини й документи',
} satisfies AdminFeature

/**
 * This list is the route/code boundary. Database enablement never imports a
 * feature that was absent when the admin host was built.
 */
export const adminFeatureNuxtModules = [
  '@dosvit/broadcasts/nuxt/admin',
  '@dosvit/budget-simulator/nuxt/admin',
  '@dosvit/participation-budget/nuxt/admin',
  '@dosvit/calendar/nuxt/admin',
  '@dosvit/landing/nuxt/admin',
  '@dosvit/municipality-profile/nuxt/admin',
  '@dosvit/static-pages/nuxt/admin',
  '@dosvit/community-structure/nuxt/admin',
  '@dosvit/enterprises-registry/nuxt/admin',
  '@dosvit/documents/nuxt/admin',
  '@dosvit/economic-profile/nuxt/admin',
  '@dosvit/links/nuxt/admin',
  '@dosvit/news/nuxt/admin',
  '@dosvit/services/nuxt/admin',
  '@dosvit/invest-projects/nuxt/admin',
  '@dosvit/public-discussions/nuxt/admin',
  '@dosvit/survey/nuxt/admin',
  '@dosvit/appeals/nuxt/admin',
  '@dosvit/petitions/nuxt/admin',
  '@dosvit/jobs-feature/nuxt/admin',
  '@dosvit/prozorro-tenders/nuxt/admin',
  '@dosvit/open-budget/nuxt/admin',
  '@dosvit/e-data-spending/nuxt/admin',
  '@dosvit/gender-equality/nuxt/admin',
] as const

export const adminFeatureRegistry = createFeatureRegistry(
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
    pathFor: (feature) => feature.adminPath,
    reservedPaths: [
      '/',
      '/auth',
      '/platform',
      '/settings',
      '/staff-profile',
      '/support',
      '/team',
    ],
    surface: 'admin host',
  },
)

const adminEntryScopes = new Map<string, readonly string[]>([
  [
    broadcastsFeatureDefinition.key,
    [broadcastsFeatureDefinition.permissions.read],
  ],
  [
    budgetSimulatorFeatureDefinition.key,
    [budgetSimulatorFeatureDefinition.permissions.read],
  ],
  [
    participationBudgetFeatureDefinition.key,
    [participationBudgetFeatureDefinition.permissions.read],
  ],
  [calendarFeatureDefinition.key, [calendarFeatureDefinition.permissions.read]],
  [landingFeatureDefinition.key, [landingFeatureDefinition.permissions.read]],
  [
    municipalityProfileFeatureDefinition.key,
    [
      municipalityProfileFeatureDefinition.permissions.profileWrite,
      municipalityProfileFeatureDefinition.permissions.feedbackRead,
      municipalityProfileFeatureDefinition.permissions.feedbackManage,
    ],
  ],
  [
    staticPagesFeatureDefinition.key,
    [staticPagesFeatureDefinition.permissions.read],
  ],
  [
    communityStructureFeatureDefinition.key,
    [communityStructureFeatureDefinition.permissions.read],
  ],
  [
    enterprisesRegistryFeatureDefinition.key,
    [enterprisesRegistryFeatureDefinition.permissions.read],
  ],
  [
    documentsFeatureDefinition.key,
    [documentsFeatureDefinition.permissions.read],
  ],
  [
    economicProfileFeatureDefinition.key,
    [economicProfileFeatureDefinition.permissions.read],
  ],
  [linksFeatureDefinition.key, [linksFeatureDefinition.permissions.read]],
  [newsFeatureDefinition.key, [newsFeatureDefinition.permissions.read]],
  [servicesFeatureDefinition.key, [servicesFeatureDefinition.permissions.read]],
  [
    investmentProjectsFeatureDefinition.key,
    [investmentProjectsFeatureDefinition.permissions.read],
  ],
  [
    publicDiscussionsFeatureDefinition.key,
    [publicDiscussionsFeatureDefinition.permissions.read],
  ],
  [surveyFeatureDefinition.key, [surveyFeatureDefinition.permissions.read]],
  [
    appealsFeatureDefinition.key,
    [appealsFeatureDefinition.permissions.readAdmin],
  ],
  [
    petitionsFeatureDefinition.key,
    [petitionsFeatureDefinition.permissions.readAdmin],
  ],
  [jobsFeatureDefinition.key, [jobsFeatureDefinition.permissions.read]],
  [
    prozorroTendersFeatureDefinition.key,
    [prozorroTendersFeatureDefinition.permissions.readAdmin],
  ],
  [
    openBudgetFeatureDefinition.key,
    [openBudgetFeatureDefinition.permissions.readAdmin],
  ],
  [
    eDataSpendingFeatureDefinition.key,
    [eDataSpendingFeatureDefinition.permissions.readAdmin],
  ],
  [
    genderEqualityFeatureDefinition.key,
    [genderEqualityFeatureDefinition.permissions.read],
  ],
])

for (const key of adminFeatureRegistry.keys()) {
  if (!adminEntryScopes.has(key)) {
    throw new Error(`Admin feature ${key} has no navigation permission policy.`)
  }
}

export type ResolvedAdminFeatures = {
  readonly enabled: readonly AdminFeature[]
  readonly navigation: readonly AdminFeature[]
  readonly unknownKeys: readonly string[]
  readonly defaultPath: string
}

export function resolveAdminFeatures(
  navigation: PlatformBootstrap['navigation'],
  grantedScopes?: readonly string[],
): ResolvedAdminFeatures {
  const enabled: AdminFeature[] = []
  const visibleNavigation: AdminFeature[] = []
  const unknownKeys: string[] = []
  const grantedScopeSet = grantedScopes ? new Set(grantedScopes) : undefined
  const orderedFeatures = [...navigation.enabledFeatures].sort(
    (left, right) => left.navigationOrder - right.navigationOrder,
  )

  for (const enabledFeature of orderedFeatures) {
    const compiledFeature = adminFeatureRegistry.get(enabledFeature.key)

    if (!compiledFeature) {
      unknownKeys.push(enabledFeature.key)
      continue
    }

    const entryScopes = adminEntryScopes.get(compiledFeature.key) ?? []
    if (
      grantedScopeSet &&
      !entryScopes.some((scope) => grantedScopeSet.has(scope))
    ) {
      continue
    }

    enabled.push(compiledFeature)

    if (enabledFeature.adminNavigationEnabled) {
      visibleNavigation.push(compiledFeature)
    }
  }

  const defaultFeature = enabled.find(
    (feature) => feature.key === navigation.defaultFeatureKey,
  )

  return {
    enabled,
    navigation: visibleNavigation,
    unknownKeys,
    defaultPath: defaultFeature?.adminPath ?? enabled[0]?.adminPath ?? '/',
  }
}

export function findAdminFeatureByPath(path: string): AdminFeature | undefined {
  for (const feature of adminFeatureRegistry.values()) {
    if (
      path === feature.adminPath ||
      path.startsWith(`${feature.adminPath}/`)
    ) {
      return feature
    }
  }

  return undefined
}
