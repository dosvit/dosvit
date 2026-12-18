const DEFAULT_MAX_OBJECT_BYTES = 256 * 1024 * 1024
const DEFAULT_MAX_INVENTORY_OBJECTS = 10_000
const DEFAULT_MAX_INVENTORY_BYTES = 1024 * 1024 * 1024
const DEFAULT_OPERATION_TIMEOUT_MS = 30_000

type Environment = Readonly<Record<string, string | undefined>>

export type LegacyS3Connection = {
  readonly accessKeyId: string
  readonly endpoint: string
  readonly region: string
  readonly secretAccessKey: string
}

export type LegacyS3ObjectTransferConfig = {
  readonly source: LegacyS3Connection & {
    readonly bucketsByStorageArea: ReadonlyMap<string, string>
    readonly defaultBucket?: string
  }
  readonly target: LegacyS3Connection & { readonly bucket: string }
  readonly limits: {
    readonly maxInventoryBytes: number
    readonly maxInventoryObjects: number
    readonly maxObjectBytes: number
    readonly operationTimeoutMs: number
  }
}

export class LegacyS3ConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LegacyS3ConfigurationError'
  }
}

const requiredValue = (environment: Environment, name: string): string => {
  const value = environment[name]
  if (!value || value.trim() === '') {
    throw new LegacyS3ConfigurationError(`${name} is required`)
  }
  if (value !== value.trim()) {
    throw new LegacyS3ConfigurationError(
      `${name} must not contain surrounding whitespace`,
    )
  }
  if (value.length > 4_096) {
    throw new LegacyS3ConfigurationError(`${name} is too long`)
  }
  return value
}

const endpoint = (environment: Environment, name: string): string => {
  const value = requiredValue(environment, name)
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new LegacyS3ConfigurationError(`${name} must be an absolute HTTP URL`)
  }
  const hasUnsupportedParts =
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.search !== '' ||
    parsed.hash !== '' ||
    (parsed.pathname !== '' && parsed.pathname !== '/')
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    hasUnsupportedParts
  ) {
    throw new LegacyS3ConfigurationError(
      `${name} must be an origin URL without credentials, path, query, or hash`,
    )
  }
  return parsed.origin
}

const bucketPattern = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/u
const ipv4AddressPattern = /^\d{1,3}(?:\.\d{1,3}){3}$/u
const parseBucket = (value: unknown, name: string): string => {
  if (
    typeof value !== 'string' ||
    !bucketPattern.test(value) ||
    value.includes('..') ||
    ipv4AddressPattern.test(value)
  ) {
    throw new LegacyS3ConfigurationError(
      `${name} must be a valid S3-compatible bucket name`,
    )
  }
  return value
}

const hasControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint <= 31 || codePoint === 127
  })

const sourceBuckets = (
  environment: Environment,
): ReadonlyMap<string, string> => {
  const name = 'DOSVIT_MIGRATION_SOURCE_S3_BUCKETS_JSON'
  let raw: unknown
  try {
    raw = JSON.parse(requiredValue(environment, name)) as unknown
  } catch (error) {
    if (error instanceof LegacyS3ConfigurationError) throw error
    throw new LegacyS3ConfigurationError(`${name} must be valid JSON`)
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new LegacyS3ConfigurationError(
      `${name} must be an object mapping storage areas to buckets`,
    )
  }
  const entries = Object.entries(raw)
  if (entries.length === 0 || entries.length > 1_000) {
    throw new LegacyS3ConfigurationError(
      `${name} must contain between 1 and 1000 mappings`,
    )
  }
  const buckets = new Map<string, string>()
  for (const [storageArea, bucket] of entries) {
    if (
      storageArea.length === 0 ||
      storageArea.length > 200 ||
      storageArea !== storageArea.trim() ||
      hasControlCharacter(storageArea)
    ) {
      throw new LegacyS3ConfigurationError(
        `${name} contains an invalid storage-area key`,
      )
    }
    buckets.set(storageArea, parseBucket(bucket, `${name}.${storageArea}`))
  }
  return buckets
}

const boundedInteger = (input: {
  readonly defaultValue: number
  readonly environment: Environment
  readonly maximum: number
  readonly minimum: number
  readonly name: string
}): number => {
  const raw = input.environment[input.name]?.trim()
  if (!raw) return input.defaultValue
  const value = Number(raw)
  if (
    !Number.isSafeInteger(value) ||
    value < input.minimum ||
    value > input.maximum
  ) {
    throw new LegacyS3ConfigurationError(
      `${input.name} must be an integer between ${input.minimum} and ${input.maximum}`,
    )
  }
  return value
}

const connection = (
  environment: Environment,
  prefix: 'DOSVIT_MIGRATION_SOURCE_S3' | 'DOSVIT_MIGRATION_TARGET_S3',
): LegacyS3Connection => {
  const regionName = `${prefix}_REGION`
  const region = requiredValue(environment, regionName)
  if (!/^[a-z0-9][a-z0-9._-]{0,127}$/iu.test(region)) {
    throw new LegacyS3ConfigurationError(`${regionName} is invalid`)
  }
  return {
    endpoint: endpoint(environment, `${prefix}_ENDPOINT`),
    region,
    accessKeyId: requiredValue(environment, `${prefix}_ACCESS_KEY`),
    secretAccessKey: requiredValue(environment, `${prefix}_SECRET_KEY`),
  }
}

export const readLegacySourceS3Config = (
  environment: Environment,
  municipalityBucket?: string,
): LegacyS3ObjectTransferConfig['source'] => {
  const source = connection(environment, 'DOSVIT_MIGRATION_SOURCE_S3')
  if (
    municipalityBucket !== undefined &&
    environment.DOSVIT_MIGRATION_SOURCE_S3_BUCKETS_JSON === undefined
  ) {
    return {
      ...source,
      bucketsByStorageArea: new Map(),
      defaultBucket: parseBucket(
        municipalityBucket,
        'Derived municipality source bucket',
      ),
    }
  }
  return { ...source, bucketsByStorageArea: sourceBuckets(environment) }
}

export const readLegacyTargetS3Config = (
  environment: Environment,
): LegacyS3ObjectTransferConfig['target'] => ({
  ...connection(environment, 'DOSVIT_MIGRATION_TARGET_S3'),
  bucket: parseBucket(
    requiredValue(environment, 'DOSVIT_MIGRATION_TARGET_S3_BUCKET'),
    'DOSVIT_MIGRATION_TARGET_S3_BUCKET',
  ),
})

export const readLegacyS3Limits = (
  environment: Environment,
): LegacyS3ObjectTransferConfig['limits'] => ({
  maxObjectBytes: boundedInteger({
    environment,
    name: 'DOSVIT_MIGRATION_S3_MAX_OBJECT_BYTES',
    minimum: 1,
    maximum: 1024 * 1024 * 1024,
    defaultValue: DEFAULT_MAX_OBJECT_BYTES,
  }),
  maxInventoryObjects: boundedInteger({
    environment,
    name: 'DOSVIT_MIGRATION_S3_MAX_INVENTORY_OBJECTS',
    minimum: 1,
    maximum: 100_000,
    defaultValue: DEFAULT_MAX_INVENTORY_OBJECTS,
  }),
  maxInventoryBytes: boundedInteger({
    environment,
    name: 'DOSVIT_MIGRATION_S3_MAX_INVENTORY_BYTES',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    defaultValue: DEFAULT_MAX_INVENTORY_BYTES,
  }),
  operationTimeoutMs: boundedInteger({
    environment,
    name: 'DOSVIT_MIGRATION_S3_OPERATION_TIMEOUT_MS',
    minimum: 1_000,
    maximum: 300_000,
    defaultValue: DEFAULT_OPERATION_TIMEOUT_MS,
  }),
})

export const readLegacyS3ObjectTransferConfig = (
  environment: Environment,
): LegacyS3ObjectTransferConfig => ({
  source: readLegacySourceS3Config(environment),
  target: readLegacyTargetS3Config(environment),
  limits: readLegacyS3Limits(environment),
})
