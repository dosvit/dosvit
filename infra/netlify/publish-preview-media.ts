/*
 * Publishes the seeded originals as static assets of the deploy preview.
 *
 * Locally, stored objects live in versity and Imagor renders variants from
 * them. Netlify hosts neither, but the fixtures are deterministic — every
 * byte of every seeded object is a pure function of the row that describes it
 * — so the build can regenerate them and lay them out at exactly the path the
 * API's presigned URLs address. The preview then serves originals as ordinary
 * static files: `HEAD` for `exists`, `GET` for a download, both for free.
 *
 * Two honest limitations follow, and they are limitations of the preview
 * rather than of the site: an original is served at its stored size because
 * nothing here resizes, and a download arrives under its object key because a
 * static asset cannot honour `response-content-disposition`.
 *
 * Run under Bun, from the repository root, after the database is seeded.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { testMunicipalities } from '@dosvit/database/test-municipality-fleet'
import {
  createDeterministicTestObjectBody,
  deterministicTestObjectSha256,
} from '@dosvit/stored-objects/test-fixture-content'
import { Client } from 'pg'

import {
  createPreviewDatabaseEnvironment,
  previewObjectRoot,
} from './preview-environment'

type StoredObjectRow = {
  readonly id: string
  readonly media_type: string
  readonly object_key: string
  readonly original_name: string
  readonly owner_feature: string
  readonly sha256: string
  readonly size_bytes: string
  readonly state: 'deleted' | 'pending' | 'ready' | 'retired'
}

const publishRoot = resolve(
  process.argv[2] ?? 'apps/public-web/dist',
  previewObjectRoot,
)

const environment = {
  ...process.env,
  ...createPreviewDatabaseEnvironment(process.env),
}
const config = loadLocalDatabaseConfig(environment)

let published = 0
let skipped = 0

for (const [index, municipality] of testMunicipalities.entries()) {
  const identity = config.testTenants[index]
  if (!identity) {
    throw new Error(
      `Missing preview database for fictional municipality ${municipality.key}`,
    )
  }

  const client = new Client({
    connectionString: buildDatabaseUrl(config, identity),
    application_name: 'dosvit-preview-media-publisher',
    connectionTimeoutMillis: 10_000,
  })
  await client.connect()
  try {
    const rows = await client.query<StoredObjectRow>(`
      select
        id::text,
        object_key,
        original_name,
        media_type,
        owner_feature,
        sha256,
        size_bytes::text,
        state
      from stored_objects
      order by owner_feature, id
    `)

    for (const row of rows.rows) {
      // An object that was never uploaded, or was deleted, has no bytes to
      // serve; the seeded database records those states on purpose.
      if (row.state === 'pending' || row.state === 'deleted') {
        skipped += 1
        continue
      }

      const sizeBytes = Number(row.size_bytes)
      if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) {
        throw new Error(`Invalid fixture object size for ${row.id}`)
      }

      const fixture = {
        objectId: row.id,
        ownerFeature: row.owner_feature,
        originalName: row.original_name,
        mediaType: row.media_type,
        sizeBytes,
      }
      /*
       * The same check the local storage seeder makes. If the row and the
       * bytes disagree the fixtures have drifted, and publishing them would
       * put a file on the preview that no `sha256` in the database matches.
       */
      if (deterministicTestObjectSha256(fixture) !== row.sha256) {
        throw new Error(
          `Fixture metadata for ${row.object_key} does not match its deterministic test bytes`,
        )
      }

      const destination = join(publishRoot, row.object_key)
      await mkdir(dirname(destination), { recursive: true })
      await writeFile(destination, createDeterministicTestObjectBody(fixture))
      published += 1
    }
  } finally {
    await client.end()
  }
}

console.info(
  `Published ${published} seeded originals under ${previewObjectRoot} (${skipped} unstored objects skipped).`,
)
