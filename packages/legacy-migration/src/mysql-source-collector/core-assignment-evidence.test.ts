import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { checksumJson } from '../canonical-json'
import {
  buildCoreReadinessScope,
  createCoreReadinessInventory,
} from '../core-readiness-inventory'
import { buildCoreShellPlan } from '../core-shell/build-core-shell-plan'
import { parseCoreShellExceptions } from '../core-shell/core-shell-exceptions'
import { createCoreShellManifest } from '../core-shell/core-shell-migration'
import { parseMysqlCoreExport } from '../core-shell/mysql-core-export'
import { createDeterministicTargetId } from '../migration-identity'
import type { JsonValue } from '../migration-model'
import {
  createCoreAssignmentEvidence,
  parseCoreAssignmentEvidence,
  resolveCoreAssignmentEvidence,
} from './core-assignment-evidence'

const rawFixture = readFileSync(
  new URL('../../fixtures/core-shell/fictional-core.sql', import.meta.url),
  'utf8',
)
const source = parseMysqlCoreExport(rawFixture)
const sourceExportChecksum = createHash('sha256')
  .update(rawFixture)
  .digest('hex')
const coreManifest = createCoreShellManifest({
  sourceDatabase: 'private-core-source',
  sourceVersion: 'fixture-v1',
  exportChecksum: sourceExportChecksum,
})
const exceptions = parseCoreShellExceptions({ version: 1, municipalities: {} })
const plan = buildCoreShellPlan(source, exceptions, (identity) =>
  createDeterministicTargetId(coreManifest, identity),
)
const readiness = createCoreReadinessInventory({
  scope: buildCoreReadinessScope({ source, plan, coreManifest }),
  coreManifest,
  reviewedExceptionsChecksum: checksumJson(exceptions as unknown as JsonValue),
})
const databaseScope = {
  municipalityKey: 'fictional-hromada',
  featureKey: 'news',
  sourceDatabase: 'fictional_news_source',
} as const

const first = <Value>(values: readonly Value[]): Value => {
  const value = values[0]
  if (!value) throw new Error('Synthetic fixture must contain one value')
  return value
}

const createEvidence = (overrides?: {
  readonly source?: typeof source
  readonly readiness?: typeof readiness
}) =>
  createCoreAssignmentEvidence({
    source: overrides?.source ?? source,
    sourceExportChecksum,
    readiness: overrides?.readiness ?? readiness,
    coreManifest,
    databaseScopes: [databaseScope],
  })

describe('privacy-safe Core assignment evidence', () => {
  it('binds one exact active Core row without leaking names, domains, or keys', () => {
    const evidence = createEvidence()
    const parsed = parseCoreAssignmentEvidence(
      JSON.parse(JSON.stringify(evidence)) as unknown,
    )

    expect(parsed.assignments).toEqual([
      {
        municipalityId: readiness.municipalities[0]?.municipalityId,
        municipalityKey: 'fictional-hromada',
        featureKey: 'news',
        sourceDatabase: 'fictional_news_source',
        sourceVersion: '1.0.0',
        active: true,
        legacyStatus: 'active',
        legacyAssignmentId: '10000',
        legacyApplicationRegistrationId: '10',
      },
    ])
    expect(parsed.core).toMatchObject({
      exportVersion: 'fixture-v1',
      exportChecksum: sourceExportChecksum,
    })
    expect(parsed.evidenceChecksum).toMatch(/^[a-f0-9]{64}$/u)

    const serialized = JSON.stringify(parsed)
    expect(serialized).not.toContain('fixture-install-secret-never-return')
    expect(serialized).not.toContain('fixture-signing-secret-never-return')
    expect(serialized).not.toContain('Вигадана громада')
    expect(serialized).not.toContain('fictional-hromada.example.test')
  })

  it('rejects a contradictory readiness active state', () => {
    const municipality = first(readiness.municipalities)
    expect(() =>
      createEvidence({
        readiness: {
          ...readiness,
          municipalities: [{ ...municipality, enabledFeatureKeys: [] }],
        },
      }),
    ).toThrowError(
      expect.objectContaining({
        code: 'MYSQL_CORE_ASSIGNMENT_READINESS_CONTRADICTION',
      }),
    )
  })

  it('rejects duplicate authoritative Core rows', () => {
    const active = source.moduleLinks.find(
      ({ legacyId }) => legacyId === '10000',
    )
    if (!active) throw new Error('Synthetic fixture must contain active News')
    expect(() =>
      createEvidence({
        source: {
          ...source,
          moduleLinks: [
            ...source.moduleLinks,
            { ...active, legacyId: '10003' },
          ],
        },
      }),
    ).toThrowError(
      expect.objectContaining({
        code: 'MYSQL_CORE_ASSIGNMENT_AUTHORITATIVE_DUPLICATE',
      }),
    )
  })

  it('rejects stale checksums and duplicate evidence entries', () => {
    const evidence = createEvidence()
    const assignment = first(evidence.assignments)
    expect(() =>
      parseCoreAssignmentEvidence({
        ...evidence,
        assignments: [{ ...assignment, sourceVersion: 'stale-version' }],
      }),
    ).toThrowError(
      expect.objectContaining({
        code: 'MYSQL_CORE_ASSIGNMENT_EVIDENCE_CHECKSUM_MISMATCH',
      }),
    )

    const duplicateUnsigned = {
      format: evidence.format,
      core: evidence.core,
      assignments: [assignment, assignment],
    }
    expect(() =>
      parseCoreAssignmentEvidence({
        ...duplicateUnsigned,
        evidenceChecksum: checksumJson(
          duplicateUnsigned as unknown as JsonValue,
        ),
      }),
    ).toThrowError(
      expect.objectContaining({
        code: 'MYSQL_CORE_ASSIGNMENT_EVIDENCE_DUPLICATE',
      }),
    )
  })

  it.each([
    [
      { municipalityId: '018f7f4d-e5f8-7c7c-9f47-aec4f6aab999' },
      'MYSQL_CORE_ASSIGNMENT_MUNICIPALITY_MISMATCH',
    ],
    [
      { municipalityKey: 'different-hromada' },
      'MYSQL_CORE_ASSIGNMENT_MUNICIPALITY_MISMATCH',
    ],
    [
      { featureKey: 'static-pages' as const },
      'MYSQL_CORE_ASSIGNMENT_FEATURE_MISMATCH',
    ],
    [{ sourceVersion: '2.0.0' }, 'MYSQL_CORE_ASSIGNMENT_VERSION_MISMATCH'],
    [
      { sourceDatabase: 'different_source' },
      'MYSQL_CORE_ASSIGNMENT_DATABASE_MISMATCH',
    ],
  ])(
    'fails closed when collector scope contradicts evidence',
    (override, code) => {
      const evidence = createEvidence()
      const assignment = first(evidence.assignments)
      expect(() =>
        resolveCoreAssignmentEvidence({
          evidence,
          municipalityId: assignment.municipalityId,
          municipalityKey: assignment.municipalityKey,
          featureKey: assignment.featureKey,
          sourceVersion: assignment.sourceVersion,
          sourceDatabase: assignment.sourceDatabase,
          ...override,
        }),
      ).toThrowError(expect.objectContaining({ code }))
    },
  )

  it('rejects a checksummed transition-only assignment', () => {
    const evidence = createEvidence({
      source: {
        ...source,
        moduleLinks: source.moduleLinks
          .filter(({ legacyId }) => legacyId !== '10001')
          .map((link) =>
            link.legacyId === '10000'
              ? { ...link, status: 'installing' as const }
              : link,
          ),
      },
    })
    const assignment = first(evidence.assignments)
    expect(() =>
      resolveCoreAssignmentEvidence({
        evidence,
        municipalityId: assignment.municipalityId,
        municipalityKey: assignment.municipalityKey,
        featureKey: assignment.featureKey,
        sourceVersion: assignment.sourceVersion,
        sourceDatabase: assignment.sourceDatabase,
      }),
    ).toThrowError(
      expect.objectContaining({
        code: 'MYSQL_CORE_ASSIGNMENT_TRANSITION_UNSAFE',
      }),
    )
  })
})
