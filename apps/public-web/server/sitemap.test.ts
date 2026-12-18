import type { AppealSummary } from '@dosvit/contracts/appeals'
import type { GenderEqualityPublicContent } from '@dosvit/contracts/gender-equality'
import type { JobVacancyCard } from '@dosvit/contracts/jobs'
import type { PetitionSummary } from '@dosvit/contracts/petitions'
import type { StaticPagesPublicIndex } from '@dosvit/contracts/static-pages'
import type { SurveyPublicCard } from '@dosvit/contracts/survey'
import { describe, expect, it } from 'vitest'

import {
  buildPublicSitemap,
  collectAppealsSitemapPaths,
  collectBudgetSimulatorSitemapPaths,
  collectEDataSpendingSitemapPaths,
  collectGenderEqualitySitemapPaths,
  collectJobsSitemapPaths,
  collectOpenBudgetSitemapPaths,
  collectParticipationBudgetSitemapPaths,
  collectPetitionsSitemapPaths,
  collectProzorroTendersSitemapPaths,
  collectStaticPagesSitemapPaths,
  collectSurveySitemapPaths,
} from './sitemap'

const index: StaticPagesPublicIndex = {
  groups: [
    {
      id: '32000000-0000-4000-8000-000000000001',
      slug: 'services',
      title: 'Послуги',
      menuIcon: null,
      sort: 0,
      pages: [
        {
          id: '32000000-0000-4000-8000-000000000002',
          slug: 'administrative-services',
          title: 'Адміністративні послуги',
          publishedAt: '2026-07-31T08:00:00.000Z',
          sort: 0,
        },
      ],
    },
  ],
  pages: [
    {
      id: '32000000-0000-4000-8000-000000000003',
      slug: 'contacts',
      title: 'Контакти',
      publishedAt: null,
      sort: 1,
    },
  ],
}

const surveys: readonly Pick<SurveyPublicCard, 'id'>[] = [
  {
    id: '84000000-0000-4000-8000-000000000020',
  },
]
const appeals: readonly Pick<AppealSummary, 'id'>[] = [
  {
    id: '86000000-0000-4000-8000-000000000501',
  },
]
const petitions: readonly Pick<PetitionSummary, 'id'>[] = [
  {
    id: '85000000-0000-4000-8000-000000000104',
  },
]
const vacancies: readonly Pick<JobVacancyCard, 'id'>[] = [
  {
    id: '94000000-0000-4000-8000-000000000401',
  },
]

describe('public sitemap', () => {
  it('collects only canonical public Static Pages routes', () => {
    expect(collectStaticPagesSitemapPaths(index)).toEqual([
      '/',
      '/useful-info',
      '/useful-info/administrative-services',
      '/useful-info/contacts',
      '/useful-info/group/services',
    ])
  })

  it('collects canonical Survey routes and public detail IDs', () => {
    expect(collectSurveySitemapPaths(surveys)).toEqual([
      '/survey',
      '/survey/about',
      '/survey/all',
      '/survey/show/84000000-0000-4000-8000-000000000020',
    ])
  })

  it('collects canonical Appeals routes without the authenticated submit path', () => {
    expect(collectAppealsSitemapPaths(appeals)).toEqual([
      '/appeals',
      '/appeals/list',
      '/appeals/list/86000000-0000-4000-8000-000000000501',
      '/appeals/rules',
      '/appeals/terms',
    ])
  })

  it('collects canonical Petitions routes without member-only paths', () => {
    expect(collectPetitionsSitemapPaths(petitions)).toEqual([
      '/petitions',
      '/petitions/list',
      '/petitions/rules',
      '/petitions/show/85000000-0000-4000-8000-000000000104',
    ])
  })

  it('collects public Jobs routes without application or member paths', () => {
    expect(collectJobsSitemapPaths(vacancies)).toEqual([
      '/jobs',
      '/jobs/show/94000000-0000-4000-8000-000000000401',
    ])
  })

  it('collects the static public Prozorro route family', () => {
    expect(collectProzorroTendersSitemapPaths()).toEqual([
      '/prozorro-tenders',
      '/prozorro-tenders/information',
      '/prozorro-tenders/statistics',
    ])
  })

  it('collects the Open Budget route', () => {
    expect(collectOpenBudgetSitemapPaths()).toEqual(['/open-budget'])
  })

  it('collects the Budget Simulator route', () => {
    expect(collectBudgetSimulatorSitemapPaths()).toEqual(['/budget-simulator'])
  })

  it('collects the Participation Budget route', () => {
    expect(collectParticipationBudgetSitemapPaths()).toEqual([
      '/participation-budget',
    ])
  })

  it('collects the E-data Spending compatibility route family', () => {
    expect(collectEDataSpendingSitemapPaths()).toEqual([
      '/e-data-spending',
      '/e-data-spending/about',
      '/e-data-spending/documents',
      '/e-data-spending/transactions',
    ])
  })

  it('collects only published Gender Equality navigation routes', () => {
    const content: GenderEqualityPublicContent = {
      sections: [
        {
          key: 'ukrainian-legislation',
          title: 'Українське законодавство',
          bodyHtml: '<p>Вигаданий текст.</p>',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          key: 'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
          title: 'Європейська Хартія',
          bodyHtml: '<p>Вигаданий текст.</p>',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      relatedNews: [],
      relatedDocuments: [],
    }
    expect(collectGenderEqualitySitemapPaths(content)).toEqual([
      '/gender-equality',
      '/gender-equality/community-gender-equality-policy/european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
      '/gender-equality/general',
    ])
  })

  it('renders deterministic absolute XML locations', () => {
    expect(
      buildPublicSitemap(
        'https://hromada.example.test:8443/untrusted?value=1',
        collectStaticPagesSitemapPaths(index),
      ),
    ).toBe(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://hromada.example.test:8443/</loc></url>
  <url><loc>https://hromada.example.test:8443/useful-info</loc></url>
  <url><loc>https://hromada.example.test:8443/useful-info/administrative-services</loc></url>
  <url><loc>https://hromada.example.test:8443/useful-info/contacts</loc></url>
  <url><loc>https://hromada.example.test:8443/useful-info/group/services</loc></url>
</urlset>
`)
  })
})
