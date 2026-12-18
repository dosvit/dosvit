import type { AppealSummary } from '@dosvit/contracts/appeals'
import type { GenderEqualityPublicContent } from '@dosvit/contracts/gender-equality'
import type { JobVacancyCard } from '@dosvit/contracts/jobs'
import type { PetitionSummary } from '@dosvit/contracts/petitions'
import type { StaticPagesPublicIndex } from '@dosvit/contracts/static-pages'
import type { SurveyPublicCard } from '@dosvit/contracts/survey'
import {
  buildGenderEqualityNavigation,
  flattenGenderEqualityNavigation,
} from '@dosvit/gender-equality/runtime/navigation'

const escapeXml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')

export const collectStaticPagesSitemapPaths = (
  index: StaticPagesPublicIndex,
): readonly string[] => {
  const paths = new Set<string>(['/', '/useful-info'])
  for (const group of index.groups) {
    paths.add(`/useful-info/group/${group.slug}`)
    for (const page of group.pages) {
      paths.add(`/useful-info/${page.slug}`)
    }
  }
  for (const page of index.pages) {
    paths.add(`/useful-info/${page.slug}`)
  }
  return [...paths].sort()
}

export const collectAppealsSitemapPaths = (
  appeals: readonly Pick<AppealSummary, 'id'>[],
): readonly string[] => {
  const paths = new Set<string>([
    '/appeals',
    '/appeals/list',
    '/appeals/rules',
    '/appeals/terms',
  ])
  for (const appeal of appeals) {
    paths.add(`/appeals/list/${appeal.id}`)
  }
  return [...paths].sort()
}

export const collectPetitionsSitemapPaths = (
  petitions: readonly Pick<PetitionSummary, 'id'>[],
): readonly string[] => {
  const paths = new Set<string>([
    '/petitions',
    '/petitions/list',
    '/petitions/rules',
  ])
  for (const petition of petitions) {
    paths.add(`/petitions/show/${petition.id}`)
  }
  return [...paths].sort()
}

export const collectJobsSitemapPaths = (
  vacancies: readonly Pick<JobVacancyCard, 'id'>[],
): readonly string[] => {
  const paths = new Set<string>(['/jobs'])
  for (const vacancy of vacancies) {
    paths.add(`/jobs/show/${vacancy.id}`)
  }
  return [...paths].sort()
}

export const collectProzorroTendersSitemapPaths = (): readonly string[] => [
  '/prozorro-tenders',
  '/prozorro-tenders/information',
  '/prozorro-tenders/statistics',
]

export const collectOpenBudgetSitemapPaths = (): readonly string[] => [
  '/open-budget',
]

export const collectBudgetSimulatorSitemapPaths = (): readonly string[] => [
  '/budget-simulator',
]

export const collectParticipationBudgetSitemapPaths = (): readonly string[] => [
  '/participation-budget',
]

export const collectEDataSpendingSitemapPaths = (): readonly string[] => [
  '/e-data-spending',
  '/e-data-spending/about',
  '/e-data-spending/documents',
  '/e-data-spending/transactions',
]

export const collectGenderEqualitySitemapPaths = (
  content: GenderEqualityPublicContent,
): readonly string[] => {
  const paths = new Set<string>(['/gender-equality'])
  for (const item of flattenGenderEqualityNavigation(
    buildGenderEqualityNavigation(content),
  )) {
    paths.add(item.path)
  }
  return [...paths].sort()
}

export const collectSurveySitemapPaths = (
  surveys: readonly Pick<SurveyPublicCard, 'id'>[],
): readonly string[] => {
  const paths = new Set<string>(['/survey', '/survey/about', '/survey/all'])
  for (const survey of surveys) {
    paths.add(`/survey/show/${survey.id}`)
  }
  return [...paths].sort()
}

export const buildPublicSitemap = (
  origin: string,
  paths: readonly string[],
): string => {
  const canonicalOrigin = new URL(origin)
  canonicalOrigin.pathname = '/'
  canonicalOrigin.search = ''
  canonicalOrigin.hash = ''

  const urls = [...new Set(paths)]
    .sort()
    .map((path) => {
      const location = new URL(path, canonicalOrigin)
      return `  <url><loc>${escapeXml(location.href)}</loc></url>`
    })
    .join('\n')

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
    '',
  ].join('\n')
}
