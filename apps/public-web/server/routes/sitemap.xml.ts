import type { DosvitContractClient } from '@dosvit/nuxt-orpc'
import { createORPCClient } from '@orpc/client'
import { RPCLink } from '@orpc/client/fetch'
import { createError, defineEventHandler, getRequestURL, setHeader } from 'h3'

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
} from '../sitemap'

export default defineEventHandler(async (event) => {
  const requestUrl = getRequestURL(event)
  const config = useRuntimeConfig(event)
  const configuredApiBaseUrl = config.public.dosvitApiBaseUrl
  const apiBaseUrl =
    typeof configuredApiBaseUrl === 'string' && configuredApiBaseUrl.length > 0
      ? configuredApiBaseUrl
      : 'http://127.0.0.1:4000'
  const configuredMunicipalityHost = config.public.dosvitMunicipalityHost
  const municipalityHost =
    typeof configuredMunicipalityHost === 'string' &&
    configuredMunicipalityHost.length > 0
      ? configuredMunicipalityHost
      : requestUrl.hostname
  const link = new RPCLink({
    url: `${apiBaseUrl.replace(/\/+$/u, '')}/rpc`,
    headers: {
      'x-dosvit-municipality-host': municipalityHost,
    },
  })
  const client: DosvitContractClient = createORPCClient(link)

  try {
    const bootstrap = await client.platform.bootstrap({})
    const staticPagesEnabled = bootstrap.navigation.enabledFeatures.some(
      ({ key }) => key === 'static-pages',
    )
    const index = staticPagesEnabled
      ? await client.staticPages.list({})
      : { groups: [], pages: [] }
    const appealsEnabled = bootstrap.navigation.enabledFeatures.some(
      ({ key }) => key === 'appeals',
    )
    const appeals = []
    if (appealsEnabled) {
      const pageSize = 50
      let page = 1
      let total = 0
      do {
        const result = await client.appeals.public.list({ page, pageSize })
        appeals.push(...result.items)
        total = result.total
        page += 1
      } while (appeals.length < total)
    }
    const surveyEnabled = bootstrap.navigation.enabledFeatures.some(
      ({ key }) => key === 'survey',
    )
    const surveys = []
    if (surveyEnabled) {
      const pageSize = 50
      let page = 1
      let total = 0
      do {
        const result = await client.survey.public.surveys.list({
          page,
          pageSize,
        })
        surveys.push(...result.items)
        total = result.total
        page += 1
      } while (surveys.length < total)
    }
    const petitionsEnabled = bootstrap.navigation.enabledFeatures.some(
      ({ key }) => key === 'petitions',
    )
    const petitions = []
    if (petitionsEnabled) {
      const pageSize = 50
      let page = 1
      let total = 0
      do {
        const result = await client.petitions.public.list({ page, pageSize })
        petitions.push(...result.items)
        total = result.total
        page += 1
      } while (petitions.length < total)
    }
    const jobsEnabled = bootstrap.navigation.enabledFeatures.some(
      ({ key }) => key === 'jobs',
    )
    const vacancies = []
    if (jobsEnabled) {
      const pageSize = 50
      let page = 1
      let total = 0
      do {
        const result = await client.jobs.vacancies.list({ page, pageSize })
        vacancies.push(...result.items)
        total = result.total
        page += 1
      } while (vacancies.length < total)
    }
    const prozorroTendersEnabled = bootstrap.navigation.enabledFeatures.some(
      ({ key }) => key === 'prozorro-tenders',
    )
    const openBudgetEnabled = bootstrap.navigation.enabledFeatures.some(
      ({ key }) => key === 'open-budget',
    )
    const budgetSimulatorEnabled = bootstrap.navigation.enabledFeatures.some(
      ({ key }) => key === 'budget-simulator',
    )
    const participationBudgetEnabled =
      bootstrap.navigation.enabledFeatures.some(
        ({ key }) => key === 'participation-budget',
      )
    const eDataSpendingEnabled = bootstrap.navigation.enabledFeatures.some(
      ({ key }) => key === 'e-data-spending',
    )
    const genderEqualityEnabled = bootstrap.navigation.enabledFeatures.some(
      ({ key }) => key === 'gender-equality',
    )
    const genderEqualityContent = genderEqualityEnabled
      ? await client.genderEquality.public.content({})
      : null
    const origin = `${requestUrl.protocol}//${bootstrap.municipality.hostname}`
    const paths = [
      ...collectStaticPagesSitemapPaths(index),
      ...(appealsEnabled ? collectAppealsSitemapPaths(appeals) : []),
      ...(petitionsEnabled ? collectPetitionsSitemapPaths(petitions) : []),
      ...(jobsEnabled ? collectJobsSitemapPaths(vacancies) : []),
      ...(prozorroTendersEnabled ? collectProzorroTendersSitemapPaths() : []),
      ...(openBudgetEnabled ? collectOpenBudgetSitemapPaths() : []),
      ...(budgetSimulatorEnabled ? collectBudgetSimulatorSitemapPaths() : []),
      ...(participationBudgetEnabled
        ? collectParticipationBudgetSitemapPaths()
        : []),
      ...(eDataSpendingEnabled ? collectEDataSpendingSitemapPaths() : []),
      ...(genderEqualityContent
        ? collectGenderEqualitySitemapPaths(genderEqualityContent)
        : []),
      ...(surveyEnabled ? collectSurveySitemapPaths(surveys) : []),
    ]

    setHeader(event, 'content-type', 'application/xml; charset=utf-8')
    setHeader(event, 'cache-control', 'public, max-age=300')
    return buildPublicSitemap(origin, paths)
  } catch {
    throw createError({
      statusCode: 503,
      statusMessage: 'Sitemap is temporarily unavailable.',
    })
  }
})
