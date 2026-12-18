import { describe, expect, it } from 'vitest'

import {
  createPreviewDatabaseEnvironment,
  createPreviewRuntimeEnvironment,
  PreviewEnvironmentError,
  readPreviewDatabaseUrl,
} from './preview-environment'

const netlifyDatabase = {
  NETLIFY_DB_URL:
    'postgresql://neondb_owner:npg_preview_secret@ep-preview-a1b2.eu-central-1.aws.neon.tech/neondb?sslmode=require',
}

describe('preview database URL', () => {
  it('names every variable it looked for when none is set', () => {
    expect(() => readPreviewDatabaseUrl({})).toThrow(PreviewEnvironmentError)
    expect(() => readPreviewDatabaseUrl({})).toThrow(/netlify db init/u)
    expect(() => readPreviewDatabaseUrl({})).toThrow(
      /NETLIFY_DB_URL.*DOSVIT_PREVIEW_DATABASE_URL/u,
    )
  })

  it('prefers Netlify DB over the local escape hatch', () => {
    expect(
      readPreviewDatabaseUrl({
        ...netlifyDatabase,
        DOSVIT_PREVIEW_DATABASE_URL:
          'postgresql://other:other@127.0.0.1:54329/postgres',
      }).hostname,
    ).toBe('ep-preview-a1b2.eu-central-1.aws.neon.tech')
  })

  it.each([
    ['not a URL', { NETLIFY_DB_URL: 'ep-preview.neon.tech/neondb' }],
    ['a non-PostgreSQL URL', { NETLIFY_DB_URL: 'https://example.test/neondb' }],
    [
      'credentials it cannot use',
      { NETLIFY_DB_URL: 'postgresql://ep-preview.neon.tech/neondb' },
    ],
    [
      'a database name the provisioner cannot address safely',
      { NETLIFY_DB_URL: 'postgresql://u:p@ep-preview.neon.tech/Neon DB' },
    ],
  ])('rejects %s', (_description, environment) => {
    expect(() => readPreviewDatabaseUrl(environment)).toThrow(
      PreviewEnvironmentError,
    )
  })
})

describe('preview database environment', () => {
  it('routes the fleet at the managed cluster over verified TLS', () => {
    const environment = createPreviewDatabaseEnvironment(netlifyDatabase)

    expect(environment).toMatchObject({
      DOSVIT_POSTGRES_HOST: 'ep-preview-a1b2.eu-central-1.aws.neon.tech',
      DOSVIT_POSTGRES_PORT: '5432',
      DOSVIT_POSTGRES_SSLMODE: 'verify-full',
      DOSVIT_POSTGRES_ADMIN_DATABASE: 'neondb',
      DOSVIT_POSTGRES_ADMIN_USER: 'neondb_owner',
      DOSVIT_POSTGRES_ADMIN_PASSWORD: 'npg_preview_secret',
    })
  })

  it('honours an explicitly unencrypted local database', () => {
    expect(
      createPreviewDatabaseEnvironment({
        DOSVIT_PREVIEW_DATABASE_URL:
          'postgresql://postgres:postgres@127.0.0.1:54329/postgres?sslmode=disable',
      }),
    ).toMatchObject({
      DOSVIT_POSTGRES_HOST: '127.0.0.1',
      DOSVIT_POSTGRES_PORT: '54329',
      DOSVIT_POSTGRES_SSLMODE: 'disable',
    })
  })

  it('derives role passwords that are unguessable and stable', () => {
    const first = createPreviewDatabaseEnvironment(netlifyDatabase)
    const second = createPreviewDatabaseEnvironment(netlifyDatabase)
    const other = createPreviewDatabaseEnvironment({
      NETLIFY_DB_URL: netlifyDatabase.NETLIFY_DB_URL.replace(
        'npg_preview_secret',
        'npg_other_secret',
      ),
    })
    const derived = [
      'DOSVIT_PLATFORM_PASSWORD',
      'DOSVIT_TEST_TENANT_PASSWORD',
      'DOSVIT_TEST_TENANT_2_PASSWORD',
      'DOSVIT_TEST_TENANT_3_PASSWORD',
      'DOSVIT_LOGTO_DATABASE_PASSWORD',
    ] as const

    for (const name of derived) {
      // The seeder's schema floors role passwords at twelve characters.
      expect(first[name]).toHaveLength(32)
      // The build seeds and the function connects: they must agree.
      expect(second[name]).toBe(first[name])
      // Nothing derivable from this repository alone.
      expect(other[name]).not.toBe(first[name])
    }
    expect(new Set(derived.map((name) => first[name])).size).toBe(
      derived.length,
    )
  })
})

describe('preview runtime environment', () => {
  it('hangs the object and image endpoints off the origin in hand', () => {
    expect(
      createPreviewRuntimeEnvironment(
        netlifyDatabase,
        'https://deploy-preview-42--dosvit.netlify.app/some/page?ignored=1',
      ),
    ).toMatchObject({
      DOSVIT_S3_ENDPOINT: 'https://deploy-preview-42--dosvit.netlify.app/__s3',
      DOSVIT_S3_BUCKET: 'dosvit-preview-images',
      DOSVIT_IMAGOR_PUBLIC_URL:
        'https://deploy-preview-42--dosvit.netlify.app/.netlify/functions/imagor',
      DOSVIT_IMAGOR_UNSAFE: 'false',
    })
  })

  it('signs image URLs, because an unsigned endpoint must be loopback', () => {
    const environment = createPreviewRuntimeEnvironment(
      netlifyDatabase,
      'https://dosvit.netlify.app',
    )

    expect(environment.DOSVIT_IMAGOR_UNSAFE).toBe('false')
    expect(environment.DOSVIT_IMAGOR_SECRET?.length).toBeGreaterThanOrEqual(32)
  })
})
