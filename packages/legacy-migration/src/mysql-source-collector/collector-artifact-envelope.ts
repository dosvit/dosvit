import { Buffer } from 'node:buffer'
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import {
  type RetainedFeatureMigrationKey,
  retainedFeatureMigrationKeys,
} from '../migration-catalog-schema'
import type { JsonValue } from '../migration-model'
import { LegacySourceCollectorError } from './collector-error'

export const maximumEncryptedCollectorArtifactBytes = 768 * 1_024 * 1_024
const encryptedArtifactEnvelopeReserveBytes = 1 * 1_024 * 1_024
export const maximumCollectorArtifactPlaintextBytes = Math.floor(
  ((maximumEncryptedCollectorArtifactBytes -
    encryptedArtifactEnvelopeReserveBytes) *
    3) /
    4,
)
const maximumCollectorArtifactCiphertextBase64Characters =
  4 * Math.ceil(maximumCollectorArtifactPlaintextBytes / 3)

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const timestampSchema = z.string().datetime({ offset: true })
const identifierSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[0-9A-Za-z][0-9A-Za-z._:/+-]*$/u)
const sourceVersionSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[0-9A-Za-z][0-9A-Za-z._+-]*$/u)

const deletionScheduleSchema = z
  .object({
    format: z.literal('dosvit-legacy-mysql-deletion-schedule/v1'),
    retentionPolicyId: identifierSchema,
    deleteAfter: timestampSchema,
    disposal: z.literal('unlink-encrypted-artifact'),
  })
  .strict()

const artifactMetadataSchema = z
  .object({
    format: z.literal('dosvit-legacy-mysql-encrypted-metadata/v1'),
    artifactId: z.string().uuid(),
    contentKind: z.enum(['catalog-candidate', 'source-candidate']),
    featureKey: z.enum(retainedFeatureMigrationKeys),
    sourceVersion: sourceVersionSchema,
    createdAt: timestampSchema,
    plaintextByteLength: z
      .number()
      .int()
      .nonnegative()
      .max(maximumCollectorArtifactPlaintextBytes),
    plaintextSha256: checksumSchema,
    encryptionKeyId: identifierSchema,
    deletionSchedule: deletionScheduleSchema,
  })
  .strict()

const encryptedArtifactSchema = z
  .object({
    format: z.literal('dosvit-legacy-mysql-encrypted-artifact/v1'),
    metadata: artifactMetadataSchema,
    metadataChecksum: checksumSchema,
    encryption: z
      .object({
        algorithm: z.literal('aes-256-gcm'),
        nonceBase64: z.string().regex(/^[A-Za-z0-9+/]{16}$/u),
        authenticationTagBase64: z.string().regex(/^[A-Za-z0-9+/]{22}==$/u),
      })
      .strict(),
    ciphertextBase64: z
      .string()
      .min(1)
      .max(maximumCollectorArtifactCiphertextBase64Characters),
    ciphertextSha256: checksumSchema,
    artifactChecksum: checksumSchema,
  })
  .strict()

export type CollectorArtifactMetadata = z.infer<typeof artifactMetadataSchema>
export type EncryptedCollectorArtifact = z.infer<typeof encryptedArtifactSchema>

export type EncryptCollectorArtifactInput = {
  readonly content: string
  readonly contentKind: CollectorArtifactMetadata['contentKind']
  readonly featureKey: RetainedFeatureMigrationKey
  readonly sourceVersion: string
  readonly encryptionKeyId: string
  readonly retentionPolicyId: string
  readonly deleteAfter: string
  readonly now?: Date | undefined
}

const checksumBytes = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const isCanonicalBase64 = (value: string, byteLength?: number): boolean => {
  const bytes = Buffer.from(value, 'base64')
  return (
    bytes.toString('base64') === value &&
    (byteLength === undefined || bytes.byteLength === byteLength)
  )
}

const checksumArtifactComponents = (
  artifact: Omit<EncryptedCollectorArtifact, 'artifactChecksum'>,
): string =>
  checksumJson({
    format: artifact.format,
    metadataChecksum: artifact.metadataChecksum,
    algorithm: artifact.encryption.algorithm,
    nonceBase64: artifact.encryption.nonceBase64,
    authenticationTagBase64: artifact.encryption.authenticationTagBase64,
    ciphertextSha256: artifact.ciphertextSha256,
  } as JsonValue)

export const recomputeEncryptedCollectorArtifactChecksum = (
  artifact: Omit<EncryptedCollectorArtifact, 'artifactChecksum'>,
): string => checksumArtifactComponents(artifact)

const buildMetadata = (
  input: EncryptCollectorArtifactInput,
  plaintext: Uint8Array,
): CollectorArtifactMetadata => {
  const createdAt = (input.now ?? new Date()).toISOString()
  const metadata = artifactMetadataSchema.parse({
    format: 'dosvit-legacy-mysql-encrypted-metadata/v1',
    artifactId: randomUUID(),
    contentKind: input.contentKind,
    featureKey: input.featureKey,
    sourceVersion: input.sourceVersion,
    createdAt,
    plaintextByteLength: plaintext.byteLength,
    plaintextSha256: checksumBytes(plaintext),
    encryptionKeyId: input.encryptionKeyId,
    deletionSchedule: {
      format: 'dosvit-legacy-mysql-deletion-schedule/v1',
      retentionPolicyId: input.retentionPolicyId,
      deleteAfter: new Date(input.deleteAfter).toISOString(),
      disposal: 'unlink-encrypted-artifact',
    },
  })
  if (
    Date.parse(metadata.deletionSchedule.deleteAfter) <=
    Date.parse(metadata.createdAt)
  ) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_RETENTION_INVALID',
      'Collector deletion schedule must be later than artifact creation',
    )
  }
  return metadata
}

export const encryptCollectorArtifact = (
  input: EncryptCollectorArtifactInput,
  key: Uint8Array,
): EncryptedCollectorArtifact => {
  if (key.byteLength !== 32) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ENCRYPTION_KEY_INVALID',
      'Collector encryption key must contain exactly 32 bytes',
    )
  }

  const plaintext = Buffer.from(input.content, 'utf8')
  try {
    const metadata = buildMetadata(input, plaintext)
    const metadataChecksum = checksumJson(metadata as unknown as JsonValue)
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, nonce, {
      authTagLength: 16,
    })
    // The metadata checksum is authenticated data: public retention metadata
    // can be inspected, but any modification makes decryption fail closed.
    cipher.setAAD(Buffer.from(metadataChecksum, 'ascii'))
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])

    const unsigned = {
      format: 'dosvit-legacy-mysql-encrypted-artifact/v1' as const,
      metadata,
      metadataChecksum,
      encryption: {
        algorithm: 'aes-256-gcm' as const,
        nonceBase64: nonce.toString('base64'),
        authenticationTagBase64: cipher.getAuthTag().toString('base64'),
      },
      ciphertextBase64: ciphertext.toString('base64'),
      ciphertextSha256: checksumBytes(ciphertext),
    }
    return {
      ...unsigned,
      artifactChecksum: checksumArtifactComponents(unsigned),
    }
  } catch (error) {
    if (error instanceof LegacySourceCollectorError) throw error
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ARTIFACT_ENCRYPTION_FAILED',
      'Collector output could not be encrypted',
    )
  } finally {
    plaintext.fill(0)
  }
}

export const parseEncryptedCollectorArtifact = (
  input: unknown,
): EncryptedCollectorArtifact => {
  const artifact = encryptedArtifactSchema.parse(input)
  if (
    !isCanonicalBase64(artifact.encryption.nonceBase64, 12) ||
    !isCanonicalBase64(artifact.encryption.authenticationTagBase64, 16)
  ) {
    throw new Error('Encrypted collector artifact has non-canonical base64')
  }
  const ciphertext = Buffer.from(artifact.ciphertextBase64, 'base64')
  if (ciphertext.toString('base64') !== artifact.ciphertextBase64) {
    throw new Error('Encrypted collector artifact has non-canonical base64')
  }
  if (artifact.metadata.plaintextByteLength !== ciphertext.byteLength) {
    throw new Error('Encrypted collector artifact has an invalid byte length')
  }
  if (
    checksumJson(artifact.metadata as unknown as JsonValue) !==
    artifact.metadataChecksum
  ) {
    throw new Error('Encrypted collector artifact metadata checksum changed')
  }
  if (checksumBytes(ciphertext) !== artifact.ciphertextSha256) {
    throw new Error('Encrypted collector artifact ciphertext checksum changed')
  }
  const { artifactChecksum: _artifactChecksum, ...unsigned } = artifact
  if (checksumArtifactComponents(unsigned) !== artifact.artifactChecksum) {
    throw new Error('Encrypted collector artifact checksum changed')
  }
  if (
    Date.parse(artifact.metadata.deletionSchedule.deleteAfter) <=
    Date.parse(artifact.metadata.createdAt)
  ) {
    throw new Error('Encrypted collector artifact has an invalid schedule')
  }
  return artifact
}

export const decryptCollectorArtifactBytes = (
  artifact: EncryptedCollectorArtifact,
  key: Uint8Array,
): Buffer => {
  if (key.byteLength !== 32) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ENCRYPTION_KEY_INVALID',
      'Collector encryption key must contain exactly 32 bytes',
    )
  }
  let decryptedChunk: Buffer | null = null
  let finalChunk: Buffer | null = null
  try {
    const ciphertext = Buffer.from(artifact.ciphertextBase64, 'base64')
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(artifact.encryption.nonceBase64, 'base64'),
      { authTagLength: 16 },
    )
    decipher.setAAD(Buffer.from(artifact.metadataChecksum, 'ascii'))
    decipher.setAuthTag(
      Buffer.from(artifact.encryption.authenticationTagBase64, 'base64'),
    )
    decryptedChunk = decipher.update(ciphertext)
    finalChunk = decipher.final()
    const plaintext = Buffer.concat([decryptedChunk, finalChunk])
    if (
      plaintext.byteLength !== artifact.metadata.plaintextByteLength ||
      checksumBytes(plaintext) !== artifact.metadata.plaintextSha256
    ) {
      plaintext.fill(0)
      throw new Error('authenticated plaintext evidence changed')
    }
    return plaintext
  } catch {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ARTIFACT_AUTHENTICATION_FAILED',
      'Collector artifact could not be authenticated with the supplied key',
    )
  } finally {
    decryptedChunk?.fill(0)
    finalChunk?.fill(0)
  }
}
