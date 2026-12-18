import { generateKeyPairSync } from 'node:crypto'
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  appendCutoverEvidence,
  buildCutoverEvidenceState,
  type CutoverEvidenceManifest,
  checksumMigrationCutoverPlan,
  parseCutoverEvidenceEntry,
  parseCutoverEvidenceManifest,
} from './migration-cutover-evidence'
import {
  parseCutoverEvidenceArguments,
  runCutoverEvidenceCommand,
} from './migration-cutover-evidence-cli'
import {
  loadCutoverEvidence,
  recordCutoverEvidence,
} from './migration-cutover-evidence-store'
import {
  type CutoverStep,
  describeCutoverOwnerSigningKey,
  type MigrationCutoverPlan,
  parseMigrationCutoverPlan,
  requiredCutoverSteps,
} from './migration-cutover-plan'

const signingKeyPairs = {
  execution: generateKeyPairSync('ed25519'),
  approval: generateKeyPairSync('ed25519'),
  rollback: generateKeyPairSync('ed25519'),
} as const

const checksum = (character: string): string => character.repeat(64)

const plan = parseMigrationCutoverPlan({
  version: 1,
  municipalityId: '00000000-0000-4000-8000-000000000001',
  municipalityKey: 'test-hromada',
  featureKey: 'static-pages',
  migrationManifestChecksum: checksum('c'),
  strategy: { kind: 'short-write-freeze', maximumFreezeMinutes: 30 },
  owners: {
    execution: 'migration-team',
    approval: 'municipality-owner',
    rollback: 'platform-team',
  },
  ownerSigningKeys: {
    execution: describeCutoverOwnerSigningKey(
      signingKeyPairs.execution.publicKey,
    ),
    approval: describeCutoverOwnerSigningKey(
      signingKeyPairs.approval.publicKey,
    ),
    rollback: describeCutoverOwnerSigningKey(
      signingKeyPairs.rollback.publicKey,
    ),
  },
  rollback: {
    pointOfNoReturn: 'target-writes-opened',
    legacyReadOnlyObservationHours: 2,
  },
})

const recordedAtByStep: Record<CutoverStep, string> = {
  'backup-restored': '2026-08-01T00:00:00.000Z',
  'rehearsal-approved': '2026-08-01T00:01:00.000Z',
  'bulk-copy-reconciled': '2026-08-01T00:01:30.000Z',
  'active-processes-drained': '2026-08-01T00:01:30.000Z',
  'dual-write-consistency-passed': '2026-08-01T00:01:30.000Z',
  'maintenance-announced': '2026-08-01T00:02:00.000Z',
  'source-writes-frozen': '2026-08-01T00:03:00.000Z',
  'final-migration-reconciled': '2026-08-01T00:10:00.000Z',
  'traffic-switched': '2026-08-01T00:15:00.000Z',
  'smoke-passed': '2026-08-01T00:20:00.000Z',
  'target-writes-opened': '2026-08-01T00:25:00.000Z',
  'observation-completed': '2026-08-01T02:25:00.000Z',
}

const factsFor = (
  step: CutoverStep,
  targetPlan: MigrationCutoverPlan,
): unknown => {
  switch (step) {
    case 'backup-restored':
      return {
        backupArtifactChecksum: checksum('1'),
        restoreVerification: 'passed',
      }
    case 'rehearsal-approved':
      return {
        rehearsalReportChecksum: checksum('2'),
        decision: 'approved',
      }
    case 'bulk-copy-reconciled':
    case 'dual-write-consistency-passed':
      return { verdict: 'matched', reportChecksum: checksum('3') }
    case 'active-processes-drained':
      return { processKinds: ['active-appeals'], remainingProcessCount: 0 }
    case 'maintenance-announced':
      return {
        announcementChecksum: checksum('4'),
        audienceConfirmation: 'confirmed',
      }
    case 'source-writes-frozen':
      return {
        writeBlockVerificationChecksum: checksum('5'),
        writesBlocked: true,
      }
    case 'final-migration-reconciled':
      return {
        migrationManifestChecksum: targetPlan.migrationManifestChecksum,
        migrationResultChecksum: checksum('6'),
        reconciliation: { verdict: 'matched', reportChecksum: checksum('7') },
      }
    case 'traffic-switched':
      return {
        routingEvidenceChecksum: checksum('8'),
        routingVerification: 'passed',
      }
    case 'smoke-passed':
      return {
        smokeReportChecksum: checksum('9'),
        checks: [
          { surface: 'public', verdict: 'passed' },
          { surface: 'admin', verdict: 'passed' },
        ],
      }
    case 'target-writes-opened':
      return {
        writeVerificationChecksum: checksum('a'),
        writesAccepted: true,
      }
    case 'observation-completed':
      return {
        observationReportChecksum: checksum('b'),
        decision: 'retain-target',
      }
  }
}

const evidenceFor = (
  targetPlan: MigrationCutoverPlan,
  step: CutoverStep,
  overrides: Readonly<Record<string, unknown>> = {},
): CutoverEvidenceManifest =>
  parseCutoverEvidenceManifest({
    version: 1,
    planChecksum: checksumMigrationCutoverPlan(targetPlan),
    municipalityKey: targetPlan.municipalityKey,
    featureKey: targetPlan.featureKey,
    step,
    evidenceRef: `cutover/${step}`,
    recordedAt: recordedAtByStep[step],
    recordedBy: [
      'rehearsal-approved',
      'target-writes-opened',
      'observation-completed',
    ].includes(step)
      ? targetPlan.owners.approval
      : targetPlan.owners.execution,
    facts: factsFor(step, targetPlan),
    ...overrides,
  })

const appendSteps = (
  targetPlan: MigrationCutoverPlan,
  steps: readonly CutoverStep[],
) => {
  let state = buildCutoverEvidenceState(targetPlan, [])
  for (const step of steps) {
    state = appendCutoverEvidence(
      targetPlan,
      state,
      evidenceFor(targetPlan, step),
    ).state
  }
  return state
}

describe('migration cutover evidence', () => {
  it('records the reviewed sequence through the rollback point and observation', () => {
    const state = appendSteps(plan, requiredCutoverSteps(plan))

    expect(state.progress).toMatchObject({
      status: 'completed',
      nextStep: null,
      rollbackMode: 'reverse-reconciliation-required',
    })
    expect(state.entries).toHaveLength(9)
    expect(parseCutoverEvidenceEntry(state.entries[8]).evidenceChecksum).toBe(
      state.latestEvidenceChecksum,
    )
  })

  it('rejects skipped steps, changed plan or scope, and the wrong owner', () => {
    const state = buildCutoverEvidenceState(plan, [])
    expect(() =>
      appendCutoverEvidence(
        plan,
        state,
        evidenceFor(plan, 'rehearsal-approved'),
      ),
    ).toThrow(/requires backup-restored/)
    expect(() =>
      appendCutoverEvidence(
        plan,
        state,
        evidenceFor(plan, 'backup-restored', {
          planChecksum: checksum('f'),
        }),
      ),
    ).toThrow(/different reviewed plan/)
    expect(() =>
      appendCutoverEvidence(
        plan,
        state,
        evidenceFor(plan, 'backup-restored', {
          municipalityKey: 'other-hromada',
        }),
      ),
    ).toThrow(/different municipality or feature/)
    expect(() =>
      appendCutoverEvidence(
        plan,
        state,
        evidenceFor(plan, 'backup-restored', {
          recordedBy: plan.owners.approval,
        }),
      ),
    ).toThrow(/plan owner/)
  })

  it('enforces the final freeze and legacy observation bounds', () => {
    const throughSmoke = appendSteps(
      plan,
      requiredCutoverSteps(plan).slice(0, 7),
    )
    expect(() =>
      appendCutoverEvidence(
        plan,
        throughSmoke,
        evidenceFor(plan, 'target-writes-opened', {
          recordedAt: '2026-08-01T00:34:00.000Z',
        }),
      ),
    ).toThrow(/freeze exceeded/)

    const throughWrites = appendSteps(
      plan,
      requiredCutoverSteps(plan).slice(0, 8),
    )
    expect(() =>
      appendCutoverEvidence(
        plan,
        throughWrites,
        evidenceFor(plan, 'observation-completed', {
          recordedAt: '2026-08-01T01:25:00.000Z',
        }),
      ),
    ).toThrow(/observation period is incomplete/)
  })

  it('binds process-drain evidence to the reviewed process kinds', () => {
    const processPlan = parseMigrationCutoverPlan({
      ...plan,
      featureKey: 'appeals',
      strategy: {
        kind: 'process-drain',
        processKinds: ['active-appeals'],
        maximumFinalFreezeMinutes: 30,
      },
    })
    const state = appendSteps(processPlan, [
      'backup-restored',
      'rehearsal-approved',
    ])
    expect(() =>
      appendCutoverEvidence(
        processPlan,
        state,
        evidenceFor(processPlan, 'active-processes-drained', {
          facts: {
            processKinds: ['pending-appeals'],
            remainingProcessCount: 0,
          },
        }),
      ),
    ).toThrow(/does not match the reviewed strategy/)
  })

  it("binds final reconciliation to the plan's exact migration manifest", () => {
    const beforeFinal = appendSteps(plan, [
      'backup-restored',
      'rehearsal-approved',
      'maintenance-announced',
      'source-writes-frozen',
    ])
    expect(() =>
      appendCutoverEvidence(
        plan,
        beforeFinal,
        evidenceFor(plan, 'final-migration-reconciled', {
          facts: {
            migrationManifestChecksum: checksum('d'),
            migrationResultChecksum: checksum('6'),
            reconciliation: {
              verdict: 'matched',
              reportChecksum: checksum('7'),
            },
          },
        }),
      ),
    ).toThrow(/different reviewed manifest/)
  })

  it('rejects a modified immutable entry checksum', () => {
    const first = appendCutoverEvidence(
      plan,
      buildCutoverEvidenceState(plan, []),
      evidenceFor(plan, 'backup-restored'),
    )
    expect(() =>
      buildCutoverEvidenceState(plan, [
        { ...first.entry, evidenceChecksum: checksum('0') },
      ]),
    ).toThrow(/does not match its checksum/)
  })
})

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

const temporaryDirectory = async (): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'dosvit-cutover-evidence-'))
  temporaryDirectories.push(directory)
  await Promise.all(
    Object.entries(signingKeyPairs).map(([role, pair]) =>
      writeFile(
        join(directory, `${role}.private.pem`),
        pair.privateKey.export({ format: 'pem', type: 'pkcs8' }),
        { mode: 0o600 },
      ),
    ),
  )
  return directory
}

const signingKeyPathForStep = (directory: string, step: CutoverStep): string =>
  join(
    directory,
    `${
      [
        'rehearsal-approved',
        'target-writes-opened',
        'observation-completed',
      ].includes(step)
        ? 'approval'
        : 'execution'
    }.private.pem`,
  )

const recordOptions = (directory: string, step: CutoverStep, now?: Date) => ({
  signingPrivateKeyPath: signingKeyPathForStep(directory, step),
  now,
})

describe('migration cutover evidence store and CLI', () => {
  it('creates immutable mode-0600 evidence and replays the exact fact', async () => {
    const directory = await temporaryDirectory()
    const evidence = evidenceFor(plan, 'backup-restored')
    const first = await recordCutoverEvidence(
      plan,
      directory,
      evidence,
      recordOptions(directory, evidence.step),
    )
    const second = await recordCutoverEvidence(
      plan,
      directory,
      evidence,
      recordOptions(directory, evidence.step),
    )

    expect(first.outcome).toBe('recorded')
    expect(second.outcome).toBe('already-recorded')
    expect(second.state.progress.nextStep).toBe('rehearsal-approved')
    const path = join(directory, '0001.cutover-evidence.json')
    expect((await stat(path)).mode & 0o777).toBe(0o600)
    const stored = JSON.parse(await readFile(path, 'utf8')) as {
      readonly entry: unknown
    }
    expect(parseCutoverEvidenceEntry(stored.entry).sequence).toBe(1)

    await expect(
      recordCutoverEvidence(
        plan,
        directory,
        {
          ...evidence,
          evidenceRef: 'cutover/different-backup',
        },
        recordOptions(directory, evidence.step),
      ),
    ).rejects.toThrow(/contradicts an immutable recorded step/)
  })

  it('uses the trusted recording clock and cannot fast-forward observation', async () => {
    const directory = await temporaryDirectory()
    const stepsBeforeObservation = requiredCutoverSteps(plan).slice(0, -1)
    for (const step of stepsBeforeObservation) {
      await recordCutoverEvidence(
        plan,
        directory,
        evidenceFor(plan, step),
        recordOptions(directory, step, new Date(recordedAtByStep[step])),
      )
    }

    await expect(
      recordCutoverEvidence(
        plan,
        directory,
        evidenceFor(plan, 'observation-completed', {
          recordedAt: '2026-08-01T01:25:00.000Z',
        }),
        recordOptions(
          directory,
          'observation-completed',
          new Date('2026-08-01T01:25:00.000Z'),
        ),
      ),
    ).rejects.toThrow(/observation period is incomplete/)

    await expect(
      recordCutoverEvidence(
        plan,
        directory,
        evidenceFor(plan, 'observation-completed', {
          recordedAt: '2026-08-01T05:25:00.000Z',
        }),
        recordOptions(
          directory,
          'observation-completed',
          new Date('2026-08-01T01:25:00.000Z'),
        ),
      ),
    ).rejects.toThrow(/ahead of the trusted recording clock/)
  })

  it('requires the plan owner key and rejects signed-entry tampering', async () => {
    const directory = await temporaryDirectory()
    const evidence = evidenceFor(plan, 'backup-restored')
    await expect(
      recordCutoverEvidence(
        plan,
        directory,
        evidence,
        recordOptions(directory, 'rehearsal-approved'),
      ),
    ).rejects.toMatchObject({
      code: 'CUTOVER_EVIDENCE_SIGNING_KEY_INVALID',
    })

    await recordCutoverEvidence(
      plan,
      directory,
      evidence,
      recordOptions(directory, evidence.step),
    )
    const path = join(directory, '0001.cutover-evidence.json')
    const stored = JSON.parse(await readFile(path, 'utf8')) as {
      authentication: { signatureBase64: string }
    }
    stored.authentication.signatureBase64 = `${stored.authentication.signatureBase64.slice(0, -4)}AAAA`
    await writeFile(path, `${JSON.stringify(stored)}\n`, { mode: 0o600 })
    await expect(loadCutoverEvidence(plan, directory)).rejects.toThrow(
      /strict checksummed artifact/,
    )
  })

  it('requires an owner-only evidence directory', async () => {
    const directory = await temporaryDirectory()
    await chmod(directory, 0o755)
    await expect(loadCutoverEvidence(plan, directory)).rejects.toThrow(
      /owner-only direct directory/,
    )
  })

  it('rejects an unreadable evidence artifact and never replaces it', async () => {
    const directory = await temporaryDirectory()
    const path = join(directory, '0001.cutover-evidence.json')
    await writeFile(path, '{"not":"evidence"}\n', { mode: 0o600 })
    await expect(loadCutoverEvidence(plan, directory)).rejects.toThrow(
      /strict checksummed artifact/,
    )
    await chmod(path, 0o600)
    expect(await readFile(path, 'utf8')).toBe('{"not":"evidence"}\n')
  })

  it('fails closed on an evidence-like filename outside the sequence contract', async () => {
    const directory = await temporaryDirectory()
    await writeFile(join(directory, 'backup.cutover-evidence.json'), '{}\n', {
      mode: 0o600,
    })
    await expect(loadCutoverEvidence(plan, directory)).rejects.toThrow(
      /strict sequence/,
    )
  })

  it('parses absolute paths and reports only safe scope and progress fields', async () => {
    const directory = await temporaryDirectory()
    const planPath = join(directory, 'cutover-plan.json')
    await writeFile(planPath, JSON.stringify(plan), { mode: 0o600 })
    const args = parseCutoverEvidenceArguments([
      '--plan-path',
      planPath,
      '--evidence-directory',
      directory,
    ])
    const report = await runCutoverEvidenceCommand(args)
    expect(report).toMatchObject({
      mode: 'inspect',
      municipalityKey: 'test-hromada',
      featureKey: 'static-pages',
      nextRequiredAction: 'backup-restored',
      rollbackMode: 'discard-target-copy',
    })
    expect(JSON.stringify(report)).not.toMatch(
      /00000000-0000-4000-8000-000000000001|migration-team|evidenceRef/u,
    )

    const manifestPath = join(directory, 'backup-restored.json')
    await writeFile(
      manifestPath,
      JSON.stringify(evidenceFor(plan, 'backup-restored')),
      { mode: 0o600 },
    )
    const recorded = await runCutoverEvidenceCommand(
      parseCutoverEvidenceArguments([
        '--plan-path',
        planPath,
        '--evidence-directory',
        directory,
        '--record-manifest-path',
        manifestPath,
        '--signing-key-path',
        signingKeyPathForStep(directory, 'backup-restored'),
      ]),
    )
    expect(recorded).toMatchObject({
      mode: 'record',
      outcome: 'recorded',
      nextRequiredAction: 'rehearsal-approved',
    })

    expect(() =>
      parseCutoverEvidenceArguments([
        '--plan-path',
        'relative.json',
        '--evidence-directory',
        directory,
      ]),
    ).toThrow(/explicit and absolute/)
  })

  it('rejects unknown fields and non-passing step facts', () => {
    expect(() =>
      parseCutoverEvidenceManifest({
        ...evidenceFor(plan, 'backup-restored'),
        unexpected: true,
      }),
    ).toThrow()
    expect(() =>
      parseCutoverEvidenceManifest({
        ...evidenceFor(plan, 'backup-restored'),
        facts: {
          backupArtifactChecksum: checksum('1'),
          restoreVerification: 'failed',
        },
      }),
    ).toThrow()
  })
})
