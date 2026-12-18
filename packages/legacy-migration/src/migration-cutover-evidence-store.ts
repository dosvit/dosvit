import { Buffer } from 'node:buffer'
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomUUID,
  sign,
  verify,
} from 'node:crypto'
import { constants } from 'node:fs'
import { link, open, readdir, unlink } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'

import { z } from 'zod'

import {
  appendCutoverEvidence,
  buildCutoverEvidenceState,
  type CutoverEvidenceEntry,
  CutoverEvidenceError,
  type CutoverEvidenceManifest,
  type CutoverEvidenceState,
  parseCutoverEvidenceEntry,
} from './migration-cutover-evidence'
import {
  assertCutoverEvidenceRecordingTime,
  type CutoverEvidenceOwnerRole,
  cutoverEvidenceOwnerRoleForStep,
} from './migration-cutover-evidence-rules'
import type { MigrationCutoverPlan } from './migration-cutover-plan'

export type CutoverEvidenceStoreErrorCode =
  | 'CUTOVER_EVIDENCE_DIRECTORY_INVALID'
  | 'CUTOVER_EVIDENCE_ENTRY_INVALID'
  | 'CUTOVER_EVIDENCE_ENTRY_NOT_READABLE'
  | 'CUTOVER_EVIDENCE_SIGNING_KEY_INVALID'
  | 'CUTOVER_EVIDENCE_WRITE_CONFLICT'
  | 'CUTOVER_EVIDENCE_WRITE_FAILED'

export class CutoverEvidenceStoreError extends Error {
  readonly code: CutoverEvidenceStoreErrorCode

  constructor(code: CutoverEvidenceStoreErrorCode, safeMessage: string) {
    super(safeMessage)
    this.name = 'CutoverEvidenceStoreError'
    this.code = code
  }
}

const evidenceFilePattern = /^([0-9]{4})\.cutover-evidence\.json$/u
const maximumEvidenceFileBytes = 256 * 1_024
const maximumSigningKeyBytes = 16 * 1_024

const storedEvidenceSchema = z
  .object({
    format: z.literal('dosvit-signed-migration-cutover-evidence/v1'),
    entry: z.unknown(),
    authentication: z
      .object({
        algorithm: z.literal('ed25519'),
        ownerRole: z.enum(['execution', 'approval', 'rollback']),
        keyId: z.string().regex(/^[a-f0-9]{64}$/u),
        signatureBase64: z.string().min(1).max(256),
      })
      .strict(),
  })
  .strict()

type StoredEvidenceAuthentication = z.infer<
  typeof storedEvidenceSchema
>['authentication']

const errorCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null
  }
  return typeof error.code === 'string' ? error.code : null
}

const assertEvidenceDirectory = async (directory: string): Promise<void> => {
  if (!isAbsolute(directory)) {
    throw new CutoverEvidenceStoreError(
      'CUTOVER_EVIDENCE_DIRECTORY_INVALID',
      'Cutover evidence directory must be explicit and absolute',
    )
  }
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    handle = await open(directory, constants.O_RDONLY | constants.O_NOFOLLOW)
    const details = await handle.stat()
    const expectedUid = process.getuid?.()
    if (
      !details.isDirectory() ||
      (details.mode & 0o777) !== 0o700 ||
      (expectedUid !== undefined && details.uid !== expectedUid)
    ) {
      throw new Error('not a direct directory')
    }
  } catch {
    throw new CutoverEvidenceStoreError(
      'CUTOVER_EVIDENCE_DIRECTORY_INVALID',
      'Cutover evidence directory must be an owner-only direct directory',
    )
  } finally {
    await handle?.close().catch(() => undefined)
  }
}

const evidenceFilename = (sequence: number): string =>
  `${String(sequence).padStart(4, '0')}.cutover-evidence.json`

const readEvidenceEntry = async (
  plan: MigrationCutoverPlan,
  directory: string,
  filename: string,
): Promise<CutoverEvidenceEntry> => {
  const path = join(directory, filename)
  let text: string
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    const details = await handle.stat()
    const expectedUid = process.getuid?.()
    if (
      !details.isFile() ||
      details.size > maximumEvidenceFileBytes ||
      details.nlink !== 1 ||
      (details.mode & 0o777) !== 0o600 ||
      (expectedUid !== undefined && details.uid !== expectedUid)
    ) {
      throw new Error('unsupported evidence file')
    }
    text = await handle.readFile('utf8')
  } catch {
    throw new CutoverEvidenceStoreError(
      'CUTOVER_EVIDENCE_ENTRY_NOT_READABLE',
      'Cutover evidence entry is not a readable bounded regular file',
    )
  } finally {
    await handle?.close().catch(() => undefined)
  }

  try {
    const stored = storedEvidenceSchema.parse(JSON.parse(text) as unknown)
    const entry = parseCutoverEvidenceEntry(stored.entry)
    if (evidenceFilename(entry.sequence) !== filename) {
      throw new Error('entry sequence disagrees with filename')
    }
    const ownerRole = cutoverEvidenceOwnerRoleForStep(entry.evidence.step)
    const expectedKey = plan.ownerSigningKeys[ownerRole]
    const signature = Buffer.from(
      stored.authentication.signatureBase64,
      'base64',
    )
    if (
      signature.toString('base64') !== stored.authentication.signatureBase64 ||
      stored.authentication.ownerRole !== ownerRole ||
      stored.authentication.keyId !== expectedKey.keyId ||
      !verify(
        null,
        Buffer.from(entry.evidenceChecksum, 'ascii'),
        createPublicKey({
          key: Buffer.from(expectedKey.publicKeySpkiBase64, 'base64'),
          format: 'der',
          type: 'spki',
        }),
        signature,
      )
    ) {
      throw new Error('entry authentication is invalid')
    }
    return entry
  } catch (error) {
    if (error instanceof CutoverEvidenceError) throw error
    throw new CutoverEvidenceStoreError(
      'CUTOVER_EVIDENCE_ENTRY_INVALID',
      'Cutover evidence entry is not a strict checksummed artifact',
    )
  }
}

export const loadCutoverEvidence = async (
  plan: MigrationCutoverPlan,
  directory: string,
): Promise<CutoverEvidenceState> => {
  await assertEvidenceDirectory(directory)
  let filenames: readonly string[]
  try {
    const entries = await readdir(directory, { withFileTypes: true })
    const evidenceEntries = entries.filter(({ name }) =>
      name.endsWith('.cutover-evidence.json'),
    )
    if (evidenceEntries.some(({ name }) => !evidenceFilePattern.test(name))) {
      throw new CutoverEvidenceStoreError(
        'CUTOVER_EVIDENCE_ENTRY_INVALID',
        'Cutover evidence filename does not contain a strict sequence',
      )
    }
    filenames = evidenceEntries.map(({ name }) => name).sort()
  } catch (error) {
    if (error instanceof CutoverEvidenceStoreError) throw error
    throw new CutoverEvidenceStoreError(
      'CUTOVER_EVIDENCE_DIRECTORY_INVALID',
      'Cutover evidence directory cannot be inspected',
    )
  }
  const entries = await Promise.all(
    filenames.map((filename) => readEvidenceEntry(plan, directory, filename)),
  )
  return buildCutoverEvidenceState(plan, entries)
}

const createEvidenceFile = async (
  directory: string,
  entry: CutoverEvidenceEntry,
  authentication: StoredEvidenceAuthentication,
): Promise<void> => {
  const destination = join(directory, evidenceFilename(entry.sequence))
  const temporary = join(
    directory,
    `.cutover-evidence-${process.pid}-${randomUUID()}.tmp`,
  )
  const contents = `${JSON.stringify(
    {
      format: 'dosvit-signed-migration-cutover-evidence/v1',
      entry,
      authentication,
    },
    null,
    2,
  )}\n`
  let temporaryCreated = false
  let failure: CutoverEvidenceStoreError | null = null
  try {
    const handle = await open(temporary, 'wx', 0o600)
    temporaryCreated = true
    try {
      await handle.writeFile(contents, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    // A hard link publishes the already-synced inode and fails when the
    // immutable sequence filename already exists; it never replaces evidence.
    await link(temporary, destination)
  } catch (error) {
    if (errorCode(error) === 'EEXIST') {
      failure = new CutoverEvidenceStoreError(
        'CUTOVER_EVIDENCE_WRITE_CONFLICT',
        'Cutover evidence sequence was recorded concurrently',
      )
    } else {
      failure = new CutoverEvidenceStoreError(
        'CUTOVER_EVIDENCE_WRITE_FAILED',
        'Cutover evidence could not be written atomically',
      )
    }
  }
  if (temporaryCreated) {
    try {
      await unlink(temporary)
    } catch (error) {
      if (errorCode(error) !== 'ENOENT' && !failure) {
        failure = new CutoverEvidenceStoreError(
          'CUTOVER_EVIDENCE_WRITE_FAILED',
          'Cutover evidence temporary file could not be removed',
        )
      }
    }
  }
  try {
    const directoryHandle = await open(directory, 'r')
    try {
      await directoryHandle.sync()
    } finally {
      await directoryHandle.close()
    }
  } catch {
    failure ??= new CutoverEvidenceStoreError(
      'CUTOVER_EVIDENCE_WRITE_FAILED',
      'Cutover evidence directory could not be synchronized',
    )
  }
  if (failure) throw failure
}

export type RecordCutoverEvidenceResult = {
  readonly outcome: 'recorded' | 'already-recorded'
  readonly state: CutoverEvidenceState
}

export type RecordCutoverEvidenceOptions = {
  readonly signingPrivateKeyPath: string
  readonly now?: Date | undefined
  readonly maximumFutureClockSkewMilliseconds?: number | undefined
}

const loadSigningPrivateKey = async (
  plan: MigrationCutoverPlan,
  ownerRole: CutoverEvidenceOwnerRole,
  signingPrivateKeyPath: string,
) => {
  if (!isAbsolute(signingPrivateKeyPath)) {
    throw new CutoverEvidenceStoreError(
      'CUTOVER_EVIDENCE_SIGNING_KEY_INVALID',
      'Cutover signing key path must be explicit and absolute',
    )
  }
  let handle: Awaited<ReturnType<typeof open>> | undefined
  let keyBytes: Buffer | undefined
  try {
    handle = await open(
      signingPrivateKeyPath,
      constants.O_RDONLY | constants.O_NOFOLLOW,
    )
    const details = await handle.stat()
    const expectedUid = process.getuid?.()
    if (
      !details.isFile() ||
      details.size <= 0 ||
      details.size > maximumSigningKeyBytes ||
      details.nlink !== 1 ||
      ![0o400, 0o600].includes(details.mode & 0o777) ||
      (expectedUid !== undefined && details.uid !== expectedUid)
    ) {
      throw new Error('unsupported signing key file')
    }
    keyBytes = await handle.readFile()
    const privateKey = createPrivateKey(keyBytes)
    if (privateKey.asymmetricKeyType !== 'ed25519') {
      throw new Error('unsupported signing key type')
    }
    const publicKeyBytes = createPublicKey(privateKey).export({
      format: 'der',
      type: 'spki',
    })
    const keyId = createHash('sha256').update(publicKeyBytes).digest('hex')
    const expectedKey = plan.ownerSigningKeys[ownerRole]
    if (
      keyId !== expectedKey.keyId ||
      publicKeyBytes.toString('base64') !== expectedKey.publicKeySpkiBase64
    ) {
      throw new Error('signing key does not match the plan owner')
    }
    return { keyId, privateKey }
  } catch {
    throw new CutoverEvidenceStoreError(
      'CUTOVER_EVIDENCE_SIGNING_KEY_INVALID',
      'Cutover signing key must be a private Ed25519 key bound to the plan owner',
    )
  } finally {
    keyBytes?.fill(0)
    await handle?.close().catch(() => undefined)
  }
}

const authenticateEvidenceEntry = async (
  plan: MigrationCutoverPlan,
  entry: CutoverEvidenceEntry,
  signingPrivateKeyPath: string,
): Promise<StoredEvidenceAuthentication> => {
  const ownerRole = cutoverEvidenceOwnerRoleForStep(entry.evidence.step)
  const { keyId, privateKey } = await loadSigningPrivateKey(
    plan,
    ownerRole,
    signingPrivateKeyPath,
  )
  return {
    algorithm: 'ed25519',
    ownerRole,
    keyId,
    signatureBase64: sign(
      null,
      Buffer.from(entry.evidenceChecksum, 'ascii'),
      privateKey,
    ).toString('base64'),
  }
}

export const signCutoverOwnerDigest = async (input: {
  readonly plan: MigrationCutoverPlan
  readonly ownerRole: CutoverEvidenceOwnerRole
  readonly signingPrivateKeyPath: string
  readonly digest: string
}): Promise<{ readonly keyId: string; readonly signatureBase64: string }> => {
  if (!/^[a-f0-9]{64}$/u.test(input.digest)) {
    throw new CutoverEvidenceStoreError(
      'CUTOVER_EVIDENCE_ENTRY_INVALID',
      'Cutover owner can sign only a strict evidence digest',
    )
  }
  const { keyId, privateKey } = await loadSigningPrivateKey(
    input.plan,
    input.ownerRole,
    input.signingPrivateKeyPath,
  )
  return {
    keyId,
    signatureBase64: sign(
      null,
      Buffer.from(input.digest, 'ascii'),
      privateKey,
    ).toString('base64'),
  }
}

const withTrustedRecordedAt = (
  evidence: CutoverEvidenceManifest,
  recordedAt: string,
): CutoverEvidenceManifest =>
  ({ ...evidence, recordedAt }) as CutoverEvidenceManifest

const existingRecordedAtForStep = (
  state: CutoverEvidenceState,
  evidence: CutoverEvidenceManifest,
): string | null =>
  state.entries.find(({ evidence: item }) => item.step === evidence.step)
    ?.evidence.recordedAt ?? null

export const recordCutoverEvidence = async (
  plan: MigrationCutoverPlan,
  directory: string,
  evidence: CutoverEvidenceManifest,
  options: RecordCutoverEvidenceOptions,
): Promise<RecordCutoverEvidenceResult> => {
  const now = options.now ?? new Date()
  assertCutoverEvidenceRecordingTime(
    evidence,
    now,
    options.maximumFutureClockSkewMilliseconds,
  )
  const state = await loadCutoverEvidence(plan, directory)
  const trustedEvidence = withTrustedRecordedAt(
    evidence,
    existingRecordedAtForStep(state, evidence) ?? now.toISOString(),
  )
  const append = appendCutoverEvidence(plan, state, trustedEvidence)
  if (append.outcome === 'already-recorded') {
    await loadSigningPrivateKey(
      plan,
      cutoverEvidenceOwnerRoleForStep(evidence.step),
      options.signingPrivateKeyPath,
    )
    return { outcome: 'already-recorded', state: append.state }
  }

  try {
    await createEvidenceFile(
      directory,
      append.entry,
      await authenticateEvidenceEntry(
        plan,
        append.entry,
        options.signingPrivateKeyPath,
      ),
    )
  } catch (error) {
    if (
      !(error instanceof CutoverEvidenceStoreError) ||
      error.code !== 'CUTOVER_EVIDENCE_WRITE_CONFLICT'
    ) {
      throw error
    }
    const concurrentState = await loadCutoverEvidence(plan, directory)
    const concurrentEvidence = withTrustedRecordedAt(
      evidence,
      existingRecordedAtForStep(concurrentState, evidence) ?? now.toISOString(),
    )
    const replay = appendCutoverEvidence(
      plan,
      concurrentState,
      concurrentEvidence,
    )
    if (replay.outcome === 'already-recorded') {
      await loadSigningPrivateKey(
        plan,
        cutoverEvidenceOwnerRoleForStep(evidence.step),
        options.signingPrivateKeyPath,
      )
      return { outcome: 'already-recorded', state: replay.state }
    }
    throw error
  }
  return {
    outcome: 'recorded',
    state: await loadCutoverEvidence(plan, directory),
  }
}
