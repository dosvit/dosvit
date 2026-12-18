/** Strict one-municipality importer for the authoritative Economic Profile beta.5 graph. */

import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { dryRunOnlyMigrationControls } from '../dry-run-migration-target'
import { MigrationOperationalError } from '../migration-error'
import { createDeterministicTargetId } from '../migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
} from '../migration-manifest'
import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationReconciler,
  MunicipalityMigrationTarget,
} from '../migration-model'
import { validateCheckpoint } from '../migration-run-state'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildEconomicProfilePlan } from './build-economic-profile-plan'
import { EconomicProfileImportError } from './economic-profile-error'
import type {
  EconomicProfileExecutionIdentity,
  EconomicProfileMigrationValue,
  EconomicProfilePlan,
  EconomicProfilePlanRecord,
} from './economic-profile-model'
import {
  type EconomicProfileObjectTransfer,
  transferEconomicProfileObjects,
} from './economic-profile-object-transfer'
import {
  createEconomicProfileApplyReconciler,
  createEconomicProfilePreviewReconciler,
} from './economic-profile-reconciliation'
import type { VerifiedEconomicProfileSourceExport } from './economic-profile-source'
import type { EconomicProfileSourceVersion } from './economic-profile-version'
import {
  assertEconomicProfileTenantIdentity,
  assertFreshEconomicProfileTarget,
  createPostgresEconomicProfileTarget,
  type PostgresEconomicProfileTargetOptions,
} from './postgres-economic-profile-target'

export const economicProfileImporterVersion = 'economic-profile/1'
export const economicProfileLegacySystem = 'legacy-economic-profile-prisma1'

export type EconomicProfileManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: EconomicProfileSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createEconomicProfileManifest = (
  input: EconomicProfileManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'economic-profile',
  source: {
    system: economicProfileLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: economicProfileImporterVersion,
  batchSize: input.batchSize ?? 50,
})

const validateManifest = (
  manifest: MigrationManifest,
  source: VerifiedEconomicProfileSourceExport,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'economic-profile' &&
    manifest.source.system === economicProfileLegacySystem &&
    manifest.importerVersion === economicProfileImporterVersion &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion
  if (!matches) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_MANIFEST_SCOPE_MISMATCH',
      'Economic Profile migration manifest does not describe the immutable beta.5 export',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_EXPORT_CHECKSUM_MISMATCH',
      'Economic Profile export bytes do not match the reviewed migration manifest',
    )
  }
}

const createPlanExtractor = (
  records: readonly EconomicProfilePlanRecord[],
) => ({
  extractPage: async ({
    afterCursor,
    limit,
  }: {
    readonly manifest: MigrationManifest
    readonly afterCursor: string | null
    readonly limit: number
  }) => {
    const offset = afterCursor === null ? 0 : Number(afterCursor)
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset > records.length
    ) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_CURSOR_INVALID',
        'Economic Profile migration cursor is invalid',
      )
    }
    const page = records.slice(offset, offset + limit)
    const nextOffset = offset + page.length
    return {
      records: page,
      nextCursor: nextOffset < records.length ? String(nextOffset) : null,
      sourceChecksum: checksumJson(page as unknown as JsonValue),
    }
  },
})

const planTransformer = {
  transformPage: async ({
    sourceRecords,
  }: {
    readonly manifest: MigrationManifest
    readonly sourceRecords: readonly EconomicProfilePlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<EconomicProfileMigrationValue> =
  {
    ...dryRunOnlyMigrationControls,
    checkpoints: {
      read: async () => {
        throw new Error(
          'Economic Profile dry-run must not read target checkpoints',
        )
      },
    },
    loader: {
      commitBatch: async () => {
        throw new Error('Economic Profile dry-run must not write target rows')
      },
    },
  }

const createExecutionIdentity = (
  source: VerifiedEconomicProfileSourceExport,
  plan: EconomicProfilePlan,
): EconomicProfileExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'economic-profile-transform/v1',
    sourceVersion: source.source.manifest.sourceVersion,
    sourceCommit: source.source.manifest.sourceCommit,
    schemaInventoryFingerprint:
      source.source.manifest.schemaInventoryFingerprint,
    tableEnvelope: source.source.manifest.tableEnvelope,
    contentManifest: source.source.manifest.contentManifest,
    assetManifest: source.source.manifest.assetManifest,
    referenceManifest: source.source.manifest.referenceManifest,
    exceptionManifest: source.source.manifest.exceptionManifest,
    timestampPolicy: 'mysql-utc-offset-instants',
    translationPolicy: 'exactly-one-uk-extra-locales-exception-only',
    identityPolicy: 'uuidv5-model-source-id-value-occurrence-scalar-v1',
    richTextPolicy: 'tinymce-html-to-tiptap-allowlist-v1',
    decimalPolicy: 'unchanged-plain-base10-zero-null-absent-distinct',
    assetPolicy: 'manifest-sha256-precopy-before-ready-metadata-v1',
    visibilityPolicy: 'approved-public-fields-nonempty-v1',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    sourceAdapter: plan.sourceAdapter,
    featureEnabled: plan.featureEnabled,
    records: plan.records,
    objects: plan.objects,
    issues: plan.issues,
    counts: plan.counts,
    sourceManifests: plan.sourceManifests,
  } as unknown as JsonValue),
})

export const economicProfileBlockers = (
  plan: EconomicProfilePlan,
): EconomicProfilePlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

const validateTerritorialUnits = async (
  client: Client,
  source: VerifiedEconomicProfileSourceExport,
): Promise<void> => {
  const expected = source.source.territorialUnitMappings
    .map(({ targetId }) => targetId)
    .sort()
  if (expected.length === 0) {
    return
  }
  const actual = (
    await client.query<{ readonly id: string }>({
      text: `select id::text from community_structure_units
             where id = any($1::uuid[]) order by id::text`,
      values: [expected],
    })
  ).rows.map(({ id }) => id)
  if (checksumJson(actual) !== checksumJson(expected)) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_TERRITORIAL_TARGET_MISSING',
      'Reviewed Economic Profile territorial-unit mapping is absent from the target municipality',
    )
  }
}

export type RunEconomicProfileMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedEconomicProfileSourceExport
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly objectTransfer?: EconomicProfileObjectTransfer | undefined
  readonly targetOptions?:
    | Omit<
        PostgresEconomicProfileTargetOptions,
        | 'auditEventId'
        | 'auditOccurredAt'
        | 'featureEnabled'
        | 'sourceManifests'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    EconomicProfilePlanRecord,
    EconomicProfileMigrationValue
  >['diagnostics']
}

export const runEconomicProfileMigration = async (
  options: RunEconomicProfileMigrationOptions,
) => {
  validateManifest(options.manifest, options.source)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildEconomicProfilePlan(options.source.source, targetIdFor)
  const executionIdentity = createExecutionIdentity(options.source, plan)
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = economicProfileBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_UNRESOLVED_BLOCKERS',
      `Economic Profile apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (options.mode === 'apply' && !options.client) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_TENANT_CONNECTION_REQUIRED',
      'Economic Profile apply requires a municipality PostgreSQL connection',
    )
  }
  if (options.mode === 'apply') {
    await assertEconomicProfileTenantIdentity(
      options.client as Client,
      options.manifest.municipalityId,
    )
    await validateTerritorialUnits(options.client as Client, options.source)
  }
  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'economic-profile-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresEconomicProfileTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          sourceManifests: plan.sourceManifests,
          ...options.targetOptions,
        })
      : previewTarget
  if (options.mode === 'apply') {
    const scope = createMigrationScope(effectiveManifest)
    let checkpoint: MigrationCheckpoint | null
    try {
      checkpoint = await target.checkpoints.read(scope)
    } catch (error) {
      if (error instanceof MigrationOperationalError) throw error
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_CHECKPOINT_PREFLIGHT_FAILED',
        'Economic Profile target checkpoint preflight failed before object transfer',
      )
    }
    if (checkpoint) {
      validateCheckpoint(checkpoint, scope.id, scope.manifestChecksum)
    }
    await assertFreshEconomicProfileTarget(
      options.client as Client,
      scope.id,
      checkpoint,
    )
  }
  const objectTransfer = await transferEconomicProfileObjects({
    mode: options.mode,
    objects: plan.objects,
    ...(options.objectTransfer
      ? {
          reader: options.objectTransfer.reader,
          copier: options.objectTransfer.copier,
        }
      : {}),
    ...(options.client ? { client: options.client } : {}),
  })
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createEconomicProfileApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
          objectTransfer,
          options.objectTransfer?.copier,
        )
      : createEconomicProfilePreviewReconciler(plan, objectTransfer)
  const result = await runMunicipalityMigration({
    manifest: effectiveManifest,
    mode: options.mode,
    extractor: createPlanExtractor(plan.records),
    transformer: planTransformer,
    target,
    reconciler,
    ...(options.diagnostics ? { diagnostics: options.diagnostics } : {}),
  })
  return { plan, blockers, executionIdentity, objectTransfer, result }
}
