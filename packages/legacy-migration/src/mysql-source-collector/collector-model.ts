import { z } from 'zod'
import { checksumJson } from '../canonical-json'
import type { RetainedFeatureMigrationKey } from '../migration-catalog-schema'
import type { JsonValue } from '../migration-model'
import { LegacySourceCollectorError } from './collector-error'

export type LegacyMysqlTls =
  | { readonly mode: 'disabled' }
  | {
      readonly mode: 'verify-identity'
      readonly certificateAuthority?: string | undefined
      readonly serverName?: string | undefined
    }

export type LegacyMysqlSshTunnel = {
  readonly host: string
  readonly port?: number
  readonly user?: string
  readonly identityFile?: string
}

export type LegacyMysqlConnectionConfig = {
  readonly host: string
  readonly port: number
  readonly user: string
  readonly password: string
  readonly database: string
  readonly tls: LegacyMysqlTls
  readonly connectTimeoutMs: number
  readonly jsonStrings?: boolean
  readonly sshTunnel?: LegacyMysqlSshTunnel | undefined
}

export type SourceCollectorLimits = {
  readonly queryTimeoutMs: number
  readonly maxCatalogRows: number
  readonly maxCatalogBytes: number
  readonly maxRowsPerQuery: number
  readonly maxTotalRows: number
  readonly maxBytesPerRow: number
  readonly maxTotalBytes: number
}

export const defaultSourceCollectorLimits = {
  queryTimeoutMs: 30_000,
  maxCatalogRows: 50_000,
  maxCatalogBytes: 32 * 1024 * 1024,
  maxRowsPerQuery: 500_000,
  maxTotalRows: 2_000_000,
  maxBytesPerRow: 2 * 1024 * 1024,
  maxTotalBytes: 512 * 1024 * 1024,
} as const satisfies SourceCollectorLimits

export type MysqlSessionMetadata = {
  readonly serverVersion: string
  readonly transactionIsolation: string
  readonly transactionReadOnly: true
  readonly sessionTimezone: string
  readonly systemTimezone: string
  readonly sqlMode: string
  readonly characterSetClient: string
  readonly characterSetConnection: string
  readonly collationConnection: string
}

export type MysqlCatalogTable = {
  readonly tableName: string
  readonly tableType: string
  readonly engine: string | null
  readonly tableCollation: string | null
}

export type MysqlCatalogColumn = {
  readonly tableName: string
  readonly ordinalPosition: number
  readonly columnName: string
  readonly dataType: string
  readonly columnType: string
  readonly nullable: boolean
  readonly columnDefault: JsonValue
  readonly extra: string
  readonly characterSetName: string | null
  readonly collationName: string | null
}

export type MysqlCatalogIndex = {
  readonly tableName: string
  readonly indexName: string
  readonly nonUnique: boolean
  readonly sequence: number
  readonly columnName: string | null
  readonly collation: string | null
  readonly prefixLength: number | null
  readonly nullable: boolean
  readonly indexType: string
}

export type MysqlCatalogForeignKey = {
  readonly constraintName: string
  readonly tableName: string
  readonly columnName: string
  readonly ordinalPosition: number
  readonly referencedTableName: string
  readonly referencedColumnName: string
  readonly updateRule: string
  readonly deleteRule: string
}

export type MysqlCatalog = {
  readonly tables: readonly MysqlCatalogTable[]
  readonly columns: readonly MysqlCatalogColumn[]
  readonly indexes: readonly MysqlCatalogIndex[]
  readonly foreignKeys: readonly MysqlCatalogForeignKey[]
}

export type SourceEvidence = {
  readonly legacyRepository: string
  readonly legacyTag: string
  readonly schemaDirectory: string
  readonly sourceEnvelope: string
  readonly sourceCommit?: string | undefined
  readonly schemaTreeFingerprint?: string | undefined
}

export type CollectorQuerySpec = {
  readonly key: string
  readonly sql: string
  readonly parameters: readonly (string | number | boolean | null)[]
  readonly maxRows: number
  readonly resultKind: 'records' | 'object-coordinates'
}

export type QueryEvidence = {
  readonly key: string
  readonly rowCount: number
  readonly byteCount: number
  readonly rowsChecksum: string
}

export type TableReviewDecision = {
  readonly tableName: string
  readonly disposition: 'source' | 'prisma-internal' | 'abandoned'
}

export type RelationOrientationReview = {
  readonly relationTable: string
  readonly leftColumn: string
  readonly leftReferences: string
  readonly rightColumn: string
  readonly rightReferences: string
}

export type MysqlTableRequirement = {
  readonly tableName: string
  readonly columns: readonly string[]
}

export type RelationReviewRequirement = {
  readonly relationTable: string
  readonly columns: readonly [string, string]
  readonly references: readonly [string, string]
  /** When present, each reference is fixed to the same-position physical column. */
  readonly requiredColumnReferences?: readonly [string, string] | undefined
}

export type ReviewedCatalogManifest = {
  readonly format: 'dosvit-legacy-mysql-catalog-review/v1'
  readonly decision: 'approved-for-candidate-export'
  readonly featureKey: RetainedFeatureMigrationKey
  readonly sourceVersion: string
  readonly sourceDatabase: string
  readonly descriptorChecksum: string
  readonly catalogChecksum: string
  readonly reviewedAt: string
  readonly reviewedBy: string
  readonly approvedObjectInventoryChecksum?: string | undefined
  readonly tables: readonly TableReviewDecision[]
  readonly relationOrientations: readonly RelationOrientationReview[]
}

export type CatalogInspection = {
  readonly format: 'dosvit-legacy-mysql-catalog-candidate/v1'
  readonly featureKey: RetainedFeatureMigrationKey
  readonly sourceVersion: string
  readonly sourceDatabase: string
  readonly capturedAt: string
  readonly descriptorChecksum: string
  readonly catalogChecksum: string
  readonly sourceEvidence: SourceEvidence
  readonly session: MysqlSessionMetadata
  readonly catalog: MysqlCatalog
}

export type CandidateBuildContext = {
  readonly municipalityId: string
  readonly featureAssignment: 'active' | 'inactive'
  readonly sourceDatabase: string
  readonly sourceVersion: string
  readonly capturedAt: string
  readonly catalog: MysqlCatalog
  readonly session: MysqlSessionMetadata
  readonly review: Pick<
    ReviewedCatalogManifest,
    'tables' | 'relationOrientations'
  >
  readonly objectInventory: LegacyObjectStorageInventory | null
  readonly rows: Readonly<Record<string, readonly Record<string, JsonValue>[]>>
  readonly queryEvidence: readonly QueryEvidence[]
}

export type ExecutableCollectorPlan = {
  readonly mode: 'candidate-export'
  readonly assemblerId: string
  readonly assemblerRevision: number
  readonly tables: readonly MysqlTableRequirement[]
  /** Endpoint pairs are known; the review decides which physical column is which. */
  readonly relations: readonly RelationReviewRequirement[]
  readonly objectInventory: 'none' | 'required'
  readonly queries: readonly CollectorQuerySpec[]
  readonly buildCandidate: (context: CandidateBuildContext) => unknown
}

export type CatalogOnlyCollectorPlan = {
  readonly mode: 'catalog-only'
  readonly reason: string
  readonly evidenceRequired: readonly string[]
}

export type CollectorVersionDescriptor = {
  readonly sourceVersion: string
  readonly evidence: SourceEvidence
  readonly plan: ExecutableCollectorPlan | CatalogOnlyCollectorPlan
}

export type SourceCandidateParser = (rawJson: string) => {
  readonly rawChecksum: string
  readonly source: unknown
}

export type FeatureCollectorDescriptor = {
  readonly featureKey: RetainedFeatureMigrationKey
  readonly versions: readonly CollectorVersionDescriptor[]
  readonly parseCandidateJson: SourceCandidateParser
}

export type SourceCandidate = {
  readonly inspection: CatalogInspection
  readonly queryEvidence: readonly QueryEvidence[]
  readonly coreAssignmentEvidenceChecksum: string
  readonly coreExportChecksum: string
  readonly rawChecksum: string
  readonly candidateJson: string
  readonly source: unknown
}

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const safeNameSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[\p{L}\p{N}_.:$@/+-]+$/u)
const timestampSchema = z.string().datetime({ offset: true })

const retainedFeatureKeySchema = z.enum([
  'appeals',
  'broadcasts',
  'budget-simulator',
  'calendar',
  'community-structure',
  'documents',
  'e-data-spending',
  'economic-profile',
  'enterprises-registry',
  'gender-equality',
  'invest-projects',
  'jobs',
  'landing',
  'links',
  'news',
  'open-budget',
  'participation-budget',
  'petitions',
  'prozorro-tenders',
  'public-discussions',
  'services',
  'static-pages',
  'survey',
])

const tableDecisionSchema = z
  .object({
    tableName: safeNameSchema,
    disposition: z.enum(['source', 'prisma-internal', 'abandoned']),
  })
  .strict()

const relationOrientationSchema = z
  .object({
    relationTable: safeNameSchema,
    leftColumn: safeNameSchema,
    leftReferences: safeNameSchema,
    rightColumn: safeNameSchema,
    rightReferences: safeNameSchema,
  })
  .strict()

const reviewedCatalogManifestSchema = z
  .object({
    format: z.literal('dosvit-legacy-mysql-catalog-review/v1'),
    decision: z.literal('approved-for-candidate-export'),
    featureKey: retainedFeatureKeySchema,
    sourceVersion: z.string().min(1).max(120),
    sourceDatabase: safeNameSchema,
    descriptorChecksum: checksumSchema,
    catalogChecksum: checksumSchema,
    reviewedAt: timestampSchema,
    reviewedBy: z.string().trim().min(1).max(200),
    approvedObjectInventoryChecksum: checksumSchema.optional(),
    tables: z.array(tableDecisionSchema).max(10_000),
    relationOrientations: z.array(relationOrientationSchema).max(10_000),
  })
  .strict()

const assertUnique = (values: readonly string[], description: string): void => {
  if (new Set(values).size !== values.length) {
    throw new Error(`Reviewed catalog has duplicate ${description}`)
  }
}

export const parseReviewedCatalogManifest = (
  input: unknown,
): ReviewedCatalogManifest => {
  const manifest = reviewedCatalogManifestSchema.parse(input)
  assertUnique(
    manifest.tables.map(({ tableName }) => tableName),
    'table decisions',
  )
  assertUnique(
    manifest.relationOrientations.map(({ relationTable }) => relationTable),
    'relation orientations',
  )
  return manifest
}

const objectCoordinateSchema = z
  .object({
    ownerKind: safeNameSchema,
    ownerId: z.string().min(1).max(500),
    field: safeNameSchema,
    storageKind: z.enum(['s3-compatible', 'legacy-path']),
    container: z.string().min(1).max(500),
    objectKey: z.string().min(1).max(4_096),
    versionId: z.string().min(1).max(1_000).optional(),
    byteSize: z.number().int().nonnegative().optional(),
    etag: z.string().min(1).max(500).optional(),
    sha256: checksumSchema.optional(),
    mediaType: z.string().min(1).max(500).optional(),
  })
  .strict()

export type LegacyObjectStorageCoordinate = z.infer<
  typeof objectCoordinateSchema
>

export const parseLegacyObjectStorageCoordinate = (
  input: unknown,
): LegacyObjectStorageCoordinate => objectCoordinateSchema.parse(input)

const objectInventorySchema = z
  .object({
    format: z.literal('dosvit-legacy-object-coordinate-inventory/v1'),
    featureKey: retainedFeatureKeySchema,
    municipalityId: z.string().uuid(),
    sourceVersion: z.string().min(1).max(120),
    sourceDatabase: safeNameSchema,
    capturedAt: timestampSchema,
    objects: z.array(objectCoordinateSchema).max(2_000_000),
    objectsChecksum: checksumSchema,
  })
  .strict()

export type LegacyObjectStorageInventory = z.infer<typeof objectInventorySchema>

export const parseLegacyObjectStorageInventory = (
  input: unknown,
): LegacyObjectStorageInventory => {
  const inventory = objectInventorySchema.parse(input)
  if (
    checksumJson(inventory.objects as JsonValue) !== inventory.objectsChecksum
  ) {
    throw new LegacySourceCollectorError(
      'MYSQL_OBJECT_INVENTORY_CHECKSUM_MISMATCH',
      'Legacy object coordinate inventory does not match its checksum',
    )
  }
  return inventory
}
