import type { BrowserAccess } from './browser-contract'
import type { BrowserSurface } from './environment'

export type FeatureRootPresentation = 'native' | 'externalized-wrapper'
export type FeatureRootSnapshotSuite = 'feature-roots' | 'route-manifest'

type FeatureRootBaseline = {
  readonly access: BrowserAccess
  readonly kind: 'baseline'
  readonly path: string
  readonly presentation: FeatureRootPresentation
  readonly snapshotSuite: FeatureRootSnapshotSuite
  readonly successExpectation?: {
    readonly heading: string
    readonly selector: string
  }
}

type FeatureRootAbsence = {
  readonly kind: 'no-root'
  readonly reason: string
}

type FeatureRootSurfaceDisposition = FeatureRootBaseline | FeatureRootAbsence

export type RetainedFeatureRootDefinition = {
  readonly admin: FeatureRootSurfaceDisposition
  readonly key: string
  readonly public: FeatureRootSurfaceDisposition
}

export type RetainedFeatureRootBaselineCase = FeatureRootBaseline & {
  readonly featureKey: string
  readonly surface: BrowserSurface
}

export type RetainedFeatureRootAbsence = FeatureRootAbsence & {
  readonly featureKey: string
  readonly surface: BrowserSurface
}

const baseline = (
  path: string,
  options: {
    readonly access?: FeatureRootBaseline['access']
    readonly presentation?: FeatureRootPresentation
    readonly snapshotSuite?: FeatureRootSnapshotSuite
    readonly successExpectation?: FeatureRootBaseline['successExpectation']
  } = {},
): FeatureRootBaseline => ({
  access: options.access ?? 'anonymous',
  kind: 'baseline',
  path,
  presentation: options.presentation ?? 'native',
  snapshotSuite: options.snapshotSuite ?? 'feature-roots',
  ...(options.successExpectation
    ? { successExpectation: options.successExpectation }
    : {}),
})

const adminBaseline = (
  path: string,
  heading: string,
  selector: string,
  options: {
    readonly snapshotSuite?: FeatureRootSnapshotSuite
  } = {},
): FeatureRootBaseline =>
  baseline(path, {
    access: 'manager',
    ...(options.snapshotSuite ? { snapshotSuite: options.snapshotSuite } : {}),
    successExpectation: { heading, selector },
  })

const noRoot = (reason: string): FeatureRootAbsence => ({
  kind: 'no-root',
  reason,
})

/**
 * Reviewed retained-product surface matrix. A missing public/admin root is an
 * explicit product disposition, never an omission inferred from a registry.
 * External providers still retain a DOSVIT-owned wrapper baseline.
 */
export const retainedFeatureRootDefinitions = [
  {
    key: 'appeals',
    public: baseline('/appeals'),
    admin: adminBaseline(
      '/appeals',
      'Звернення громадян',
      '.appeals-dashboard__metrics',
    ),
  },
  {
    key: 'broadcasts',
    public: baseline('/broadcasts'),
    admin: adminBaseline(
      '/broadcasts',
      'Трансляції',
      '.broadcasts-admin__table-card tbody tr',
    ),
  },
  {
    key: 'budget-simulator',
    public: baseline('/budget-simulator', {
      presentation: 'externalized-wrapper',
    }),
    admin: adminBaseline(
      '/budget-simulator',
      'Симулятор бюджету',
      '.simulator-admin__form',
    ),
  },
  {
    key: 'calendar',
    public: baseline('/calendar'),
    admin: adminBaseline(
      '/calendar',
      'Календар подій',
      '.calendar-admin__table-card tbody tr',
    ),
  },
  {
    key: 'community-structure',
    public: baseline('/cc-structure'),
    admin: adminBaseline(
      '/community-structure',
      'Структура громади',
      '.structure-admin__table-card tbody tr',
    ),
  },
  {
    key: 'documents',
    public: baseline('/documents'),
    admin: adminBaseline(
      '/documents',
      'Документи',
      '.documents-admin__table tbody tr',
    ),
  },
  {
    key: 'e-data-spending',
    public: baseline('/e-data-spending'),
    admin: adminBaseline(
      '/e-data-spending',
      'Використання коштів',
      '.spending-admin .metrics',
    ),
  },
  {
    key: 'economic-profile',
    public: baseline('/economic-profile'),
    admin: adminBaseline(
      '/economic-profile',
      'Економічний профіль',
      '.profile-admin-list__groups',
    ),
  },
  {
    key: 'enterprises-registry',
    public: baseline('/enterprises-registry'),
    admin: adminBaseline(
      '/enterprises',
      'Підприємства',
      '.enterprise-admin__table-card tbody tr',
    ),
  },
  {
    key: 'gender-equality',
    public: baseline('/gender-equality'),
    admin: adminBaseline(
      '/gender-equality',
      'Гендерна рівність',
      '.gender-admin__workspace',
    ),
  },
  {
    key: 'invest-projects',
    public: baseline('/invest-projects'),
    admin: adminBaseline(
      '/invest-projects',
      'Інвестиційні проєкти',
      '.invest-admin__table-card tbody tr',
    ),
  },
  {
    key: 'jobs',
    public: baseline('/jobs'),
    admin: adminBaseline(
      '/jobs',
      'Вакансії',
      '.jobs-admin-vacancies__table tbody tr',
    ),
  },
  {
    key: 'landing',
    public: baseline('/landing'),
    admin: adminBaseline(
      '/landing',
      'Головна сторінка',
      '.landing-admin-summary',
    ),
  },
  {
    key: 'links',
    public: baseline('/links'),
    admin: adminBaseline('/links', 'Сторонні сервіси', '.links-admin__list li'),
  },
  {
    key: 'member-profile',
    public: baseline('/profile', { access: 'member' }),
    admin: noRoot(
      'Member Profile is a citizen-owned public surface; administration reuses its picker instead of owning a second profile root.',
    ),
  },
  {
    key: 'municipality-profile',
    public: baseline('/about'),
    admin: adminBaseline(
      '/municipality-profile',
      'Контакти та приймальня',
      '.profile-form',
    ),
  },
  {
    key: 'news',
    public: baseline('/news'),
    admin: adminBaseline('/news', 'Новини', '.news-admin__table-card tbody tr'),
  },
  {
    key: 'open-budget',
    public: baseline('/open-budget'),
    admin: adminBaseline(
      '/open-budget',
      'Відкритий бюджет',
      '.budget-admin .metrics',
    ),
  },
  {
    key: 'participation-budget',
    public: baseline('/participation-budget', {
      presentation: 'externalized-wrapper',
    }),
    admin: adminBaseline(
      '/participation-budget',
      'Бюджет участі',
      '.pb-admin__status',
    ),
  },
  {
    key: 'petitions',
    public: baseline('/petitions'),
    admin: adminBaseline(
      '/petitions',
      'Електронні петиції',
      '.petitions-admin-list__table tbody tr',
    ),
  },
  {
    key: 'prozorro-tenders',
    public: baseline('/prozorro-tenders'),
    admin: adminBaseline(
      '/prozorro-tenders',
      'Імпорт Prozorro',
      '.prozorro-admin__metrics',
    ),
  },
  {
    key: 'public-discussions',
    public: baseline('/public-discussions'),
    admin: adminBaseline(
      '/public-discussions',
      'Громадські обговорення',
      '.discussions-admin__metrics',
    ),
  },
  {
    key: 'services',
    public: baseline('/services'),
    admin: adminBaseline(
      '/services',
      'Послуги громадянам',
      '.services-admin__table-card tbody tr',
    ),
  },
  {
    key: 'staff-profile',
    public: noRoot(
      'Staff Profile is municipality-administration metadata and has no public route.',
    ),
    admin: adminBaseline(
      '/staff-profile',
      'Мій профіль працівника',
      '.staff-profile-card',
      { snapshotSuite: 'route-manifest' },
    ),
  },
  {
    key: 'static-pages',
    public: baseline('/useful-info'),
    admin: adminBaseline(
      '/static-pages',
      'Корисна інформація',
      '.static-admin-table-card tbody tr',
    ),
  },
  {
    key: 'survey',
    public: baseline('/survey'),
    admin: adminBaseline(
      '/survey',
      'Опитування',
      '.survey-admin-list__table-wrap tbody tr',
    ),
  },
] as const satisfies readonly RetainedFeatureRootDefinition[]

const surfaces = [
  'public',
  'admin',
] as const satisfies readonly BrowserSurface[]

export const retainedFeatureRootBaselineCases =
  retainedFeatureRootDefinitions.flatMap((feature) =>
    surfaces.flatMap((surface): readonly RetainedFeatureRootBaselineCase[] => {
      const disposition = feature[surface]
      return disposition.kind === 'baseline'
        ? [{ ...disposition, featureKey: feature.key, surface }]
        : []
    }),
  )

export const retainedFeatureRootAbsences =
  retainedFeatureRootDefinitions.flatMap((feature) =>
    surfaces.flatMap((surface): readonly RetainedFeatureRootAbsence[] => {
      const disposition = feature[surface]
      return disposition.kind === 'no-root'
        ? [{ ...disposition, featureKey: feature.key, surface }]
        : []
    }),
  )
