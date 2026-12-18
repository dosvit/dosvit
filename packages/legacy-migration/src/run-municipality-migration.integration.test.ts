import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '@dosvit/database/local-config'
import { Client } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import manifest from '../fixtures/test-hromada/fixture-content.migration.json'
import sourceRecords from '../fixtures/test-hromada/fixture-content.raw.json'
import { checksumJson } from './canonical-json'
import { createPostgresFixtureMigrationTarget } from './postgres-fixture-migration-target'
import { runMunicipalityMigration } from './run-municipality-migration'

const databaseConfig = loadLocalDatabaseConfig()
const client = new Client({
  connectionString: buildDatabaseUrl(databaseConfig, {
    ...databaseConfig.admin,
    database: databaseConfig.testTenant.database,
  }),
  application_name: 'dosvit-legacy-migration-integration-test',
  connectionTimeoutMillis: 5_000,
})
const fixtureTarget = createPostgresFixtureMigrationTarget(client, 2)

beforeAll(async () => {
  await client.connect()
  await fixtureTarget.initialize()
})

afterAll(async () => {
  await client.end()
})

beforeEach(async () => {
  await fixtureTarget.reset()
})

describe('PostgreSQL-backed municipality migration', () => {
  it('resumes after a committed batch without replaying target writes', async () => {
    const observedCursors: (string | null)[] = []
    const run = () =>
      runMunicipalityMigration({
        manifest,
        extractor: {
          extractPage: async ({ afterCursor, limit }) => {
            observedCursors.push(afterCursor)
            const offset =
              afterCursor === null
                ? 0
                : sourceRecords.findIndex(({ id }) => id === afterCursor) + 1
            const records = sourceRecords.slice(offset, offset + limit)
            return {
              records,
              nextCursor:
                offset + records.length < sourceRecords.length
                  ? (records.at(-1)?.id ?? null)
                  : null,
              sourceChecksum: checksumJson(records),
            }
          },
        },
        transformer: {
          transformPage: async ({ sourceRecords: page }) =>
            page.map((record) => ({
              identity: {
                entityType: 'fixture-content',
                legacyId: record.id,
              },
              value: { title: record.title },
            })),
        },
        target: fixtureTarget.target,
        reconciler: fixtureTarget.reconciler,
      })

    const failed = await run()
    expect(failed).toMatchObject({
      status: 'failed',
      failure: { code: 'INJECTED_AFTER_COMMIT' },
    })
    await expect(fixtureTarget.readWriteCounts()).resolves.toEqual([])
    await expect(fixtureTarget.readStagedRecordCount()).resolves.toBe(4)

    const resumed = await run()
    expect(resumed).toMatchObject({
      status: 'completed',
      evidence: {
        extractedRecordCount: 5,
        loadedRecordCount: 5,
      },
      reconciliation: { verdict: 'matched' },
    })
    expect(observedCursors).toEqual([null, 'legacy-002', 'legacy-004'])

    const repeated = await run()
    expect(repeated.status).toBe('completed')
    expect(fixtureTarget.getCommitCount()).toBe(3)
    await expect(fixtureTarget.readWriteCounts()).resolves.toEqual([
      1, 1, 1, 1, 1,
    ])
    await expect(fixtureTarget.readStagedRecordCount()).resolves.toBe(0)
  })

  it('keeps the prior live projection intact when reconciliation fails and retries ready staging', async () => {
    fixtureTarget.setFailAfterCommit(null)
    const priorTargetId = '00000000-0000-4000-8000-000000000001'
    await fixtureTarget.seedLiveRecord({
      targetId: priorTargetId,
      mappingKey: 'prior-final',
      title: 'Prior live projection',
    })
    const observedCursors: (string | null)[] = []
    const run = () =>
      runMunicipalityMigration({
        manifest,
        extractor: {
          extractPage: async ({ afterCursor, limit }) => {
            observedCursors.push(afterCursor)
            const offset =
              afterCursor === null
                ? 0
                : sourceRecords.findIndex(({ id }) => id === afterCursor) + 1
            const records = sourceRecords.slice(offset, offset + limit)
            return {
              records,
              nextCursor:
                offset + records.length < sourceRecords.length
                  ? (records.at(-1)?.id ?? null)
                  : null,
              sourceChecksum: checksumJson(records),
            }
          },
        },
        transformer: {
          transformPage: async ({ sourceRecords: page }) =>
            page.map((record) => ({
              identity: {
                entityType: 'fixture-content',
                legacyId: record.id,
              },
              value: { title: record.title },
            })),
        },
        target: fixtureTarget.target,
        reconciler: fixtureTarget.reconciler,
      })

    const mismatched = await run()
    expect(mismatched).toMatchObject({
      status: 'failed',
      failure: {
        phase: 'reconciliation',
        code: 'RECONCILIATION_MISMATCH',
      },
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'mismatched' },
    })
    await expect(
      fixtureTarget.target.checkpoints.read(mismatched.scope),
    ).resolves.toMatchObject({ status: 'ready', revision: 3 })
    await expect(fixtureTarget.readLiveTitles()).resolves.toEqual([
      'Prior live projection',
    ])
    await expect(fixtureTarget.readStagedRecordCount()).resolves.toBe(5)

    await fixtureTarget.deleteLiveRecord(priorTargetId)
    const resumed = await run()
    expect(resumed).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(observedCursors).toEqual([null, 'legacy-002', 'legacy-004'])
    expect(fixtureTarget.getReconciliationCount()).toBe(2)
    await expect(fixtureTarget.readStagedRecordCount()).resolves.toBe(0)

    const repeated = await run()
    expect(repeated.status).toBe('completed')
    expect(fixtureTarget.getReconciliationCount()).toBe(3)
    await expect(fixtureTarget.readWriteCounts()).resolves.toEqual([
      1, 1, 1, 1, 1,
    ])
  })
})
