import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { isAbsolute } from 'node:path'

import {
  CutoverEvidenceError,
  type CutoverEvidenceManifest,
  type CutoverEvidenceState,
  parseCutoverEvidenceManifest,
} from './migration-cutover-evidence'
import {
  CutoverEvidenceStoreError,
  loadCutoverEvidence,
  recordCutoverEvidence,
} from './migration-cutover-evidence-store'
import {
  type MigrationCutoverPlan,
  parseMigrationCutoverPlan,
} from './migration-cutover-plan'

export type CutoverEvidenceCliErrorCode =
  | 'CUTOVER_EVIDENCE_ARGUMENT_INVALID'
  | 'CUTOVER_EVIDENCE_MANIFEST_INVALID'
  | 'CUTOVER_EVIDENCE_MANIFEST_NOT_READABLE'
  | 'CUTOVER_EVIDENCE_PATH_INVALID'
  | 'CUTOVER_EVIDENCE_PLAN_INVALID'
  | 'CUTOVER_EVIDENCE_PLAN_NOT_READABLE'
  | 'CUTOVER_EVIDENCE_OPERATOR_FAILED'

export class CutoverEvidenceCliError extends Error {
  readonly code: CutoverEvidenceCliErrorCode

  constructor(code: CutoverEvidenceCliErrorCode, safeMessage: string) {
    super(safeMessage)
    this.name = 'CutoverEvidenceCliError'
    this.code = code
  }
}

export type CutoverEvidenceCliArguments =
  | {
      readonly mode: 'inspect'
      readonly planPath: string
      readonly evidenceDirectory: string
    }
  | {
      readonly mode: 'record'
      readonly planPath: string
      readonly evidenceDirectory: string
      readonly manifestPath: string
      readonly signingKeyPath: string
    }

export const parseCutoverEvidenceArguments = (
  args: readonly string[],
): CutoverEvidenceCliArguments => {
  let planPath: string | undefined
  let evidenceDirectory: string | undefined
  let manifestPath: string | undefined
  let signingKeyPath: string | undefined
  const values = new Map([
    ['--plan-path', (value: string) => (planPath = value)],
    ['--evidence-directory', (value: string) => (evidenceDirectory = value)],
    ['--record-manifest-path', (value: string) => (manifestPath = value)],
    ['--signing-key-path', (value: string) => (signingKeyPath = value)],
  ])
  const seen = new Set<string>()
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    const assign = argument ? values.get(argument) : undefined
    if (!argument || !assign || seen.has(argument)) {
      throw new CutoverEvidenceCliError(
        'CUTOVER_EVIDENCE_ARGUMENT_INVALID',
        'Cutover evidence arguments are invalid',
      )
    }
    const value = args[index + 1]
    if (!value || value.startsWith('--')) {
      throw new CutoverEvidenceCliError(
        'CUTOVER_EVIDENCE_ARGUMENT_INVALID',
        'Cutover evidence argument is missing a value',
      )
    }
    assign(value)
    seen.add(argument)
    index += 1
  }

  if (
    !planPath ||
    !evidenceDirectory ||
    !isAbsolute(planPath) ||
    !isAbsolute(evidenceDirectory) ||
    (manifestPath !== undefined && !isAbsolute(manifestPath)) ||
    (signingKeyPath !== undefined && !isAbsolute(signingKeyPath))
  ) {
    throw new CutoverEvidenceCliError(
      'CUTOVER_EVIDENCE_PATH_INVALID',
      'Cutover evidence paths must be explicit and absolute',
    )
  }
  if ((manifestPath === undefined) !== (signingKeyPath === undefined)) {
    throw new CutoverEvidenceCliError(
      'CUTOVER_EVIDENCE_ARGUMENT_INVALID',
      'Cutover record mode requires both a manifest and an owner signing key',
    )
  }
  return manifestPath && signingKeyPath
    ? {
        mode: 'record',
        planPath,
        evidenceDirectory,
        manifestPath,
        signingKeyPath,
      }
    : { mode: 'inspect', planPath, evidenceDirectory }
}

const readBoundedJson = async (
  path: string,
  notReadableCode:
    | 'CUTOVER_EVIDENCE_PLAN_NOT_READABLE'
    | 'CUTOVER_EVIDENCE_MANIFEST_NOT_READABLE',
  invalidCode:
    | 'CUTOVER_EVIDENCE_PLAN_INVALID'
    | 'CUTOVER_EVIDENCE_MANIFEST_INVALID',
): Promise<unknown> => {
  let text: string
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    const details = await handle.stat()
    const expectedUid = process.getuid?.()
    if (
      !details.isFile() ||
      details.size > 256_000 ||
      details.nlink !== 1 ||
      ![0o400, 0o600].includes(details.mode & 0o777) ||
      (expectedUid !== undefined && details.uid !== expectedUid)
    ) {
      throw new Error('unsupported input file')
    }
    text = await handle.readFile('utf8')
  } catch {
    throw new CutoverEvidenceCliError(
      notReadableCode,
      'Cutover evidence input is not a readable bounded JSON file',
    )
  } finally {
    await handle?.close().catch(() => undefined)
  }
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new CutoverEvidenceCliError(
      invalidCode,
      'Cutover evidence input is not valid JSON',
    )
  }
}

export const readCutoverEvidencePlan = async (
  path: string,
): Promise<MigrationCutoverPlan> => {
  if (!isAbsolute(path)) {
    throw new CutoverEvidenceCliError(
      'CUTOVER_EVIDENCE_PATH_INVALID',
      'Cutover plan path must be explicit and absolute',
    )
  }
  const input = await readBoundedJson(
    path,
    'CUTOVER_EVIDENCE_PLAN_NOT_READABLE',
    'CUTOVER_EVIDENCE_PLAN_INVALID',
  )
  try {
    return parseMigrationCutoverPlan(input)
  } catch {
    throw new CutoverEvidenceCliError(
      'CUTOVER_EVIDENCE_PLAN_INVALID',
      'Cutover evidence requires a strict compatible cutover plan',
    )
  }
}

export const readCutoverEvidenceManifest = async (
  path: string,
): Promise<CutoverEvidenceManifest> => {
  if (!isAbsolute(path)) {
    throw new CutoverEvidenceCliError(
      'CUTOVER_EVIDENCE_PATH_INVALID',
      'Cutover evidence manifest path must be explicit and absolute',
    )
  }
  const input = await readBoundedJson(
    path,
    'CUTOVER_EVIDENCE_MANIFEST_NOT_READABLE',
    'CUTOVER_EVIDENCE_MANIFEST_INVALID',
  )
  try {
    return parseCutoverEvidenceManifest(input)
  } catch {
    throw new CutoverEvidenceCliError(
      'CUTOVER_EVIDENCE_MANIFEST_INVALID',
      'Cutover evidence manifest is not a strict supported step artifact',
    )
  }
}

export type CutoverEvidenceCliContext = {
  readonly mode: 'inspect' | 'record'
  readonly municipalityKey: string
  readonly featureKey: string
}

export const cutoverEvidenceReport = (
  mode: 'inspect' | 'record',
  outcome: 'inspected' | 'recorded' | 'already-recorded',
  plan: MigrationCutoverPlan,
  state: CutoverEvidenceState,
) => ({
  type: 'migration-cutover-evidence' as const,
  status: 'succeeded' as const,
  mode,
  outcome,
  municipalityKey: plan.municipalityKey,
  featureKey: plan.featureKey,
  planChecksum: state.planChecksum,
  completedStepCount: state.progress.completedSteps.length,
  requiredStepCount: state.progress.requiredSteps.length,
  progressStatus: state.progress.status,
  nextRequiredAction: state.progress.nextStep,
  rollbackMode: state.progress.rollbackMode,
  latestEvidenceChecksum: state.latestEvidenceChecksum,
})

export const cutoverEvidenceCliFailure = (
  error: unknown,
  context: CutoverEvidenceCliContext | null,
) => ({
  type: 'migration-cutover-evidence' as const,
  status: 'failed' as const,
  code:
    error instanceof CutoverEvidenceCliError ||
    error instanceof CutoverEvidenceError ||
    error instanceof CutoverEvidenceStoreError
      ? error.code
      : ('CUTOVER_EVIDENCE_OPERATOR_FAILED' as const),
  mode: context?.mode ?? null,
  municipalityKey: context?.municipalityKey ?? null,
  featureKey: context?.featureKey ?? null,
})

export const executeCutoverEvidenceCommand = async (
  args: CutoverEvidenceCliArguments,
  plan: MigrationCutoverPlan,
): Promise<ReturnType<typeof cutoverEvidenceReport>> => {
  if (args.mode === 'inspect') {
    const state = await loadCutoverEvidence(plan, args.evidenceDirectory)
    return cutoverEvidenceReport('inspect', 'inspected', plan, state)
  }
  const manifest = await readCutoverEvidenceManifest(args.manifestPath)
  const result = await recordCutoverEvidence(
    plan,
    args.evidenceDirectory,
    manifest,
    { signingPrivateKeyPath: args.signingKeyPath },
  )
  return cutoverEvidenceReport('record', result.outcome, plan, result.state)
}

export const runCutoverEvidenceCommand = async (
  args: CutoverEvidenceCliArguments,
): Promise<ReturnType<typeof cutoverEvidenceReport>> =>
  executeCutoverEvidenceCommand(
    args,
    await readCutoverEvidencePlan(args.planPath),
  )
