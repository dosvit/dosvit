import { describe, expect, it } from 'vitest'

import {
  landingContributionByKey,
  landingContributionDefinitions,
  landingContributionFromLegacyWidget,
} from './contributions'

describe('Landing contribution vocabulary', () => {
  it('contains seven unique keys and exact unique legacy tuples', () => {
    const keys = landingContributionDefinitions.map((entry) => entry.key)
    const tuples = landingContributionDefinitions.map(
      (entry) =>
        `${entry.legacyWidget.applicationName}:${entry.legacyWidget.name}`,
    )

    expect(
      landingContributionDefinitions.map((entry) => [
        entry.key,
        entry.legacyWidget.applicationName,
        entry.legacyWidget.name,
      ]),
    ).toEqual([
      ['documents.latest-documents', 'documents', 'latest_documents'],
      ['news.latest-news', 'news', 'latest_news'],
      ['services.latest-services', 'services', 'latest_services'],
      ['calendar.latest-events', 'calendar', 'latest_events'],
      ['links.external-links', 'links', 'external_links'],
      ['survey.latest-surveys', 'survey', 'latest_surveys'],
      [
        'participation-budget.participation-budget',
        'pb-integration',
        'participation_budget',
      ],
    ])
    expect(new Set(keys).size).toBe(keys.length)
    expect(new Set(tuples).size).toBe(tuples.length)
    expect(landingContributionByKey.size).toBe(7)
  })

  it('names the existing public oRPC procedure used by every contribution', () => {
    expect(
      Object.fromEntries(
        landingContributionDefinitions.map((entry) => [
          entry.key,
          entry.dataProcedure,
        ]),
      ),
    ).toEqual({
      'documents.latest-documents': 'documents.list',
      'news.latest-news': 'news.list',
      'services.latest-services': 'services.catalog',
      'calendar.latest-events': 'calendar.upcoming',
      'links.external-links': 'links.list',
      'survey.latest-surveys': 'survey.public.overview',
      'participation-budget.participation-budget':
        'participationBudget.public.page',
    })
  })

  it('maps by the complete tuple rather than widget name alone', () => {
    expect(
      landingContributionFromLegacyWidget('links', 'external_links')?.key,
    ).toBe('links.external-links')
    expect(
      landingContributionFromLegacyWidget('news', 'external_links'),
    ).toBeNull()
    expect(
      landingContributionFromLegacyWidget('unknown', 'latest_news'),
    ).toBeNull()
  })
})
