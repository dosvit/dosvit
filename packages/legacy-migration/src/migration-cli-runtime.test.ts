import { describe, expect, it } from 'vitest'
import {
  createMigrationCliDiagnosticSink,
  migrationCliFailureSummary,
  serializeMigrationCliDiagnostic,
} from './migration-cli-runtime'
import type {
  MigrationDiagnostic,
  MigrationDiagnosticDetails,
  MigrationDiagnosticEvent,
} from './migration-diagnostics'
import type { MigrationFailure } from './migration-model'

const diagnostic = <Event extends MigrationDiagnosticEvent>(
  event: Event,
  details: MigrationDiagnosticDetails[Event],
): MigrationDiagnostic<Event> => ({
  timestamp: '2026-08-01T12:00:00.000Z',
  runId: 'run-0001',
  scopeId: 'scope-0001',
  municipalityKey: 'fictional-municipality',
  featureKey: 'fictional-feature',
  event,
  details,
})

describe('migration CLI operational reporting', () => {
  it('projects every diagnostic event to one PII-safe JSON record', () => {
    const privateMarker = 'private.resident@example.test'
    const samples: readonly MigrationDiagnostic[] = [
      diagnostic('run.started', { mode: 'dry-run' }),
      diagnostic('checkpoint.loaded', { revision: 2, status: 'running' }),
      diagnostic('extract.completed', {
        recordCount: 12,
        hasNextPage: true,
      }),
      diagnostic('transform.completed', {
        sourceRecordCount: 12,
        targetRecordCount: 11,
      }),
      diagnostic('load.completed', {
        inserted: 8,
        updated: 2,
        unchanged: 1,
      }),
      diagnostic('checkpoint.saved', {
        revision: 3,
        status: 'completed',
      }),
      diagnostic('reconciliation.completed', {
        verdict: 'matched',
        comparisons: [
          {
            name: 'record-count',
            expected: 11,
            actual: 11,
            matches: true,
            privateMarker,
          } as never,
        ],
      }),
      diagnostic('run.completed', { status: 'dry-run' }),
      diagnostic('run.failed', {
        phase: 'load',
        code: 'FICTIONAL_LOAD_FAILURE',
        message: 'Migration load phase failed safely',
      }),
    ]

    for (const sample of samples) {
      const serialized = serializeMigrationCliDiagnostic({
        ...sample,
        privateMarker,
        details: { ...sample.details, privateMarker },
      } as unknown as MigrationDiagnostic)
      const parsed = JSON.parse(serialized) as Record<string, unknown>

      expect(parsed).toMatchObject({
        type: 'migration-diagnostic',
        event: sample.event,
      })
      expect(Object.keys(parsed).sort()).toEqual(
        [
          'details',
          'event',
          'featureKey',
          'municipalityKey',
          'runId',
          'scopeId',
          'timestamp',
          'type',
        ].sort(),
      )
      expect(serialized).not.toContain(privateMarker)
      expect(serialized).not.toContain('\n')
    }
  })

  it('writes newline-delimited diagnostics to the supplied stderr boundary', async () => {
    const writes: string[] = []
    const sink = createMigrationCliDiagnosticSink((ndjson) => {
      writes.push(ndjson)
    })

    await sink(diagnostic('run.started', { mode: 'apply' }))
    await sink(diagnostic('run.completed', { status: 'completed' }))

    expect(writes).toHaveLength(2)
    expect(writes.every((write) => write.endsWith('\n'))).toBe(true)
    expect(
      writes.map(
        (write) =>
          (JSON.parse(write.trim()) as { readonly event: string }).event,
      ),
    ).toEqual(['run.started', 'run.completed'])
  })

  it('projects only the intentionally safe failure fields for stdout', () => {
    const privateMarker = 'private.resident@example.test'
    const failure = {
      phase: 'reconciliation',
      code: 'RECONCILIATION_MISMATCH',
      message: 'Migration reconciliation did not match the target',
      sourceRecord: { email: privateMarker },
    } as MigrationFailure

    const summary = migrationCliFailureSummary(failure)

    expect(summary).toEqual({
      phase: 'reconciliation',
      code: 'RECONCILIATION_MISMATCH',
      message: 'Migration reconciliation did not match the target',
    })
    expect(JSON.stringify(summary)).not.toContain(privateMarker)
    expect(migrationCliFailureSummary(null)).toBeNull()
  })
})
