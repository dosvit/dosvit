import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'

import { createMunicipalityCandidateObjectConditionalS3Client } from './municipality-candidate-object-conditional-s3'
import {
  createPostgresMunicipalityCandidateObjectResetGuard,
  resetMunicipalityCandidateObjectPrefix,
} from './municipality-candidate-object-reset'
import { createPostgresMunicipalityFreshTargetAttemptLease } from './municipality-fresh-target-attempt-lease'

type Environment = Readonly<Record<string, string | undefined>>

const hasControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint <= 31 || codePoint === 127
  })

const required = (environment: Environment, name: string): string => {
  const value = environment[name]
  if (
    !value ||
    value !== value.trim() ||
    value.length > 16_384 ||
    hasControlCharacter(value)
  ) {
    throw new Error(`Invalid required candidate reset setting ${name}`)
  }
  return value
}

const boundedInteger = (
  environment: Environment,
  name: string,
  fallback: number,
  maximum: number,
): number => {
  const raw = environment[name]
  if (!raw) return fallback
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new Error(`Invalid candidate reset bound ${name}`)
  }
  return value
}

const jsonArtifact = async (
  environment: Environment,
  name: string,
): Promise<unknown> => {
  const configuredPath = required(environment, name)
  if (!isAbsolute(configuredPath)) {
    throw new Error(`${name} must be an absolute artifact path`)
  }
  const path = await realpath(configuredPath)
  const metadata = await stat(path)
  if (
    !metadata.isFile() ||
    metadata.size < 1 ||
    metadata.size > 64 * 1024 * 1024
  ) {
    throw new Error(`${name} is not a bounded regular artifact`)
  }
  return JSON.parse(await readFile(path, 'utf8')) as unknown
}

/**
 * Destructive operator boundary. Success emits only content-addressed reset
 * evidence; refusal deliberately omits underlying errors and credentials.
 */
export const runMunicipalityCandidateObjectReset = async (
  environment: Environment = process.env,
): Promise<
  Awaited<ReturnType<typeof resetMunicipalityCandidateObjectPrefix>>
> => {
  const platformDatabaseUrl = required(
    environment,
    'DOSVIT_CANDIDATE_RESET_PLATFORM_DATABASE_URL',
  )
  const platformUrl = new URL(platformDatabaseUrl)
  if (
    !['postgres:', 'postgresql:'].includes(platformUrl.protocol) ||
    !platformUrl.pathname.slice(1)
  ) {
    throw new Error('Candidate reset platform database URL is invalid')
  }
  const operationTimeoutMs = boundedInteger(
    environment,
    'DOSVIT_CANDIDATE_RESET_S3_TIMEOUT_MS',
    30_000,
    300_000,
  )
  const s3 = {
    endpoint: required(environment, 'DOSVIT_CANDIDATE_RESET_S3_ENDPOINT'),
    accessKeyId: required(environment, 'DOSVIT_CANDIDATE_RESET_S3_ACCESS_KEY'),
    secretAccessKey: required(
      environment,
      'DOSVIT_CANDIDATE_RESET_S3_SECRET_KEY',
    ),
    region: required(environment, 'DOSVIT_CANDIDATE_RESET_S3_REGION'),
    bucket: required(environment, 'DOSVIT_CANDIDATE_RESET_S3_BUCKET'),
    operationTimeoutMs,
  }
  const platform = {
    connectionString: platformDatabaseUrl,
    connectionTimeoutMillis: 5_000,
  }
  return resetMunicipalityCandidateObjectPrefix({
    bundle: await jsonArtifact(
      environment,
      'DOSVIT_CANDIDATE_RESET_BUNDLE_PATH',
    ),
    bundleChecksum: required(
      environment,
      'DOSVIT_CANDIDATE_RESET_BUNDLE_CHECKSUM',
    ),
    inventory: await jsonArtifact(
      environment,
      'DOSVIT_CANDIDATE_RESET_INVENTORY_PATH',
    ),
    confirmation: required(environment, 'DOSVIT_CANDIDATE_RESET_CONFIRMATION'),
    authorization: await jsonArtifact(
      environment,
      'DOSVIT_CANDIDATE_RESET_AUTHORIZATION_PATH',
    ),
    guard: createPostgresMunicipalityCandidateObjectResetGuard(platform),
    attemptLease: createPostgresMunicipalityFreshTargetAttemptLease(platform),
    client: createMunicipalityCandidateObjectConditionalS3Client(s3),
    limits: {
      maximumBytes: boundedInteger(
        environment,
        'DOSVIT_CANDIDATE_RESET_MAXIMUM_BYTES',
        1024 * 1024 * 1024,
        Number.MAX_SAFE_INTEGER,
      ),
      maximumObjectBytes: boundedInteger(
        environment,
        'DOSVIT_CANDIDATE_RESET_MAXIMUM_OBJECT_BYTES',
        256 * 1024 * 1024,
        1024 * 1024 * 1024,
      ),
      maximumObjects: boundedInteger(
        environment,
        'DOSVIT_CANDIDATE_RESET_MAXIMUM_OBJECTS',
        10_000,
        1_000_000,
      ),
    },
  })
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await runMunicipalityCandidateObjectReset()))
  } catch {
    console.error('Municipality candidate object reset refused')
    process.exitCode = 1
  }
}
