import { createHash } from 'node:crypto'
import {
  ObjectStorage,
  readImagorConfig,
  readObjectStorageConfig,
  type StoredObjectStat,
} from '@dosvit/storage'
import { createImagorUrl } from '@dosvit/storage/imagor'
import { localStorageEnvironment } from '@dosvit/storage/local-environment'
import {
  createDeterministicTestObjectBody,
  deterministicTestObjectSha256,
} from '@dosvit/stored-objects/test-fixture-content'
import { S3Client } from 'bun'
import { Client } from 'pg'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import { assertTestMunicipalitySeedTarget } from './seed-test-municipality'
import { testMunicipalities } from './test-municipality-fleet'

type StoredObjectRow = {
  readonly id: string
  readonly object_key: string
  readonly original_name: string
  readonly media_type: string
  readonly owner_feature: string
  readonly sha256: string
  readonly size_bytes: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
}

type ExpectedObject = {
  readonly municipalityId: string
  readonly id: string
  readonly objectKey: string
  readonly originalName: string
  readonly mediaType: string
  readonly ownerFeature: string
  readonly sha256: string
  readonly sizeBytes: number
  readonly state: StoredObjectRow['state']
}

const digest = (body: ArrayBuffer): string =>
  createHash('sha256').update(new Uint8Array(body)).digest('hex')

const maximumVariantCount = 10_000
const maximumOriginalCount = 10_000

const purgeUnexpectedTestMunicipalityOriginals = async (
  config: ReturnType<typeof readObjectStorageConfig>,
  expectedObjects: readonly ExpectedObject[],
): Promise<number> => {
  const client = new S3Client({
    endpoint: config.endpoint,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    region: config.region,
    bucket: config.bucket,
    virtualHostedStyle: false,
  })
  const expectedKeys = new Set(
    expectedObjects
      .filter(({ state }) => state === 'ready' || state === 'retired')
      .map(({ objectKey }) => objectKey),
  )
  const unexpectedKeys: string[] = []
  for (const municipality of testMunicipalities) {
    let continuationToken: string | undefined
    let hasMoreObjects = true
    while (hasMoreObjects) {
      const response = await client.list({
        prefix: `originals/${municipality.id}/`,
        maxKeys: 1_000,
        ...(continuationToken ? { continuationToken } : {}),
      })
      unexpectedKeys.push(
        ...(response.contents ?? [])
          .map(({ key }) => key)
          .filter((key) => !expectedKeys.has(key)),
      )
      if (unexpectedKeys.length > maximumOriginalCount) {
        throw new Error(
          `Refusing to delete more than ${maximumOriginalCount} unexpected local test originals`,
        )
      }
      hasMoreObjects = response.isTruncated === true
      if (!hasMoreObjects) continue
      if (!response.nextContinuationToken) {
        throw new Error('Truncated original listing omitted its cursor')
      }
      continuationToken = response.nextContinuationToken
    }
  }

  for (const key of unexpectedKeys) {
    const response = await fetch(
      client.presign(key, { method: 'DELETE', expiresIn: 60 }),
      { method: 'DELETE' },
    )
    if (!response.ok && response.status !== 404) {
      await response.body?.cancel()
      throw new Error(
        `Unexpected local test original ${key} could not be removed (HTTP ${response.status})`,
      )
    }
  }
  return unexpectedKeys.length
}

const purgeTestMunicipalityVariants = async (
  config: ReturnType<typeof readObjectStorageConfig>,
): Promise<number> => {
  const client = new S3Client({
    endpoint: config.endpoint,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    region: config.region,
    bucket: config.bucket,
    virtualHostedStyle: false,
  })
  const municipalitySegments = testMunicipalities.map(({ id }) => `/${id}/`)
  const variantKeys: string[] = []
  let continuationToken: string | undefined
  let hasMoreVariants = true

  while (hasMoreVariants) {
    const response = await client.list({
      prefix: 'variants/',
      maxKeys: 1_000,
      ...(continuationToken ? { continuationToken } : {}),
    })
    variantKeys.push(
      ...(response.contents ?? [])
        .map(({ key }) => key)
        .filter((key) =>
          municipalitySegments.some((segment) => key.includes(segment)),
        ),
    )
    if (variantKeys.length > maximumVariantCount) {
      throw new Error(
        `Refusing to delete more than ${maximumVariantCount} local test image variants`,
      )
    }
    hasMoreVariants = response.isTruncated === true
    if (!hasMoreVariants) continue
    if (!response.nextContinuationToken) {
      throw new Error('Truncated image variant listing omitted its cursor')
    }
    continuationToken = response.nextContinuationToken
  }

  for (const key of variantKeys) {
    const response = await fetch(
      client.presign(key, { method: 'DELETE', expiresIn: 60 }),
      { method: 'DELETE' },
    )
    if (!response.ok && response.status !== 404) {
      await response.body?.cancel()
      throw new Error(
        `Local image variant ${key} could not be removed (HTTP ${response.status})`,
      )
    }
  }

  return variantKeys.length
}

const readWebpDimensions = (
  body: ArrayBuffer,
): { readonly height: number; readonly width: number } => {
  const bytes = new Uint8Array(body)
  const view = new DataView(body)
  const ascii = (start: number, end: number): string =>
    Buffer.from(bytes.subarray(start, end)).toString('ascii')
  if (ascii(0, 4) !== 'RIFF' || ascii(8, 12) !== 'WEBP') {
    throw new Error('Imagor returned an invalid WebP container')
  }

  const chunk = ascii(12, 16)
  if (chunk === 'VP8 ') {
    return {
      width: view.getUint16(26, true) & 0x3fff,
      height: view.getUint16(28, true) & 0x3fff,
    }
  }
  if (chunk === 'VP8L') {
    return {
      width: 1 + (bytes[21] ?? 0) + (((bytes[22] ?? 0) & 0x3f) << 8),
      height:
        1 +
        (((bytes[22] ?? 0) & 0xc0) >> 6) +
        ((bytes[23] ?? 0) << 2) +
        (((bytes[24] ?? 0) & 0x0f) << 10),
    }
  }
  if (chunk === 'VP8X') {
    const readUint24 = (offset: number): number =>
      (bytes[offset] ?? 0) +
      ((bytes[offset + 1] ?? 0) << 8) +
      ((bytes[offset + 2] ?? 0) << 16)
    return {
      width: 1 + readUint24(24),
      height: 1 + readUint24(27),
    }
  }

  throw new Error(`Imagor returned an unsupported WebP chunk ${chunk}`)
}

const fetchObject = async (
  storage: ObjectStorage,
  object: ExpectedObject,
): Promise<{ readonly body: ArrayBuffer; readonly stat: StoredObjectStat }> => {
  const response = await fetch(
    storage.createDownloadUrl(object.municipalityId, object.objectKey, 60),
  )
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(
      `Seeded object ${object.objectKey} returned HTTP ${response.status}`,
    )
  }
  return {
    body: await response.arrayBuffer(),
    stat: await storage.stat(object.municipalityId, object.objectKey),
  }
}

const objectMatches = async (
  storage: ObjectStorage,
  object: ExpectedObject,
): Promise<boolean> => {
  if (!(await storage.exists(object.municipalityId, object.objectKey))) {
    return false
  }
  const current = await fetchObject(storage, object)
  return (
    current.body.byteLength === object.sizeBytes &&
    current.stat.size === object.sizeBytes &&
    current.stat.mediaType === object.mediaType &&
    digest(current.body) === object.sha256
  )
}

const loadExpectedObjects = async (): Promise<readonly ExpectedObject[]> => {
  const config = loadLocalDatabaseConfig()
  assertTestMunicipalitySeedTarget(config)
  const result: ExpectedObject[] = []

  for (const [index, municipality] of testMunicipalities.entries()) {
    const identity = config.testTenants[index]
    if (!identity) {
      throw new Error(
        `Missing test database for fictional municipality ${municipality.key}`,
      )
    }
    const client = new Client({
      connectionString: buildDatabaseUrl(config, identity),
      application_name: 'dosvit-test-object-storage-seeder',
      connectionTimeoutMillis: 5_000,
    })
    await client.connect()
    try {
      const rows = await client.query<StoredObjectRow>(`
        select
          id::text,
          object_key,
          original_name,
          media_type,
          owner_feature,
          sha256,
          size_bytes::text,
          state
        from stored_objects
        order by owner_feature, id
      `)
      for (const row of rows.rows) {
        const sizeBytes = Number(row.size_bytes)
        if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) {
          throw new Error(`Invalid fixture object size for ${row.id}`)
        }
        result.push({
          municipalityId: municipality.id,
          id: row.id,
          objectKey: row.object_key,
          originalName: row.original_name,
          mediaType: row.media_type,
          ownerFeature: row.owner_feature,
          sha256: row.sha256,
          sizeBytes,
          state: row.state,
        })
      }
    } finally {
      await client.end()
    }
  }

  return result
}

const storageConfig = readObjectStorageConfig(
  localStorageEnvironment(process.env),
)
const imagorConfig = readImagorConfig(localStorageEnvironment(process.env))
/*
 * The same opt-in the database seeder uses for a non-loopback PostgreSQL host
 * (`assertTestMunicipalitySeedTarget`). This seeder deletes every unexpected
 * original under the fictional municipalities, so pointing it at a bucket
 * somebody else owns has to stay a deliberate act — but a container network,
 * where the gateway answers to `versity` rather than to `127.0.0.1`, is the
 * isolated test environment the flag was written for.
 */
const endpointHostname = new URL(storageConfig.endpoint).hostname
if (
  endpointHostname !== 'localhost' &&
  endpointHostname !== '127.0.0.1' &&
  endpointHostname !== '[::1]' &&
  process.env.DOSVIT_ALLOW_REMOTE_TEST_SEED !== 'true'
) {
  throw new Error(
    'Refusing to seed a non-loopback S3 endpoint. Set DOSVIT_ALLOW_REMOTE_TEST_SEED=true only for an isolated test environment.',
  )
}

const storage = new ObjectStorage(storageConfig)
const objects = await loadExpectedObjects()
const removedUnexpectedOriginals =
  await purgeUnexpectedTestMunicipalityOriginals(storageConfig, objects)
let created = 0
let refreshed = 0
let unchanged = 0
let removed = 0
const removedVariants = await purgeTestMunicipalityVariants(storageConfig)

for (const object of objects) {
  if (object.state === 'pending' || object.state === 'deleted') {
    if (await storage.exists(object.municipalityId, object.objectKey)) {
      await storage.delete(object.municipalityId, object.objectKey)
      removed += 1
    }
    continue
  }

  const identity = {
    objectId: object.id,
    ownerFeature: object.ownerFeature,
    originalName: object.originalName,
    mediaType: object.mediaType,
    sizeBytes: object.sizeBytes,
  }
  const expectedSha256 = deterministicTestObjectSha256(identity)
  if (expectedSha256 !== object.sha256) {
    throw new Error(
      `Fixture metadata for ${object.objectKey} does not match its deterministic test bytes`,
    )
  }

  const exists = await storage.exists(object.municipalityId, object.objectKey)
  if (exists && (await objectMatches(storage, object))) {
    unchanged += 1
    continue
  }
  if (exists) {
    await storage.delete(object.municipalityId, object.objectKey)
    refreshed += 1
  } else {
    created += 1
  }

  const bytes = createDeterministicTestObjectBody(identity)
  const body = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer
  await storage.putOriginal(
    object.municipalityId,
    object.objectKey,
    body,
    object.mediaType,
  )
  if (!(await objectMatches(storage, object))) {
    throw new Error(`Object ${object.objectKey} failed post-seed verification`)
  }
}

const representativeImages = new Map<string, ExpectedObject>()
for (const object of objects) {
  if (
    object.state === 'ready' &&
    object.mediaType.startsWith('image/') &&
    !representativeImages.has(object.mediaType)
  ) {
    representativeImages.set(object.mediaType, object)
  }
}
for (const object of representativeImages.values()) {
  const response = await fetch(
    createImagorUrl(imagorConfig, object.municipalityId, object.objectKey, {
      width: 320,
      height: 240,
      mode: 'fit-in',
      format: 'webp',
      quality: 80,
    }),
  )
  if (
    !response.ok ||
    response.headers.get('content-type')?.split(';', 1)[0] !== 'image/webp'
  ) {
    await response.body?.cancel()
    throw new Error(
      `Imagor could not transform deterministic ${object.mediaType} fixture ${object.objectKey}`,
    )
  }
  const transformed = await response.arrayBuffer()
  const dimensions = readWebpDimensions(transformed)
  if (dimensions.width <= 1 || dimensions.height <= 1) {
    throw new Error(
      `Imagor returned a placeholder-sized ${dimensions.width}x${dimensions.height} variant for ${object.objectKey}`,
    )
  }
}

console.log(
  `Seeded deterministic object bytes for ${testMunicipalities.length} fictional municipalities: ${created} created, ${refreshed} refreshed, ${unchanged} unchanged, ${removed} non-ready removed, ${removedVariants} stale image variants removed; ${representativeImages.size} image formats transformed by Imagor.`,
  `Removed ${removedUnexpectedOriginals} unexpected fictional-municipality originals.`,
)
