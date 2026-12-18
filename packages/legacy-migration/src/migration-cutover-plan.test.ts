import { generateKeyPairSync } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  assertMigrationCutoverStrategyCompatible,
  buildCutoverProgress,
  type CutoverStep,
  describeCutoverOwnerSigningKey,
  parseMigrationCutoverPlan,
  requiredCutoverSteps,
} from './migration-cutover-plan'

const ownerSigningKeys = {
  execution: describeCutoverOwnerSigningKey(
    generateKeyPairSync('ed25519').publicKey,
  ),
  approval: describeCutoverOwnerSigningKey(
    generateKeyPairSync('ed25519').publicKey,
  ),
  rollback: describeCutoverOwnerSigningKey(
    generateKeyPairSync('ed25519').publicKey,
  ),
}

const plan = parseMigrationCutoverPlan({
  version: 1,
  municipalityId: '00000000-0000-4000-8000-000000000001',
  municipalityKey: 'test-hromada',
  featureKey: 'static-pages',
  migrationManifestChecksum: 'c'.repeat(64),
  strategy: {
    kind: 'short-write-freeze',
    maximumFreezeMinutes: 30,
  },
  owners: {
    execution: 'migration-team',
    approval: 'municipality-owner',
    rollback: 'platform-team',
  },
  ownerSigningKeys,
  rollback: {
    pointOfNoReturn: 'target-writes-opened',
    legacyReadOnlyObservationHours: 168,
  },
})

const evidenceFor = (steps: readonly CutoverStep[]) =>
  steps.map((step, index) => ({
    step,
    evidenceRef: `rehearsal/${index + 1}-${step}`,
    recordedAt: `2026-08-${String(index + 1).padStart(2, '0')}T09:00:00.000Z`,
    recordedBy: 'migration-team',
  }))

describe('migration cutover planning', () => {
  it('makes the rollback point explicit', () => {
    expect(requiredCutoverSteps(plan)).toEqual([
      'backup-restored',
      'rehearsal-approved',
      'maintenance-announced',
      'source-writes-frozen',
      'final-migration-reconciled',
      'traffic-switched',
      'smoke-passed',
      'target-writes-opened',
      'observation-completed',
    ])

    const beforeWrites = buildCutoverProgress(
      plan,
      evidenceFor(requiredCutoverSteps(plan).slice(0, 7)),
    )
    expect(beforeWrites).toMatchObject({
      status: 'in-progress',
      nextStep: 'target-writes-opened',
      rollbackMode: 'switch-back-before-target-writes',
    })

    const afterWrites = buildCutoverProgress(
      plan,
      evidenceFor(requiredCutoverSteps(plan).slice(0, 8)),
    )
    expect(afterWrites).toMatchObject({
      status: 'observing',
      nextStep: 'observation-completed',
      rollbackMode: 'reverse-reconciliation-required',
    })
  })

  it('rejects skipped, duplicated, and out-of-order evidence', () => {
    expect(() =>
      buildCutoverProgress(
        plan,
        evidenceFor(['backup-restored', 'maintenance-announced']),
      ),
    ).toThrow(/expected rehearsal-approved/)
    expect(() =>
      buildCutoverProgress(
        plan,
        evidenceFor(['backup-restored', 'backup-restored']),
      ),
    ).toThrow(/expected rehearsal-approved/)
  })

  it('requires strategy-specific safety evidence', () => {
    expect(requiredCutoverSteps(plan)).not.toContain('bulk-copy-reconciled')
    const processDrainPlan = parseMigrationCutoverPlan({
      ...plan,
      featureKey: 'appeals',
      strategy: {
        kind: 'process-drain',
        processKinds: ['active-appeals'],
        maximumFinalFreezeMinutes: 45,
      },
    })
    expect(requiredCutoverSteps(processDrainPlan)).toContain(
      'active-processes-drained',
    )
  })

  it('accepts identity only with a short write freeze', () => {
    const identityPlan = parseMigrationCutoverPlan({
      ...plan,
      featureKey: 'identity',
    })
    expect(requiredCutoverSteps(identityPlan)).toEqual(
      requiredCutoverSteps(plan),
    )
    expect(() =>
      parseMigrationCutoverPlan({
        ...identityPlan,
        strategy: {
          kind: 'process-drain',
          processKinds: ['pending-invitations'],
          maximumFinalFreezeMinutes: 30,
        },
      }),
    ).toThrow(/identity does not support process-drain/)
  })

  it('rejects strategies not implemented by the retained feature importer', () => {
    expect(() =>
      parseMigrationCutoverPlan({
        ...plan,
        strategy: {
          kind: 'bulk-plus-delta',
          cursorField: 'updated_at',
          cursorKind: 'updated-at',
          overlapSeconds: 300,
          maximumFinalFreezeMinutes: 30,
        },
      }),
    ).toThrow(/static-pages does not support bulk-plus-delta/)
    expect(() =>
      parseMigrationCutoverPlan({
        ...plan,
        featureKey: 'appeals',
        strategy: {
          kind: 'temporary-dual-write',
          responsibleOwner: 'migration-team',
          retirementDeadline: '2026-09-01T00:00:00.000Z',
          maximumFinalFreezeMinutes: 30,
        },
      }),
    ).toThrow(/appeals does not support temporary-dual-write/)
    expect(() =>
      parseMigrationCutoverPlan({
        ...plan,
        featureKey: 'unknown-feature',
      }),
    ).toThrow(/No retained-feature migration is cataloged/)
    expect(() =>
      assertMigrationCutoverStrategyCompatible({
        featureKey: 'core-shell',
        strategy: {
          kind: 'process-drain',
          processKinds: ['core-routing'],
          maximumFinalFreezeMinutes: 30,
        },
      }),
    ).toThrow(/core-shell does not support process-drain/)
  })

  it('rejects vague owners, unbounded freezes, and dual write without retirement', () => {
    const { migrationManifestChecksum: _checksum, ...unboundPlan } = plan
    expect(() => parseMigrationCutoverPlan(unboundPlan)).toThrow()
    expect(() =>
      parseMigrationCutoverPlan({
        ...plan,
        migrationManifestChecksum: 'NOT-A-CHECKSUM',
      }),
    ).toThrow()
    expect(() =>
      parseMigrationCutoverPlan({
        ...plan,
        owners: { ...plan.owners, rollback: 'Jane Doe' },
      }),
    ).toThrow()
    expect(() =>
      parseMigrationCutoverPlan({
        ...plan,
        ownerSigningKeys: {
          ...plan.ownerSigningKeys,
          rollback: plan.ownerSigningKeys.execution,
        },
      }),
    ).toThrow(/require distinct signing keys/)
    expect(() =>
      parseMigrationCutoverPlan({
        ...plan,
        strategy: {
          kind: 'short-write-freeze',
          maximumFreezeMinutes: 10_000,
        },
      }),
    ).toThrow()
    expect(() =>
      parseMigrationCutoverPlan({
        ...plan,
        strategy: {
          kind: 'temporary-dual-write',
          responsibleOwner: 'migration-team',
          maximumFinalFreezeMinutes: 30,
        },
      }),
    ).toThrow()
  })
})
