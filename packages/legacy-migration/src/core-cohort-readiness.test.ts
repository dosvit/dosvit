import { createHash, generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'
import { buildCoreCohortReadinessReport } from './core-cohort-readiness'
import { buildCoreShellPlan } from './core-shell/build-core-shell-plan'
import { parseCoreShellExceptions } from './core-shell/core-shell-exceptions'
import { createCoreShellManifest } from './core-shell/core-shell-migration'
import type { CoreShellPlan } from './core-shell/core-shell-model'
import { parseMysqlCoreExport } from './core-shell/mysql-core-export'
import {
  identityMigrationFeatureKey,
  identityMigrationImporterVersion,
  identityMigrationSourceSystem,
  identityMigrationSourceVersion,
} from './identity/identity-migration-source'
import {
  emptyMigrationCohortAssignments,
  parseMigrationCohortAssignments,
} from './migration-cohort-assignments'
import {
  describeCutoverOwnerSigningKey,
  parseMigrationCutoverPlan,
} from './migration-cutover-plan'
import { createDeterministicTargetId } from './migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
} from './migration-manifest'
import { retainedFeatureSourceVersions } from './migration-source-versions'

const rawFixture = readFileSync(
  new URL('../fixtures/core-shell/fictional-core.sql', import.meta.url),
  'utf8',
)
const source = parseMysqlCoreExport(rawFixture)
const coreManifest = createCoreShellManifest({
  sourceDatabase: 'private-core-source',
  sourceVersion: 'fixture-v1',
  exportChecksum: createHash('sha256').update(rawFixture).digest('hex'),
})
const exceptions = parseCoreShellExceptions(
  JSON.parse(
    readFileSync(
      new URL(
        '../fixtures/core-shell/fictional-core.exceptions.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ),
)
const targetIdFor = (identity: {
  readonly entityType: string
  readonly legacyId: string
}) => createDeterministicTargetId(coreManifest, identity)
const plan = buildCoreShellPlan(source, exceptions, targetIdFor)
const municipality = source.municipalities.find(
  ({ deletedAt }) => deletedAt === null,
)
if (!municipality) {
  throw new Error('Fictional Core fixture has no current municipality')
}
const municipalityId = targetIdFor({
  entityType: 'municipality',
  legacyId: municipality.legacyId,
})
const identityManifest: MigrationManifest = {
  ...coreManifest,
  municipalityId,
  municipalityKey: municipality.key,
  featureKey: identityMigrationFeatureKey,
  importerVersion: identityMigrationImporterVersion,
  source: {
    system: identityMigrationSourceSystem,
    database: 'reviewed-identity-export',
    version: identityMigrationSourceVersion,
    exportChecksum: 'a'.repeat(64),
  },
}
const baseMunicipalityCutoverPlan = {
  version: 1,
  municipalityId,
  municipalityKey: municipality.key,
  strategy: {
    kind: 'short-write-freeze',
    maximumFreezeMinutes: 30,
  },
  owners: {
    execution: 'migration-team',
    approval: 'municipality-owner',
    rollback: 'platform-team',
  },
  ownerSigningKeys: {
    execution: describeCutoverOwnerSigningKey(
      generateKeyPairSync('ed25519').publicKey,
    ),
    approval: describeCutoverOwnerSigningKey(
      generateKeyPairSync('ed25519').publicKey,
    ),
    rollback: describeCutoverOwnerSigningKey(
      generateKeyPairSync('ed25519').publicKey,
    ),
  },
  rollback: {
    pointOfNoReturn: 'target-writes-opened',
    legacyReadOnlyObservationHours: 168,
  },
} as const
const identityCutoverPlan = parseMigrationCutoverPlan({
  ...baseMunicipalityCutoverPlan,
  featureKey: identityMigrationFeatureKey,
  migrationManifestChecksum:
    createMigrationScope(identityManifest).manifestChecksum,
})
const coreCutoverPlan = parseMigrationCutoverPlan({
  ...baseMunicipalityCutoverPlan,
  featureKey: 'core-shell',
  migrationManifestChecksum:
    createMigrationScope(coreManifest).manifestChecksum,
})

describe('Core cohort readiness reporting', () => {
  it('marks a municipality ready only with a cohort and every enabled feature manifest', () => {
    const assignments = parseMigrationCohortAssignments({
      version: 1,
      cohorts: [{ key: 'pilot', municipalityKeys: [municipality.key] }],
    })
    const productionManifest = {
      ...coreManifest,
      municipalityId,
      municipalityKey: municipality.key,
      featureKey: 'news',
      importerVersion: 'news/1',
      source: {
        ...coreManifest.source,
        version: retainedFeatureSourceVersions.news[0],
      },
    }
    const cutoverPlan = parseMigrationCutoverPlan({
      ...baseMunicipalityCutoverPlan,
      featureKey: 'news',
      migrationManifestChecksum:
        createMigrationScope(productionManifest).manifestChecksum,
    })
    const report = buildCoreCohortReadinessReport({
      source,
      plan,
      coreManifest,
      productionManifests: [coreManifest, identityManifest, productionManifest],
      cutoverPlans: [coreCutoverPlan, identityCutoverPlan, cutoverPlan],
      cohortAssignments: assignments,
    })

    expect(report.summary).toMatchObject({
      currentMunicipalityCount: 1,
      assignedMunicipalityCount: 1,
      readyMunicipalityCount: 1,
      productionIdentityManifestCount: 1,
      identityManifestCoveredMunicipalityCount: 1,
      productionIdentityCutoverPlanCount: 1,
      identityCutoverPlanCoveredMunicipalityCount: 1,
      identityReadyMunicipalityCount: 1,
      productionFeatureManifestCount: 1,
      productionCoreCutoverPlanCount: 1,
      productionCutoverPlanCount: 3,
      enabledFeatureAssignmentCount: 1,
      coveredEnabledFeatureAssignmentCount: 1,
      coveredCutoverPlanAssignmentCount: 1,
    })
    expect(report.municipalities[0]).toMatchObject({
      municipalityKey: municipality.key,
      cohortKey: 'pilot',
      status: 'ready',
      identityManifestPresent: true,
      identityCutoverPlanPresent: true,
      identityReady: true,
      blockers: [],
    })
    expect(report.features.map(({ featureKey }) => featureKey)).toEqual([
      'news',
    ])
    const serialized = JSON.stringify(report)
    expect(serialized).not.toContain(identityManifest.source.database)
    expect(serialized).not.toContain(identityManifest.source.exportChecksum)
  })

  it('rejects a production manifest whose source/importer pair is outside the catalog', () => {
    const assignments = parseMigrationCohortAssignments({
      version: 1,
      cohorts: [{ key: 'pilot', municipalityKeys: [municipality.key] }],
    })
    expect(() =>
      buildCoreCohortReadinessReport({
        source,
        plan,
        coreManifest,
        productionManifests: [
          coreManifest,
          {
            ...coreManifest,
            municipalityId: targetIdFor({
              entityType: 'municipality',
              legacyId: municipality.legacyId,
            }),
            municipalityKey: municipality.key,
            featureKey: 'news',
            importerVersion: 'news/999',
            source: {
              ...coreManifest.source,
              version: retainedFeatureSourceVersions.news[0],
            },
          },
        ],
        cutoverPlans: [],
        cohortAssignments: assignments,
      }),
    ).toThrow(/requires importer version news\/1/)
  })

  it('reports only source-safe blocker codes when cohort evidence is absent', () => {
    const blockedPlan: CoreShellPlan = {
      ...plan,
      issues: [
        {
          code: 'invalid-domain',
          municipalityLegacyId: municipality.legacyId,
          sourceRecordLegacyId: 'private-source-record-id',
        },
      ],
    }
    const report = buildCoreCohortReadinessReport({
      source,
      plan: blockedPlan,
      coreManifest,
      productionManifests: [coreManifest],
      cutoverPlans: [],
      cohortAssignments: emptyMigrationCohortAssignments,
    })

    expect(report.municipalities[0]).toMatchObject({
      status: 'blocked',
      blockers: [
        'cohort-unassigned',
        'core-source-decisions-unresolved',
        'core-shell-cutover-plan-missing',
        'identity-source-manifest-missing',
        'identity-cutover-plan-missing',
        'enabled-feature-source-manifests-missing',
        'enabled-feature-cutover-plans-missing',
      ],
      unresolvedCoreDecisionCodes: ['invalid-domain'],
    })
    const serialized = JSON.stringify(report)
    expect(serialized).not.toContain(municipality.legacyId)
    expect(serialized).not.toContain('private-source-record-id')
    expect(serialized).not.toContain('private-core-source')
    expect(serialized).not.toContain(municipality.name)
    expect(serialized).not.toContain(municipality.domains[0] ?? 'no-domain')
  })

  it('requires identity evidence even when a municipality has zero enabled features', () => {
    const assignments = parseMigrationCohortAssignments({
      version: 1,
      cohorts: [{ key: 'routing-only', municipalityKeys: [municipality.key] }],
    })
    const routingOnlyPlan: CoreShellPlan = {
      ...plan,
      records: plan.records.filter((record) => record.value.kind !== 'feature'),
    }
    const report = buildCoreCohortReadinessReport({
      source,
      plan: routingOnlyPlan,
      coreManifest,
      productionManifests: [coreManifest],
      cutoverPlans: [coreCutoverPlan],
      cohortAssignments: assignments,
    })

    expect(report.summary.readyMunicipalityCount).toBe(0)
    expect(report.municipalities[0]).toMatchObject({
      enabledFeatureCount: 0,
      coreCutoverPlanPresent: true,
      identityReady: false,
      blockers: [
        'identity-source-manifest-missing',
        'identity-cutover-plan-missing',
      ],
    })

    const ready = buildCoreCohortReadinessReport({
      source,
      plan: routingOnlyPlan,
      coreManifest,
      productionManifests: [coreManifest, identityManifest],
      cutoverPlans: [coreCutoverPlan, identityCutoverPlan],
      cohortAssignments: assignments,
    })
    expect(ready.summary.identityReadyMunicipalityCount).toBe(1)
    expect(ready.municipalities[0]).toMatchObject({
      status: 'ready',
      enabledFeatureCount: 0,
      identityReady: true,
      blockers: [],
    })
  })

  it('rejects invalid or ambiguous municipality identity prerequisites', () => {
    const assignments = parseMigrationCohortAssignments({
      version: 1,
      cohorts: [{ key: 'pilot', municipalityKeys: [municipality.key] }],
    })
    const build = (
      productionManifests: readonly MigrationManifest[],
      cutoverPlans = [identityCutoverPlan],
    ) =>
      buildCoreCohortReadinessReport({
        source,
        plan,
        coreManifest,
        productionManifests: [coreManifest, ...productionManifests],
        cutoverPlans,
        cohortAssignments: assignments,
      })

    expect(() => build([identityManifest, identityManifest])).toThrow(
      /manifest is duplicated/,
    )
    expect(() =>
      build([{ ...identityManifest, municipalityKey: 'unknown-hromada' }]),
    ).toThrow(/manifest references an unknown municipality/)
    expect(() =>
      build([
        {
          ...identityManifest,
          municipalityId: '00000000-0000-4000-8000-000000000002',
        },
      ]),
    ).toThrow(/manifest municipality ID does not match Core/)

    const staleManifests: readonly MigrationManifest[] = [
      { ...identityManifest, importerVersion: 'identity/2' },
      {
        ...identityManifest,
        source: { ...identityManifest.source, system: 'legacy-users' },
      },
      {
        ...identityManifest,
        source: { ...identityManifest.source, version: 'identity-export/0' },
      },
    ]
    for (const staleManifest of staleManifests) {
      expect(() => build([staleManifest])).toThrow(/strict identity\/1/)
    }

    expect(() =>
      build([identityManifest], [identityCutoverPlan, identityCutoverPlan]),
    ).toThrow(/cutover plan is duplicated/)
    expect(() =>
      build(
        [identityManifest],
        [{ ...identityCutoverPlan, municipalityKey: 'unknown-hromada' }],
      ),
    ).toThrow(/cutover plan references an unknown municipality/)
    expect(() =>
      build(
        [identityManifest],
        [
          {
            ...identityCutoverPlan,
            municipalityId: '00000000-0000-4000-8000-000000000002',
          },
        ],
      ),
    ).toThrow(/cutover plan municipality ID does not match Core/)
    expect(() =>
      build(
        [identityManifest],
        [
          {
            ...identityCutoverPlan,
            migrationManifestChecksum: 'f'.repeat(64),
          },
        ],
      ),
    ).toThrow(/does not match its exact migration manifest/)
  })

  it('rejects a municipality assigned to multiple cohorts', () => {
    expect(() =>
      parseMigrationCohortAssignments({
        version: 1,
        cohorts: [
          { key: 'pilot', municipalityKeys: [municipality.key] },
          { key: 'wave-one', municipalityKeys: [municipality.key] },
        ],
      }),
    ).toThrow(/multiple migration cohorts/)
  })
})
