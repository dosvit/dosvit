import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  type PlatformLegacyRedirectPlan,
  syncPlatformLegacyRedirects,
} from './platform-legacy-redirects'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const config = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(config, {
    ...config.admin,
    database: config.testTenant.database,
  }),
  application_name: 'dosvit-platform-redirect-integration-test',
  connectionTimeoutMillis: 5_000,
})

const redirect = {
  id: '00000000-0000-4000-8000-000000000071',
  municipalityId,
  featureKey: 'documents',
  fromPath: '/documents/legacy-71',
  toPath: '/documents/00000000-0000-4000-8000-000000000171',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as const satisfies PlatformLegacyRedirectPlan

beforeAll(async () => {
  await client.connect()
  await client.query(`
    create temporary table municipalities (id uuid primary key);
    create temporary table municipality_features (
      municipality_id uuid not null,
      feature_key text not null,
      primary key (municipality_id, feature_key)
    );
    create temporary table municipality_legacy_routes (
      id uuid primary key,
      municipality_id uuid not null,
      feature_key text not null,
      from_path text not null,
      to_path text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null,
      unique (municipality_id, from_path)
    );
  `)
})

afterAll(async () => {
  await client.end()
})

beforeEach(async () => {
  await client.query(
    'truncate municipality_legacy_routes, municipality_features, municipalities',
  )
  await client.query({
    text: 'insert into municipalities (id) values ($1)',
    values: [municipalityId],
  })
  await client.query({
    text: `insert into municipality_features (municipality_id, feature_key)
           values ($1, 'documents')`,
    values: [municipalityId],
  })
})

describe('PostgreSQL platform legacy redirects', () => {
  it('inserts, reconciles, updates, and repeats exactly', async () => {
    await expect(
      syncPlatformLegacyRedirects(client, [redirect]),
    ).resolves.toEqual({ inserted: 1, updated: 0, unchanged: 0 })
    await expect(
      syncPlatformLegacyRedirects(client, [redirect]),
    ).resolves.toEqual({ inserted: 0, updated: 0, unchanged: 1 })

    const changed = {
      ...redirect,
      toPath: '/documents/00000000-0000-4000-8000-000000000172',
      updatedAt: '2026-01-02T00:00:00.000Z',
    }
    await expect(
      syncPlatformLegacyRedirects(client, [changed]),
    ).resolves.toEqual({ inserted: 0, updated: 1, unchanged: 0 })
    await expect(
      client.query({
        text: 'select to_path, updated_at from municipality_legacy_routes where id = $1',
        values: [redirect.id],
      }),
    ).resolves.toMatchObject({
      rows: [
        {
          to_path: changed.toPath,
          updated_at: new Date(changed.updatedAt),
        },
      ],
    })
  })

  it('fails closed on a source-path conflict and preserves the committed owner', async () => {
    await syncPlatformLegacyRedirects(client, [redirect])
    await expect(
      syncPlatformLegacyRedirects(client, [
        {
          ...redirect,
          id: '00000000-0000-4000-8000-000000000072',
        },
      ]),
    ).rejects.toMatchObject({ code: 'PLATFORM_LEGACY_REDIRECT_CONFLICT' })
    await expect(
      client.query('select id::text from municipality_legacy_routes'),
    ).resolves.toMatchObject({ rows: [{ id: redirect.id }] })
  })

  it('does not write a redirect without the reviewed feature assignment', async () => {
    await client.query('delete from municipality_features')
    await expect(
      syncPlatformLegacyRedirects(client, [redirect]),
    ).rejects.toMatchObject({
      code: 'PLATFORM_LEGACY_REDIRECT_ASSIGNMENT_MISSING',
    })
    await expect(
      client.query(
        'select count(*)::integer as count from municipality_legacy_routes',
      ),
    ).resolves.toMatchObject({ rows: [{ count: 0 }] })
  })
})
