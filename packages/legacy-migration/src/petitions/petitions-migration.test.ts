import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  createFictionalPetitionsObjectTransfer,
  fictionalPetitionsObjectBytes,
} from '../../fixtures/petitions/fictional-object-transfer'
import type { MigrationDiagnostic } from '../migration-diagnostics'
import { MigrationOperationalError } from '../migration-error'
import { createDeterministicTargetId } from '../migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
  parseMigrationManifest,
} from '../migration-manifest'
import type {
  MigrationCheckpoint,
  MigrationRecord,
  MunicipalityMigrationTarget,
} from '../migration-model'
import {
  parsePetitionsTransformDecisionsJson,
  type VerifiedPetitionsTransformDecisions,
} from './petitions-decisions'
import {
  type PetitionsApplyRuntime,
  runPetitionsMigration,
} from './petitions-migration'
import type { PetitionsMigrationValue } from './petitions-model'
import type { PetitionsObjectTransfer } from './petitions-object-transfer'
import {
  type PetitionsSourceExport,
  parsePetitionsSourceExport,
  parsePetitionsSourceExportJson,
  petitionsSchemaFingerprints,
} from './petitions-source'
import { selectPetitionsSourceAdapter } from './petitions-version'

const readFixture = (name: string): string =>
  readFileSync(
    new URL(`../../fixtures/petitions/${name}`, import.meta.url),
    'utf8',
  )

const beta9Raw = readFixture('fictional-beta9.export.json')
const beta11Raw = readFixture('fictional-beta11.export.json')
const beta9 = parsePetitionsSourceExportJson(beta9Raw)
const beta11 = parsePetitionsSourceExportJson(beta11Raw)
const beta9Decisions = parsePetitionsTransformDecisionsJson(
  readFixture('fictional-beta9.decisions.json'),
)
const beta11Decisions = parsePetitionsTransformDecisionsJson(
  readFixture('fictional-beta11.decisions.json'),
)
const beta9Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta9.migration.json')),
)
const beta11Manifest = parseMigrationManifest(
  JSON.parse(readFixture('fictional-beta11.migration.json')),
)

type MemoryRuntimeState = {
  commitCalls: number
  redirectCalls: number
  municipalityAssertions: number
  failAfterNextCommit: boolean
  checkpoint: MigrationCheckpoint | null
  readonly records: Map<string, MigrationRecord<PetitionsMigrationValue>>
  readonly writeCounts: Map<string, number>
}

const createMemoryRuntime = (
  manifest: MigrationManifest,
  committedObjectIds: Set<string>,
): {
  readonly runtime: PetitionsApplyRuntime
  readonly state: MemoryRuntimeState
} => {
  const state: MemoryRuntimeState = {
    commitCalls: 0,
    redirectCalls: 0,
    municipalityAssertions: 0,
    failAfterNextCommit: false,
    checkpoint: null,
    records: new Map(),
    writeCounts: new Map(),
  }
  const target: MunicipalityMigrationTarget<PetitionsMigrationValue> = {
    checkpoints: {
      read: async () =>
        state.checkpoint ? structuredClone(state.checkpoint) : null,
    },
    loader: {
      commitBatch: async ({ expectedRevision, nextCheckpoint, records }) => {
        const revision = state.checkpoint?.revision ?? 0
        if (revision !== expectedRevision) {
          throw new MigrationOperationalError(
            'MEMORY_REVISION_CONFLICT',
            'Fictional target checkpoint revision changed',
          )
        }
        let inserted = 0
        let updated = 0
        let unchanged = 0
        for (const record of records) {
          const previous = state.records.get(record.mappingKey)
          if (!previous) {
            inserted += 1
          } else if (JSON.stringify(previous) === JSON.stringify(record)) {
            unchanged += 1
          } else {
            updated += 1
          }
          state.records.set(record.mappingKey, structuredClone(record))
          state.writeCounts.set(
            record.mappingKey,
            (state.writeCounts.get(record.mappingKey) ?? 0) + 1,
          )
          if (record.value.kind === 'stored-object') {
            committedObjectIds.add(record.targetId)
          }
        }
        state.checkpoint = structuredClone(nextCheckpoint)
        state.commitCalls += 1
        if (state.failAfterNextCommit) {
          state.failAfterNextCommit = false
          throw new Error('fictional failure after atomic commit')
        }
        return { inserted, updated, unchanged }
      },
    },
    promoter: {
      promote: async ({ expectedRevision, readyCheckpoint, reconcile }) => {
        const reconciliation = await reconcile()
        const load = {
          inserted: 0,
          updated: 0,
          unchanged: readyCheckpoint.loadedRecordCount,
        }
        if (reconciliation.verdict !== 'matched') {
          return {
            load: { inserted: 0, updated: 0, unchanged: 0 },
            reconciliation,
            checkpoint: null,
          }
        }
        const completedCheckpoint: MigrationCheckpoint = {
          ...readyCheckpoint,
          revision: expectedRevision + 1,
          status: 'completed',
        }
        state.checkpoint = structuredClone(completedCheckpoint)
        return { load, reconciliation, checkpoint: completedCheckpoint }
      },
    },
    staging: {
      stageBatch: (input) => target.loader.commitBatch(input),
      reset: async () => {
        state.checkpoint = null
        state.records.clear()
      },
    },
  }
  return {
    runtime: {
      assertMunicipality: async ({ municipalityId }) => {
        state.municipalityAssertions += 1
        if (municipalityId !== manifest.municipalityId) {
          throw new Error('wrong municipality')
        }
      },
      target,
      inspector: {
        readSnapshot: async () => ({
          records: [...state.records.values()].map((record) =>
            structuredClone(record),
          ),
        }),
      },
      platformLegacyRedirectWriter: async (redirects) => {
        const firstWrite = state.redirectCalls === 0
        state.redirectCalls += 1
        return {
          inserted: firstWrite ? redirects.length : 0,
          updated: 0,
          unchanged: firstWrite ? 0 : redirects.length,
        }
      },
    },
    state,
  }
}

describe('Petitions legacy migration', () => {
  it('dry-runs the complete beta.9 graph and verifies every connected object', async () => {
    const fixture = createFictionalPetitionsObjectTransfer()
    const output = await runPetitionsMigration({
      mode: 'dry-run',
      source: beta9,
      decisions: beta9Decisions,
      manifest: beta9Manifest,
      objectTransfer: fixture.transfer,
    })

    expect(output.result).toMatchObject({
      status: 'dry-run',
      reconciliation: { verdict: 'preview' },
    })
    expect(output.blockers).toEqual([])
    expect(output.plan).toMatchObject({
      sourceVersion: '0.1.1-beta.9',
      sourceAdapter: 'prisma-0.1.1-beta.9',
      featureEnabled: true,
      counts: {
        settings: 1,
        state: 1,
        help: 1,
        category: 1,
        'reception-point': 1,
        'reception-schedule': 1,
        'reception-contact': 2,
        'stored-object': 2,
        petition: 1,
        file: 2,
        vote: 0,
        'lifecycle-event': 1,
      },
    })
    expect(output.objectTransfer).toMatchObject({
      verified: 2,
      copied: 0,
      unchanged: 0,
    })
    const sourcePetition = beta9.source.records.petitions[0]
    if (!sourcePetition) throw new Error('Missing fictional source Petition')
    expect(output.plan.legacyRedirects).toEqual([
      {
        id: createDeterministicTargetId(beta9Manifest, {
          entityType: 'platform-legacy-redirect',
          legacyId: `Petition:${sourcePetition.id}`,
        }),
        municipalityId: beta9Manifest.municipalityId,
        featureKey: 'petitions',
        fromPath: `/petitions/show/${sourcePetition.id}`,
        toPath: `/petitions/show/${createDeterministicTargetId(beta9Manifest, {
          entityType: 'petition',
          legacyId: sourcePetition.id,
        })}`,
        createdAt: sourcePetition.createdAt,
        updatedAt: sourcePetition.updatedAt,
      },
    ])
    expect(output.legacyRedirects).toEqual({
      inserted: 0,
      updated: 0,
      unchanged: 0,
    })
    expect(fixture.calls.copies).toBe(0)
  })

  it('dry-runs beta.11 without enabling it and keeps reviewed duplicate Vote semantics', async () => {
    const fixture = createFictionalPetitionsObjectTransfer()
    const output = await runPetitionsMigration({
      mode: 'dry-run',
      source: beta11,
      decisions: beta11Decisions,
      manifest: beta11Manifest,
      objectTransfer: fixture.transfer,
    })

    expect(output.blockers).toEqual([])
    expect(output.plan).toMatchObject({
      sourceVersion: '0.1.1-beta.11',
      sourceAdapter: 'prisma-0.1.1-beta.11',
      featureEnabled: false,
      counts: { petition: 1, vote: 1, 'lifecycle-event': 4 },
    })
    const vote = output.plan.records.find(({ value }) => value.kind === 'vote')
    expect(vote?.identity.legacyId).toBe('vote-beta11-retained')
    expect(output.plan.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'warning',
          code: 'duplicate-vote',
        }),
      ]),
    )
  })

  it('selects only exact beta.9 and beta.11 adapters and pins audit formats', () => {
    expect(selectPetitionsSourceAdapter('0.1.1-beta.9')).toEqual({
      adapter: 'prisma-0.1.1-beta.9',
      auditSnapshotFormat: 'basic',
    })
    expect(selectPetitionsSourceAdapter('0.1.1-beta.11')).toEqual({
      adapter: 'prisma-0.1.1-beta.11',
      auditSnapshotFormat: 'file-snapshot',
    })
    expect(petitionsSchemaFingerprints['0.1.1-beta.9']).toBe(
      petitionsSchemaFingerprints['0.1.1-beta.11'],
    )
    expect(() => selectPetitionsSourceAdapter('0.1.1-beta.10')).toThrow(
      expect.objectContaining({ code: 'PETITIONS_SOURCE_VERSION_UNKNOWN' }),
    )
    expect(() => selectPetitionsSourceAdapter('1.0.0')).toThrow(
      expect.objectContaining({ code: 'PETITIONS_SOURCE_VERSION_UNKNOWN' }),
    )
  })

  it('rejects schema, table, audit, count, records, objects, and strict-shape drift', () => {
    const schema = JSON.parse(beta9Raw) as PetitionsSourceExport
    schema.manifest.schemaFingerprint = 'a'.repeat(64)
    expect(() => parsePetitionsSourceExport(schema)).toThrow(
      expect.objectContaining({
        code: 'PETITIONS_SCHEMA_FINGERPRINT_MISMATCH',
      }),
    )

    const tables = JSON.parse(beta9Raw) as PetitionsSourceExport
    tables.manifest.tableNames = tables.manifest.tableNames.slice(1)
    expect(() => parsePetitionsSourceExport(tables)).toThrow(
      expect.objectContaining({
        code: 'PETITIONS_SCHEMA_TABLE_INVENTORY_MISMATCH',
      }),
    )

    const audit = JSON.parse(beta9Raw) as PetitionsSourceExport
    audit.manifest.auditSnapshotFormat = 'file-snapshot'
    expect(() => parsePetitionsSourceExport(audit)).toThrow(
      expect.objectContaining({ code: 'PETITIONS_AUDIT_FORMAT_MISMATCH' }),
    )

    const counts = JSON.parse(beta9Raw) as PetitionsSourceExport
    counts.manifest.sourceCounts.Petition += 1
    expect(() => parsePetitionsSourceExport(counts)).toThrow(
      expect.objectContaining({ code: 'PETITIONS_SOURCE_COUNT_MISMATCH' }),
    )

    const records = JSON.parse(beta9Raw) as PetitionsSourceExport
    const petition = records.records.petitions[0]
    if (!petition) {
      throw new Error('Fictional beta.9 export has no Petition')
    }
    records.records.petitions[0] = { ...petition, no: 999 }
    expect(() => parsePetitionsSourceExport(records)).toThrow(
      expect.objectContaining({ code: 'PETITIONS_RECORDS_CHECKSUM_MISMATCH' }),
    )

    const objects = JSON.parse(beta9Raw) as PetitionsSourceExport
    objects.manifest.objectsChecksum = 'b'.repeat(64)
    expect(() => parsePetitionsSourceExport(objects)).toThrow(
      expect.objectContaining({ code: 'PETITIONS_OBJECTS_CHECKSUM_MISMATCH' }),
    )

    const strict = JSON.parse(beta9Raw) as PetitionsSourceExport & {
      privateNote?: string
    }
    strict.privateNote = 'must-never-appear@example.test'
    expect(() => parsePetitionsSourceExport(strict)).toThrow(
      expect.objectContaining({ code: 'PETITIONS_EXPORT_SHAPE_INVALID' }),
    )
  })

  it('binds stable target IDs to municipality, source database, and exact version', () => {
    const identity = { entityType: 'petition', legacyId: 'legacy-one' }
    const stable = createDeterministicTargetId(beta9Manifest, identity)
    expect(createDeterministicTargetId(beta9Manifest, identity)).toBe(stable)
    expect(
      createDeterministicTargetId(
        { ...beta9Manifest, municipalityId: beta11Manifest.municipalityId },
        identity,
      ),
    ).not.toBe(stable)
    expect(
      createDeterministicTargetId(
        {
          ...beta9Manifest,
          source: { ...beta9Manifest.source, database: 'another_database' },
        },
        identity,
      ),
    ).not.toBe(stable)
    expect(
      createDeterministicTargetId(
        {
          ...beta9Manifest,
          source: { ...beta9Manifest.source, version: '0.1.1-beta.11' },
        },
        identity,
      ),
    ).not.toBe(stable)
  })

  it('blocks abandoned v1 residue before runtime or object access', async () => {
    const changed = structuredClone(beta9)
    changed.source.manifest.abandonedPrefixedTables = ['___Petition']
    const fixture = createFictionalPetitionsObjectTransfer()
    const memory = createMemoryRuntime(
      beta9Manifest,
      fixture.committedObjectIds,
    )
    let sourceReads = 0
    const objectTransfer: PetitionsObjectTransfer = {
      reader: {
        read: async (source) => {
          sourceReads += 1
          return fixture.transfer.reader.read(source)
        },
      },
      copier: fixture.transfer.copier,
    }

    await expect(
      runPetitionsMigration({
        mode: 'apply',
        source: changed,
        decisions: beta9Decisions,
        manifest: beta9Manifest,
        runtime: memory.runtime,
        objectTransfer,
      }),
    ).rejects.toMatchObject({ code: 'PETITIONS_UNRESOLVED_BLOCKERS' })
    expect(memory.state.municipalityAssertions).toBe(0)
    expect(memory.state.commitCalls).toBe(0)
    expect(sourceReads).toBe(0)
    expect(fixture.calls.copies).toBe(0)
  })

  it('verifies all source bytes before the first target write', async () => {
    const fixture = createFictionalPetitionsObjectTransfer()
    const memory = createMemoryRuntime(
      beta9Manifest,
      fixture.committedObjectIds,
    )
    const wrongTransfer: PetitionsObjectTransfer = {
      reader: {
        read: async (source) => {
          const key = `${source.storageArea}/${source.objectKey}`
          if (key.endsWith('document.pdf')) {
            return new TextEncoder().encode('wrong private-looking bytes')
          }
          return fictionalPetitionsObjectBytes.get(key) ?? null
        },
      },
      copier: fixture.transfer.copier,
    }

    await expect(
      runPetitionsMigration({
        mode: 'apply',
        source: beta9,
        decisions: beta9Decisions,
        manifest: beta9Manifest,
        runtime: memory.runtime,
        objectTransfer: wrongTransfer,
      }),
    ).rejects.toMatchObject({ code: 'PETITIONS_SOURCE_OBJECT_MISMATCH' })
    expect(memory.state.commitCalls).toBe(0)
    expect(fixture.calls.copies).toBe(0)
  })

  it('resumes after an atomic post-commit failure, reconciles, then no-ops', async () => {
    const fixture = createFictionalPetitionsObjectTransfer()
    const memory = createMemoryRuntime(
      beta9Manifest,
      fixture.committedObjectIds,
    )
    memory.state.failAfterNextCommit = true

    const first = await runPetitionsMigration({
      mode: 'apply',
      source: beta9,
      decisions: beta9Decisions,
      manifest: beta9Manifest,
      runtime: memory.runtime,
      objectTransfer: fixture.transfer,
    })
    expect(first.result).toMatchObject({
      status: 'failed',
      failure: { phase: 'load', code: 'UNEXPECTED_FAILURE' },
    })
    expect(memory.state.redirectCalls).toBe(0)
    expect(memory.state.checkpoint).toMatchObject({
      revision: 1,
      cursor: '3',
      status: 'running',
    })

    const resumed = await runPetitionsMigration({
      mode: 'apply',
      source: beta9,
      decisions: beta9Decisions,
      manifest: beta9Manifest,
      runtime: memory.runtime,
      objectTransfer: fixture.transfer,
    })
    expect(resumed.result).toMatchObject({
      status: 'completed',
      reconciliation: { verdict: 'matched' },
    })
    expect(resumed.legacyRedirects).toEqual({
      inserted: 1,
      updated: 0,
      unchanged: 0,
    })
    expect(memory.state.records.size).toBe(resumed.plan.records.length)
    expect([...memory.state.writeCounts.values()]).toEqual(
      expect.arrayContaining([1]),
    )
    expect(
      [...memory.state.writeCounts.values()].every((count) => count === 1),
    ).toBe(true)
    const commitsAfterResume = memory.state.commitCalls
    const copiesAfterResume = fixture.calls.copies

    const noOp = await runPetitionsMigration({
      mode: 'apply',
      source: beta9,
      decisions: beta9Decisions,
      manifest: beta9Manifest,
      runtime: memory.runtime,
      objectTransfer: fixture.transfer,
    })
    expect(noOp.result).toMatchObject({
      status: 'completed',
      load: { inserted: 0, updated: 0, unchanged: 0 },
      reconciliation: { verdict: 'matched' },
    })
    expect(noOp.legacyRedirects).toEqual({
      inserted: 0,
      updated: 0,
      unchanged: 1,
    })
    expect(memory.state.commitCalls).toBe(commitsAfterResume)
    expect(fixture.calls.copies).toBe(copiesAfterResume)
  })

  it('rejects decision checksum drift against a completed checkpoint', async () => {
    const fixture = createFictionalPetitionsObjectTransfer()
    const memory = createMemoryRuntime(
      beta9Manifest,
      fixture.committedObjectIds,
    )
    const completed = await runPetitionsMigration({
      mode: 'apply',
      source: beta9,
      decisions: beta9Decisions,
      manifest: beta9Manifest,
      runtime: memory.runtime,
      objectTransfer: fixture.transfer,
    })
    expect(completed.result.status).toBe('completed')
    const commits = memory.state.commitCalls
    const changedDecisions: VerifiedPetitionsTransformDecisions = {
      ...beta9Decisions,
      consent: {
        ...beta9Decisions.consent,
        version: 'fictional-beta9-consent-v2',
      },
    }

    await expect(
      runPetitionsMigration({
        mode: 'apply',
        source: beta9,
        decisions: changedDecisions,
        manifest: beta9Manifest,
        runtime: memory.runtime,
        objectTransfer: fixture.transfer,
      }),
    ).rejects.toMatchObject({ code: 'MANIFEST_CHECKSUM_MISMATCH' })
    expect(memory.state.commitCalls).toBe(commits)
  })

  it('fails reconciliation when the target snapshot omits a committed row', async () => {
    const fixture = createFictionalPetitionsObjectTransfer()
    const memory = createMemoryRuntime(
      beta11Manifest,
      fixture.committedObjectIds,
    )
    const inspector = memory.runtime.inspector
    const runtime: PetitionsApplyRuntime = {
      ...memory.runtime,
      inspector: {
        readSnapshot: async (scope) => {
          const snapshot = await inspector.readSnapshot(scope)
          return { records: snapshot.records.slice(1) }
        },
      },
    }
    const output = await runPetitionsMigration({
      mode: 'apply',
      source: beta11,
      decisions: beta11Decisions,
      manifest: beta11Manifest,
      runtime,
      objectTransfer: fixture.transfer,
    })
    expect(output.result).toMatchObject({
      status: 'failed',
      failure: {
        phase: 'reconciliation',
        code: 'RECONCILIATION_MISMATCH',
      },
      reconciliation: { verdict: 'mismatched' },
    })
  })

  it('rejects an inexact platform legacy redirect result', async () => {
    const fixture = createFictionalPetitionsObjectTransfer()
    const memory = createMemoryRuntime(
      beta11Manifest,
      fixture.committedObjectIds,
    )
    await expect(
      runPetitionsMigration({
        mode: 'apply',
        source: beta11,
        decisions: beta11Decisions,
        manifest: beta11Manifest,
        runtime: {
          ...memory.runtime,
          platformLegacyRedirectWriter: async () => ({
            inserted: 0,
            updated: 0,
            unchanged: 0,
          }),
        },
        objectTransfer: fixture.transfer,
      }),
    ).rejects.toMatchObject({
      code: 'PETITIONS_LEGACY_REDIRECT_RECONCILIATION_FAILED',
    })
  })

  it('keeps personal fields and malformed source content out of diagnostics', async () => {
    const diagnostics: MigrationDiagnostic[] = []
    const fixture = createFictionalPetitionsObjectTransfer()
    await runPetitionsMigration({
      mode: 'dry-run',
      source: beta9,
      decisions: beta9Decisions,
      manifest: beta9Manifest,
      objectTransfer: fixture.transfer,
      diagnostics: (diagnostic) => {
        diagnostics.push(diagnostic)
      },
    })
    const serialized = JSON.stringify(diagnostics)
    for (const personalValue of [
      'Fictional Beta Nine Author',
      'author.beta9@fictional.test',
      '+380000000001',
      'Вигадана петиція beta.9',
    ]) {
      expect(serialized).not.toContain(personalValue)
    }

    const malformed = JSON.parse(beta9Raw) as PetitionsSourceExport & {
      leakedValue?: string
    }
    malformed.leakedValue = 'private-person@fictional.test'
    let error: unknown
    try {
      parsePetitionsSourceExport(malformed)
    } catch (caught) {
      error = caught
    }
    expect(JSON.stringify(error)).not.toContain('private-person@fictional.test')
  })

  it('requires an approved municipality persistence adapter for apply', async () => {
    const fixture = createFictionalPetitionsObjectTransfer()
    await expect(
      runPetitionsMigration({
        mode: 'apply',
        source: beta9,
        decisions: beta9Decisions,
        manifest: beta9Manifest,
        objectTransfer: fixture.transfer,
      }),
    ).rejects.toMatchObject({ code: 'PETITIONS_APPLY_RUNTIME_REQUIRED' })
    expect(fixture.calls.copies).toBe(0)
    expect(createMigrationScope(beta9Manifest).id).toBe(
      '00000000-0000-4000-8000-000000000001/petitions',
    )
  })
})
