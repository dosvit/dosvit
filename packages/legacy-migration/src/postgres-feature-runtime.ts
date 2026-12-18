import type { Client } from 'pg'

import { MigrationOperationalError } from './migration-error'
import { readPostgresFeatureEnabled } from './postgres-platform-runtime'
import type { SurveyActorReference } from './survey/survey-model'
import type { SurveyRouteInventory } from './survey/survey-reconciliation'

type FeatureRuntimeClients = {
  readonly tenantClient: Client
  readonly platformClient: Client
  readonly municipalityId: string
}

const featureEnabled = (
  input: FeatureRuntimeClients,
  featureKey: string,
): Promise<boolean> =>
  readPostgresFeatureEnabled(input.platformClient, {
    municipalityId: input.municipalityId,
    featureKey,
  })

export const createPostgresAppealsPublicRoutesReader =
  (input: FeatureRuntimeClients) => async (): Promise<readonly string[]> => {
    if (!(await featureEnabled(input, 'appeals'))) return []
    const ids = (
      await input.tenantClient.query<{ readonly id: string }>(
        `select id::text from appeals where is_public = true order by id`,
      )
    ).rows.map(({ id }) => id)
    return [
      '/appeals',
      '/appeals/list',
      '/appeals/rules',
      '/appeals/submit',
      '/appeals/terms',
      ...ids.map((id) => `/appeals/list/${id}`),
    ].sort()
  }

export const createPostgresCalendarPublicRoutesReader =
  (input: FeatureRuntimeClients) => async (): Promise<readonly string[]> => {
    if (!(await featureEnabled(input, 'calendar'))) return []
    return (
      await input.tenantClient.query<{ readonly slug: string }>(
        `select slug from calendar_events
       where state = 'published' order by slug`,
      )
    ).rows.map(({ slug }) => `/calendar/${slug}`)
  }

export const createPostgresNewsPublicRoutesReader =
  (input: FeatureRuntimeClients & { readonly capturedAt: string }) =>
  async (): Promise<readonly string[]> => {
    if (!(await featureEnabled(input, 'news'))) return []
    const capturedAt = Date.parse(input.capturedAt)
    const rows = (
      await input.tenantClient.query<{
        readonly slug: string
        readonly published_at: Date
      }>(`select article.slug, article.published_at
       from news_articles article
       join news_categories category on category.id = article.category_id
       where article.state = 'published'
         and article.published_at is not null
         and category.is_active = true
       order by article.slug`)
    ).rows
    return rows
      .filter(({ published_at }) => published_at.getTime() <= capturedAt)
      .map(({ slug }) => `/news/${slug}`)
      .sort()
  }

const safeLegacyRouteId = /^[A-Za-z0-9._~-]{1,200}$/u

const checkedLegacyId = (value: string | null, feature: string): string => {
  if (!value || !safeLegacyRouteId.test(value)) {
    throw new MigrationOperationalError(
      'TARGET_LEGACY_ROUTE_ID_INVALID',
      `${feature} target contains an invalid public legacy route identity`,
    )
  }
  return value
}

export const createPostgresPublicDiscussionsRoutesReader =
  (input: FeatureRuntimeClients) => async (): Promise<readonly string[]> => {
    if (!(await featureEnabled(input, 'public-discussions'))) return []
    const [acts, consultations] = await Promise.all([
      input.tenantClient.query<{
        readonly id: string
        readonly legacy_id: string | null
      }>(`select id::text, legacy_id::text
       from public_discussion_acts
       where visibility = 'public' and lifecycle in ('open', 'closed')
       order by id`),
      input.tenantClient.query<{
        readonly id: string
        readonly legacy_id: string | null
      }>(`select id::text, legacy_id::text
       from public_discussion_consultations
       where visibility = 'public' and archived_at is null
       order by id`),
    ])
    return [
      ...acts.rows.flatMap(({ id, legacy_id }) => [
        `/public-discussions/show/${id}`,
        `/public-discussions/show/${checkedLegacyId(legacy_id, 'Public Discussions')}`,
      ]),
      ...consultations.rows.flatMap(({ id, legacy_id }) => [
        `/public-discussions/consultation/${id}`,
        `/public-discussions/consultation/${checkedLegacyId(legacy_id, 'Public Discussions')}`,
      ]),
    ].sort()
  }

const surveyVisibleAt = (
  row: {
    readonly lifecycle: string
    readonly starts_at: Date
    readonly ends_at: Date
  },
  capturedAt: number,
): boolean => {
  const startsAt = row.starts_at.getTime()
  const endsAt = row.ends_at.getTime()
  return (
    capturedAt >= startsAt &&
    (row.lifecycle === 'finished' ||
      ((row.lifecycle === 'active' || row.lifecycle === 'scheduled') &&
        capturedAt < endsAt))
  )
}

export const createPostgresSurveyRouteInventoryReader =
  (input: FeatureRuntimeClients & { readonly capturedAt: string }) =>
  async (): Promise<SurveyRouteInventory> => {
    if (!(await featureEnabled(input, 'survey'))) {
      return { publicRoutes: [], legacyRoutes: [] }
    }
    const capturedAt = Date.parse(input.capturedAt)
    const rows = (
      await input.tenantClient.query<{
        readonly id: string
        readonly legacy_id: string | null
        readonly lifecycle: string
        readonly starts_at: Date
        readonly ends_at: Date
      }>(`select id::text, legacy_id::text, lifecycle, starts_at, ends_at
       from surveys
       where visibility = 'public'
         and starts_at is not null
         and ends_at is not null
       order by id`)
    ).rows.filter((row) => surveyVisibleAt(row, capturedAt))
    const publicRoutes = ['/survey', '/survey/about', '/survey/all']
    const legacyRoutes: SurveyRouteInventory['legacyRoutes'][number][] = []
    for (const row of rows) {
      const legacyId = checkedLegacyId(row.legacy_id, 'Survey')
      publicRoutes.push(
        `/survey/show/${row.id}`,
        `/survey/show/${row.id}/results`,
      )
      legacyRoutes.push(
        {
          legacyPath: `/survey/show/${legacyId}`,
          canonicalPath: `/survey/show/${row.id}`,
        },
        {
          legacyPath: `/survey/show/${legacyId}/results`,
          canonicalPath: `/survey/show/${row.id}/results`,
        },
      )
    }
    return {
      publicRoutes: publicRoutes.sort(),
      legacyRoutes: legacyRoutes.sort((left, right) =>
        left.legacyPath.localeCompare(right.legacyPath),
      ),
    }
  }

export const createPostgresSurveyActorVerifier =
  (input: Pick<FeatureRuntimeClients, 'platformClient' | 'tenantClient'>) =>
  async (verification: {
    readonly municipalityId: string
    readonly actors: readonly SurveyActorReference[]
  }): Promise<void> => {
    if (verification.actors.length === 0) return
    const organizationId = (
      await input.platformClient.query<{
        readonly logto_organization_id: string | null
      }>({
        text: `select logto_organization_id from municipalities where id = $1`,
        values: [verification.municipalityId],
      })
    ).rows[0]?.logto_organization_id
    if (!organizationId) {
      throw new MigrationOperationalError(
        'PLATFORM_LOGTO_ORGANIZATION_MISSING',
        'The reviewed municipality has no Logto organization identity',
      )
    }
    const rows = (
      await input.tenantClient.query<{
        readonly id: string
        readonly municipality_id: string
        readonly logto_subject: string
        readonly logto_organization_id: string
        readonly display_name: string
      }>({
        text: `select id::text, municipality_id::text, logto_subject,
                    logto_organization_id, display_name
             from tenant_actors
             where id = any($1::uuid[])
             order by id`,
        values: [verification.actors.map(({ targetActorId }) => targetActorId)],
      })
    ).rows
    const actual = new Map(rows.map((row) => [row.id, row] as const))
    if (
      actual.size !== verification.actors.length ||
      verification.actors.some((expected) => {
        const row = actual.get(expected.targetActorId)
        return (
          !row ||
          row.municipality_id !== verification.municipalityId ||
          row.display_name !== expected.targetDisplayName ||
          row.logto_subject.trim().length === 0 ||
          row.logto_organization_id !== organizationId
        )
      })
    ) {
      throw new MigrationOperationalError(
        'SURVEY_ACTOR_REFERENCE_MISMATCH',
        'Survey actor references differ from the municipality Logto membership projection',
      )
    }
  }
