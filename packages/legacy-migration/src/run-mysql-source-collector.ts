import { Buffer } from 'node:buffer'
import { readFile, stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'

import { z } from 'zod'
import {
  preflightEncryptedCollectorArtifactOutput,
  writeEncryptedCollectorArtifact,
} from './mysql-source-collector/collector-artifact-store'
import { LegacySourceCollectorError } from './mysql-source-collector/collector-error'
import type { LegacyMysqlConnectionConfig } from './mysql-source-collector/collector-model'
import {
  parseLegacyObjectStorageInventory,
  parseReviewedCatalogManifest,
} from './mysql-source-collector/collector-model'
import { selectLegacySourceCollector } from './mysql-source-collector/collector-registry'
import { readMysqlSshTunnel } from './mysql-source-collector/mysql-ssh-tunnel'
import { readMysqlTlsServerName } from './mysql-source-collector/mysql-tls-identity'
import {
  collectLegacySourceCandidate,
  inspectLegacySourceCatalog,
} from './mysql-source-collector/snapshot-engine'

const requiredEnvironment = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ENV_REQUIRED',
      `Required source collector variable is missing: ${name}`,
    )
  }
  return value
}

const boundedEnvironment = (
  name: string,
  schema: z.ZodType<string>,
): string => {
  const value = requiredEnvironment(name)
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ENV_INVALID',
      `Source collector variable has an invalid value: ${name}`,
    )
  }
  return parsed.data
}

const passwordEnvironment = (): string => {
  const value = process.env.DOSVIT_MYSQL_PASSWORD
  if (!value || value.length > 4_096) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ENV_INVALID',
      'Source collector password is missing or invalid',
    )
  }
  return value
}

const hostEnvironment = (): string =>
  boundedEnvironment(
    'DOSVIT_MYSQL_HOST',
    z
      .string()
      .max(253)
      .regex(/^[0-9A-Za-z.:[\]-]+$/u),
  )

const databaseEnvironment = (): string =>
  boundedEnvironment(
    'DOSVIT_MYSQL_DATABASE',
    z
      .string()
      .max(64)
      .regex(/^[0-9A-Za-z_$-]+$/u),
  )

const portEnvironment = (): number => {
  const raw = requiredEnvironment('DOSVIT_MYSQL_PORT')
  if (!/^\d{1,5}$/u.test(raw)) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PORT_INVALID',
      'DOSVIT_MYSQL_PORT must be an integer TCP port',
    )
  }
  const port = Number(raw)
  if (port < 1 || port > 65_535) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PORT_INVALID',
      'DOSVIT_MYSQL_PORT must be an integer TCP port',
    )
  }
  return port
}

const absoluteOutputPath = (): string => {
  const path = requiredEnvironment('DOSVIT_MYSQL_COLLECTOR_OUTPUT_PATH')
  if (!isAbsolute(path)) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_OUTPUT_PATH_INVALID',
      'Collector output path must be absolute',
    )
  }
  return path
}

const readBoundedTextFile = async (input: {
  readonly path: string
  readonly maxBytes: number
  readonly code: string
  readonly message: string
}): Promise<string> => {
  try {
    const metadata = await stat(input.path)
    if (!metadata.isFile() || metadata.size > input.maxBytes) {
      throw new Error('bounded input is not a regular file within its cap')
    }
    const contents = await readFile(input.path, 'utf8')
    if (Buffer.byteLength(contents, 'utf8') > input.maxBytes) {
      throw new Error('bounded input changed while being read')
    }
    return contents
  } catch {
    throw new LegacySourceCollectorError(input.code, input.message)
  }
}

const tlsConfiguration = async (
  host: string,
  sshTunnel: LegacyMysqlConnectionConfig['sshTunnel'],
): Promise<LegacyMysqlConnectionConfig['tls']> => {
  const mode = requiredEnvironment('DOSVIT_MYSQL_TLS_MODE')
  if (mode === 'disabled') {
    if (!sshTunnel && !['127.0.0.1', '::1', 'localhost'].includes(host)) {
      throw new LegacySourceCollectorError(
        'MYSQL_COLLECTOR_TLS_REQUIRED',
        'MySQL without TLS requires SSH forwarding or a loopback connection',
      )
    }
    return { mode }
  }
  if (mode !== 'verify-identity') {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_TLS_MODE_INVALID',
      'DOSVIT_MYSQL_TLS_MODE must be disabled or verify-identity',
    )
  }
  const serverName = readMysqlTlsServerName(
    host,
    'DOSVIT_MYSQL',
    Boolean(sshTunnel),
  )
  const caPath = process.env.DOSVIT_MYSQL_TLS_CA_PATH?.trim()
  if (!caPath) return { mode, serverName }
  if (!isAbsolute(caPath)) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_TLS_CA_PATH_INVALID',
      'MySQL certificate-authority path must be absolute',
    )
  }
  const certificateAuthority = await readBoundedTextFile({
    path: caPath,
    maxBytes: 1024 * 1024,
    code: 'MYSQL_COLLECTOR_TLS_CA_UNREADABLE',
    message: 'MySQL certificate authority could not be read',
  })
  return { mode, certificateAuthority, serverName }
}

const connectionConfiguration =
  async (): Promise<LegacyMysqlConnectionConfig> => {
    const host = hostEnvironment()
    const sshTunnel = readMysqlSshTunnel('DOSVIT_MYSQL')
    return {
      host,
      port: portEnvironment(),
      user: boundedEnvironment('DOSVIT_MYSQL_USER', z.string().max(128)),
      password: passwordEnvironment(),
      database: databaseEnvironment(),
      tls: await tlsConfiguration(host, sshTunnel),
      connectTimeoutMs: 10_000,
      sshTunnel,
    }
  }

const readReviewedManifest = async (path: string) => {
  if (!isAbsolute(path)) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_REVIEW_PATH_INVALID',
      'Reviewed catalog manifest path must be absolute',
    )
  }
  const raw = await readBoundedTextFile({
    path,
    maxBytes: 4 * 1024 * 1024,
    code: 'MYSQL_COLLECTOR_REVIEW_UNREADABLE',
    message: 'Reviewed catalog manifest could not be read',
  })
  try {
    return parseReviewedCatalogManifest(JSON.parse(raw) as unknown)
  } catch {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_REVIEW_INVALID',
      'Reviewed catalog manifest is unreadable or invalid',
    )
  }
}

const readObjectInventory = async (path: string) => {
  if (!isAbsolute(path)) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_OBJECT_INVENTORY_PATH_INVALID',
      'Object-coordinate inventory path must be absolute',
    )
  }
  const raw = await readBoundedTextFile({
    path,
    maxBytes: 256 * 1024 * 1024,
    code: 'MYSQL_COLLECTOR_OBJECT_INVENTORY_UNREADABLE',
    message: 'Object-coordinate inventory could not be read',
  })
  try {
    return parseLegacyObjectStorageInventory(JSON.parse(raw) as unknown)
  } catch {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_OBJECT_INVENTORY_INVALID',
      'Object-coordinate inventory is invalid',
    )
  }
}

const readCoreAssignmentEvidence = async (path: string): Promise<unknown> => {
  if (!isAbsolute(path)) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_CORE_ASSIGNMENT_PATH_INVALID',
      'Core assignment evidence path must be absolute',
    )
  }
  const raw = await readBoundedTextFile({
    path,
    maxBytes: 16 * 1024 * 1024,
    code: 'MYSQL_COLLECTOR_CORE_ASSIGNMENT_UNREADABLE',
    message: 'Core assignment evidence could not be read',
  })
  try {
    return JSON.parse(raw) as unknown
  } catch {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_CORE_ASSIGNMENT_INVALID',
      'Core assignment evidence is not valid JSON',
    )
  }
}

const artifactProtectionEnvironment = (): {
  readonly keyPath: string
  readonly encryptionKeyId: string
  readonly retentionPolicyId: string
  readonly deleteAfter: string
} => {
  const keyPath = requiredEnvironment(
    'DOSVIT_MYSQL_COLLECTOR_ENCRYPTION_KEY_PATH',
  )
  if (!isAbsolute(keyPath)) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ENCRYPTION_KEY_PATH_INVALID',
      'Collector encryption key path must be absolute',
    )
  }
  const identifier = z
    .string()
    .min(1)
    .max(200)
    .regex(/^[0-9A-Za-z][0-9A-Za-z._:/+-]*$/u)
  const deleteAfter = boundedEnvironment(
    'DOSVIT_MYSQL_COLLECTOR_DELETE_AFTER',
    z.string().datetime({ offset: true }),
  )
  if (Date.parse(deleteAfter) <= Date.now()) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_RETENTION_INVALID',
      'Collector deletion schedule must be in the future',
    )
  }
  return {
    keyPath,
    encryptionKeyId: boundedEnvironment(
      'DOSVIT_MYSQL_COLLECTOR_ENCRYPTION_KEY_ID',
      identifier,
    ),
    retentionPolicyId: boundedEnvironment(
      'DOSVIT_MYSQL_COLLECTOR_RETENTION_POLICY_ID',
      identifier,
    ),
    deleteAfter,
  }
}

const modeEnvironment = (): 'catalog' | 'candidate' => {
  const mode = requiredEnvironment('DOSVIT_MYSQL_COLLECTOR_MODE')
  if (mode !== 'catalog' && mode !== 'candidate') {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_MODE_INVALID',
      'DOSVIT_MYSQL_COLLECTOR_MODE must be catalog or candidate',
    )
  }
  return mode
}

const main = async (): Promise<void> => {
  const mode = modeEnvironment()
  const featureKey = requiredEnvironment('DOSVIT_MYSQL_FEATURE_KEY')
  const sourceVersion = requiredEnvironment('DOSVIT_MYSQL_SOURCE_VERSION')
  const selected = selectLegacySourceCollector(featureKey, sourceVersion)
  const outputPath = absoluteOutputPath()
  const protection = artifactProtectionEnvironment()
  // Fail before opening MySQL if the private key or immutable output boundary
  // cannot support an encrypted artifact.
  await preflightEncryptedCollectorArtifactOutput({
    outputPath,
    keyPath: protection.keyPath,
  })
  const config = await connectionConfiguration()

  if (mode === 'catalog') {
    const inspection = await inspectLegacySourceCatalog({
      config,
      ...selected,
    })
    const artifact = await writeEncryptedCollectorArtifact({
      outputPath,
      ...protection,
      content: `${JSON.stringify(inspection, null, 2)}\n`,
      contentKind: 'catalog-candidate',
      featureKey: inspection.featureKey,
      sourceVersion: inspection.sourceVersion,
    })
    console.log(
      JSON.stringify({
        status: 'catalog-candidate-encrypted',
        featureKey: inspection.featureKey,
        sourceVersion: inspection.sourceVersion,
        descriptorChecksum: inspection.descriptorChecksum,
        catalogChecksum: inspection.catalogChecksum,
        tableCount: inspection.catalog.tables.length,
        columnCount: inspection.catalog.columns.length,
        artifact,
      }),
    )
    return
  }

  const municipalityId = z
    .string()
    .uuid()
    .parse(requiredEnvironment('DOSVIT_MYSQL_MUNICIPALITY_ID'))
  const municipalityKey = boundedEnvironment(
    'DOSVIT_MYSQL_MUNICIPALITY_KEY',
    z
      .string()
      .max(120)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
  )
  const assignmentEvidence = await readCoreAssignmentEvidence(
    requiredEnvironment('DOSVIT_MYSQL_CORE_ASSIGNMENT_EVIDENCE_PATH'),
  )
  const review = await readReviewedManifest(
    requiredEnvironment('DOSVIT_MYSQL_CATALOG_REVIEW_PATH'),
  )
  const objectInventoryPath =
    process.env.DOSVIT_MYSQL_OBJECT_INVENTORY_PATH?.trim()
  const requiresObjectInventory =
    selected.descriptor.plan.mode === 'candidate-export' &&
    selected.descriptor.plan.objectInventory === 'required'
  if (requiresObjectInventory && !objectInventoryPath) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_OBJECT_INVENTORY_REQUIRED',
      'This source collector requires DOSVIT_MYSQL_OBJECT_INVENTORY_PATH',
    )
  }
  if (!requiresObjectInventory && objectInventoryPath) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_OBJECT_INVENTORY_UNEXPECTED',
      'This source collector does not accept an object inventory',
    )
  }
  const objectInventory = objectInventoryPath
    ? await readObjectInventory(objectInventoryPath)
    : undefined
  const candidate = await collectLegacySourceCandidate({
    config,
    ...selected,
    municipalityId,
    municipalityKey,
    assignmentEvidence,
    review,
    ...(objectInventory ? { objectInventory } : {}),
  })
  const artifact = await writeEncryptedCollectorArtifact({
    outputPath,
    ...protection,
    content: candidate.candidateJson,
    contentKind: 'source-candidate',
    featureKey: candidate.inspection.featureKey,
    sourceVersion: candidate.inspection.sourceVersion,
  })
  console.log(
    JSON.stringify({
      status: 'source-candidate-encrypted',
      featureKey: candidate.inspection.featureKey,
      sourceVersion: candidate.inspection.sourceVersion,
      descriptorChecksum: candidate.inspection.descriptorChecksum,
      catalogChecksum: candidate.inspection.catalogChecksum,
      coreAssignmentEvidenceChecksum: candidate.coreAssignmentEvidenceChecksum,
      coreExportChecksum: candidate.coreExportChecksum,
      rawChecksum: candidate.rawChecksum,
      queries: candidate.queryEvidence,
      artifact,
    }),
  )
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const failure =
      error instanceof LegacySourceCollectorError
        ? { code: error.code, message: error.message }
        : {
            code: 'MYSQL_SOURCE_COLLECTOR_FAILED',
            message: 'Legacy source collector failed with a safe error',
          }
    console.error(JSON.stringify({ status: 'failed', ...failure }))
    process.exitCode = 1
  })
}
