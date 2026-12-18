import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  createPostgresAppealsPublicRoutesReader,
  createPostgresCalendarPublicRoutesReader,
  createPostgresNewsPublicRoutesReader,
  createPostgresPublicDiscussionsRoutesReader,
  createPostgresSurveyActorVerifier,
  createPostgresSurveyRouteInventoryReader,
} from './postgres-feature-runtime'
import {
  assertPostgresFeatureAssignment,
  createPostgresCalendarTerritorialUnitVerifier,
  createPostgresLandingPublicRoutesReader,
  readPostgresLandingPlatformState,
} from './postgres-platform-runtime'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const territorialUnitId = '10000000-0000-4000-8000-000000000002'
const actorId = '10000000-0000-4000-8000-000000000003'
const appealId = '10000000-0000-4000-8000-000000000004'
const newsCategoryId = '10000000-0000-4000-8000-000000000005'
const discussionActId = '10000000-0000-4000-8000-000000000006'
const discussionConsultationId = '10000000-0000-4000-8000-000000000007'
const surveyId = '10000000-0000-4000-8000-000000000008'
const capturedAt = '2026-01-15T12:00:00.123Z'

const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-checked-in-migration-runtime-integration-test',
  connectionTimeoutMillis: 5_000,
})

beforeAll(async () => {
  await client.connect()
  await client.query(`
    create temporary table municipalities (
      id uuid primary key,
      default_feature_key text not null,
      menu_enabled boolean not null,
      logto_organization_id text
    );
    create temporary table municipality_features (
      municipality_id uuid not null,
      feature_key text not null,
      enabled boolean not null,
      admin_navigation_enabled boolean not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      primary key (municipality_id, feature_key)
    );
    create temporary table territorial_units (
      id uuid primary key,
      municipality_id uuid not null,
      name text not null
    );
    create temporary table legacy_identity_mappings (
      target_id uuid not null,
      scope_id text not null,
      entity_type text not null,
      legacy_id text not null
    );
    create temporary table appeals (id uuid primary key, is_public boolean not null);
    create temporary table calendar_events (slug text primary key, state text not null);
    create temporary table news_categories (id uuid primary key, is_active boolean not null);
    create temporary table news_articles (
      slug text primary key,
      state text not null,
      published_at timestamptz,
      category_id uuid not null
    );
    create temporary table public_discussion_acts (
      id uuid primary key, legacy_id text, lifecycle text not null, visibility text not null
    );
    create temporary table public_discussion_consultations (
      id uuid primary key, legacy_id text, visibility text not null, archived_at timestamptz
    );
    create temporary table surveys (
      id uuid primary key,
      legacy_id text,
      lifecycle text not null,
      visibility text not null,
      starts_at timestamptz,
      ends_at timestamptz
    );
    create temporary table tenant_actors (
      id uuid primary key,
      municipality_id uuid not null,
      logto_subject text not null,
      logto_organization_id text not null,
      display_name text not null
    )
  `)
})

afterAll(async () => client.end())

beforeEach(async () => {
  await client.query(`
    truncate municipalities, municipality_features, territorial_units,
      legacy_identity_mappings, appeals, calendar_events, news_categories,
      news_articles, public_discussion_acts,
      public_discussion_consultations, surveys, tenant_actors
  `)
  await client.query({
    text: `insert into municipalities
             (id, default_feature_key, menu_enabled, logto_organization_id)
           values ($1, 'landing', true, 'logto-test-hromada')`,
    values: [municipalityId],
  })
  await client.query({
    text: `insert into municipality_features
             (municipality_id, feature_key, enabled,
              admin_navigation_enabled, created_at, updated_at)
           select $1, feature_key, true, feature_key = 'appeals',
                  $2::timestamptz, $3::timestamptz
           from unnest($4::text[]) feature_key`,
    values: [
      municipalityId,
      '2020-01-01T00:00:00.000Z',
      '2021-01-01T00:00:00.000Z',
      [
        'appeals',
        'calendar',
        'landing',
        'news',
        'public-discussions',
        'survey',
      ],
    ],
  })
})

const runtimeClients = {
  tenantClient: client,
  platformClient: client,
  municipalityId,
}

describe('checked-in PostgreSQL migration runtimes', () => {
  it('rechecks represented Core assignment, atomic Landing state, and geography', async () => {
    await expect(
      assertPostgresFeatureAssignment(client, {
        municipalityId,
        featureKey: 'appeals',
        expected: {
          status: 'active',
          favorite: true,
          createdAt: '2020-01-01T00:00:00Z',
          updatedAt: '2021-01-01T00:00:00Z',
        },
      }),
    ).resolves.toBeUndefined()
    await client.query({
      text: `insert into territorial_units (id, municipality_id, name)
             values ($1, $2, 'Центральний округ')`,
      values: [territorialUnitId, municipalityId],
    })
    await client.query({
      text: `insert into legacy_identity_mappings
               (target_id, scope_id, entity_type, legacy_id)
             values ($1, $2, 'territorial-unit', 'legacy-unit-7')`,
      values: [territorialUnitId, `${municipalityId}/core-shell`],
    })
    await expect(
      createPostgresCalendarTerritorialUnitVerifier(client)({
        municipalityId,
        references: [
          {
            legacyId: 'legacy-unit-7',
            targetId: territorialUnitId,
            targetLabel: 'Центральний округ',
          },
        ],
      }),
    ).resolves.toBeUndefined()
    await expect(
      readPostgresLandingPlatformState(client, {
        municipalityId,
        featureKey: 'landing',
        compiledFeatureKeys: ['landing', 'news'],
        compiledContributionKeys: ['news.latest-news'],
      }),
    ).resolves.toMatchObject({
      featureEnabled: true,
      defaultFeatureKey: 'landing',
      menuDisabled: false,
      compiledFeatureKeys: ['landing', 'news'],
      compiledContributionKeys: ['news.latest-news'],
    })
    await expect(
      createPostgresLandingPublicRoutesReader({ client, municipalityId })(),
    ).resolves.toEqual(['/', '/landing'])
  })

  it('derives exact dynamic route inventories from tenant target rows', async () => {
    await client.query({
      text: `insert into appeals (id, is_public) values ($1, true)`,
      values: [appealId],
    })
    await client.query(`insert into calendar_events (slug, state)
      values ('rada-zustrich', 'published'), ('draft-event', 'draft')`)
    await client.query({
      text: `insert into news_categories (id, is_active) values ($1, true)`,
      values: [newsCategoryId],
    })
    await client.query({
      text: `insert into news_articles
               (slug, state, published_at, category_id)
             values ('visible-news', 'published', $1::timestamptz, $2),
                    ('future-news', 'published', $3::timestamptz, $2)`,
      values: [capturedAt, newsCategoryId, '2026-01-15T12:00:01.000Z'],
    })
    await client.query({
      text: `insert into public_discussion_acts
               (id, legacy_id, lifecycle, visibility)
             values ($1, 'legacy-act-7', 'open', 'public')`,
      values: [discussionActId],
    })
    await client.query({
      text: `insert into public_discussion_consultations
               (id, legacy_id, visibility, archived_at)
             values ($1, 'legacy-consultation-8', 'public', null)`,
      values: [discussionConsultationId],
    })
    await client.query({
      text: `insert into surveys
               (id, legacy_id, lifecycle, visibility, starts_at, ends_at)
             values ($1, 'legacy-survey-9', 'scheduled', 'public',
                     $2::timestamptz, $3::timestamptz)`,
      values: [
        surveyId,
        '2026-01-15T12:00:00.1234Z',
        '2026-01-16T12:00:00.000Z',
      ],
    })
    await expect(
      createPostgresAppealsPublicRoutesReader(runtimeClients)(),
    ).resolves.toContain(`/appeals/list/${appealId}`)
    await expect(
      createPostgresCalendarPublicRoutesReader(runtimeClients)(),
    ).resolves.toEqual(['/calendar/rada-zustrich'])
    await expect(
      createPostgresNewsPublicRoutesReader({
        ...runtimeClients,
        capturedAt,
      })(),
    ).resolves.toEqual(['/news/visible-news'])
    await expect(
      createPostgresPublicDiscussionsRoutesReader(runtimeClients)(),
    ).resolves.toEqual(
      [
        `/public-discussions/consultation/${discussionConsultationId}`,
        '/public-discussions/consultation/legacy-consultation-8',
        `/public-discussions/show/${discussionActId}`,
        '/public-discussions/show/legacy-act-7',
      ].sort(),
    )
    await expect(
      createPostgresSurveyRouteInventoryReader({
        ...runtimeClients,
        capturedAt,
      })(),
    ).resolves.toEqual({
      publicRoutes: [
        '/survey',
        '/survey/about',
        '/survey/all',
        `/survey/show/${surveyId}`,
        `/survey/show/${surveyId}/results`,
      ].sort(),
      legacyRoutes: [
        {
          legacyPath: '/survey/show/legacy-survey-9',
          canonicalPath: `/survey/show/${surveyId}`,
        },
        {
          legacyPath: '/survey/show/legacy-survey-9/results',
          canonicalPath: `/survey/show/${surveyId}/results`,
        },
      ],
    })
  })

  it('verifies Survey actors against tenant and Logto organization projections', async () => {
    await client.query({
      text: `insert into tenant_actors
               (id, municipality_id, logto_subject,
                logto_organization_id, display_name)
             values ($1, $2, 'logto-user-7', 'logto-test-hromada', 'Олена Тестова')`,
      values: [actorId, municipalityId],
    })
    await expect(
      createPostgresSurveyActorVerifier({
        tenantClient: client,
        platformClient: client,
      })({
        municipalityId,
        actors: [
          {
            legacyActorId: 'legacy-user-7',
            targetActorId: actorId,
            targetDisplayName: 'Олена Тестова',
          },
        ],
      }),
    ).resolves.toBeUndefined()
  })
})
