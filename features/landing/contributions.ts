import type { LandingContributionKey } from '@dosvit/contracts/landing'

export type LandingContributionDefinition = {
  readonly key: LandingContributionKey
  readonly featureKey: string
  readonly label: string
  readonly componentName: string
  readonly dataProcedure:
    | 'documents.list'
    | 'news.list'
    | 'services.catalog'
    | 'calendar.upcoming'
    | 'links.list'
    | 'survey.public.overview'
    | 'participationBudget.public.page'
  readonly legacyWidget: {
    readonly applicationName: string
    readonly name: string
  }
}

/**
 * This is the complete observed Landing widget vocabulary. It is deliberately
 * data, not a plugin loader: owners are compiled into the public host and
 * Landing persists only the namespaced key and order.
 */
export const landingContributionDefinitions = [
  {
    key: 'documents.latest-documents',
    featureKey: 'documents',
    label: 'Останні документи',
    componentName: 'DocumentsLatestDocuments',
    dataProcedure: 'documents.list',
    legacyWidget: {
      applicationName: 'documents',
      name: 'latest_documents',
    },
  },
  {
    key: 'news.latest-news',
    featureKey: 'news',
    label: 'Останні новини',
    componentName: 'NewsLatestNews',
    dataProcedure: 'news.list',
    legacyWidget: {
      applicationName: 'news',
      name: 'latest_news',
    },
  },
  {
    key: 'services.latest-services',
    featureKey: 'services',
    label: 'Послуги',
    componentName: 'ServicesLatestServices',
    dataProcedure: 'services.catalog',
    legacyWidget: {
      applicationName: 'services',
      name: 'latest_services',
    },
  },
  {
    key: 'calendar.latest-events',
    featureKey: 'calendar',
    label: 'Найближчі події',
    componentName: 'CalendarLatestEvents',
    dataProcedure: 'calendar.upcoming',
    legacyWidget: {
      applicationName: 'calendar',
      name: 'latest_events',
    },
  },
  {
    key: 'links.external-links',
    featureKey: 'links',
    label: 'Сторонні сервіси',
    componentName: 'LinksExternalLinks',
    dataProcedure: 'links.list',
    legacyWidget: {
      applicationName: 'links',
      name: 'external_links',
    },
  },
  {
    key: 'survey.latest-surveys',
    featureKey: 'survey',
    label: 'Опитування',
    componentName: 'SurveyLatestSurveys',
    dataProcedure: 'survey.public.overview',
    legacyWidget: {
      applicationName: 'survey',
      name: 'latest_surveys',
    },
  },
  {
    key: 'participation-budget.participation-budget',
    featureKey: 'participation-budget',
    label: 'Бюджет участі',
    componentName: 'ParticipationBudgetLanding',
    dataProcedure: 'participationBudget.public.page',
    legacyWidget: {
      applicationName: 'pb-integration',
      name: 'participation_budget',
    },
  },
] as const satisfies readonly LandingContributionDefinition[]

export const landingContributionByKey = new Map(
  landingContributionDefinitions.map((definition) => [
    definition.key,
    definition,
  ]),
)

export const landingContributionFromLegacyWidget = (
  applicationName: string,
  name: string,
): LandingContributionDefinition | null =>
  landingContributionDefinitions.find(
    (definition) =>
      definition.legacyWidget.applicationName === applicationName &&
      definition.legacyWidget.name === name,
  ) ?? null
