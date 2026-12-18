/**
 * Version-aware one-municipality Investment Projects importer.
 *
 * The complete immutable source graph is parsed, fingerprinted, planned, and
 * object-verified before the generic checkpoint runner may mutate PostgreSQL.
 */

import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { dryRunOnlyMigrationControls } from '../dry-run-migration-target'
import { createDeterministicTargetId } from '../migration-identity'
import type { MigrationManifest } from '../migration-manifest'
import type {
  JsonValue,
  MigrationReconciler,
  MunicipalityMigrationTarget,
} from '../migration-model'
import {
  type MunicipalityMigrationOptions,
  runMunicipalityMigration,
} from '../run-municipality-migration'
import { buildInvestmentProjectsPlan } from './build-invest-projects-plan'
import { InvestmentProjectsImportError } from './invest-projects-error'
import type {
  InvestmentProjectsExecutionIdentity,
  InvestmentProjectsMigrationValue,
  InvestmentProjectsPlan,
  InvestmentProjectsPlanRecord,
} from './invest-projects-model'
import {
  type InvestmentProjectsObjectTransfer,
  transferInvestmentProjectsObjects,
} from './invest-projects-object-transfer'
import {
  createInvestmentProjectsApplyReconciler,
  createInvestmentProjectsPreviewReconciler,
} from './invest-projects-reconciliation'
import type { VerifiedInvestmentProjectsSourceExport } from './invest-projects-source'
import {
  type InvestmentProjectsTerritorialUnitValidator,
  validateInvestmentProjectsTerritorialUnits,
} from './invest-projects-territorial-units'
import type { InvestmentProjectsSourceVersion } from './invest-projects-version'
import {
  assertInvestmentProjectsTenantIdentity,
  createPostgresInvestmentProjectsTarget,
  type PostgresInvestmentProjectsTargetOptions,
} from './postgres-invest-projects-target'

export const investmentProjectsImporterVersion = 'invest-projects/1'
export const investmentProjectsLegacySystem = 'legacy-invest-projects-prisma1'

export type InvestmentProjectsManifestInput = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly sourceDatabase: string
  readonly sourceVersion: InvestmentProjectsSourceVersion
  readonly exportChecksum: string
  readonly batchSize?: number | undefined
}

export const createInvestmentProjectsManifest = (
  input: InvestmentProjectsManifestInput,
): MigrationManifest => ({
  municipalityId: input.municipalityId,
  municipalityKey: input.municipalityKey,
  featureKey: 'invest-projects',
  source: {
    system: investmentProjectsLegacySystem,
    database: input.sourceDatabase,
    version: input.sourceVersion,
    exportChecksum: input.exportChecksum,
  },
  importerVersion: investmentProjectsImporterVersion,
  batchSize: input.batchSize ?? 250,
})

const validateManifestAndExport = (
  manifest: MigrationManifest,
  source: VerifiedInvestmentProjectsSourceExport,
): void => {
  const exported = source.source.manifest
  const matches =
    manifest.featureKey === 'invest-projects' &&
    manifest.source.system === investmentProjectsLegacySystem &&
    manifest.importerVersion === investmentProjectsImporterVersion &&
    manifest.municipalityId === exported.municipalityId &&
    manifest.source.database === exported.sourceDatabase &&
    manifest.source.version === exported.sourceVersion
  if (!matches) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_MANIFEST_SCOPE_MISMATCH',
      'Investment Projects manifest does not describe the immutable export',
    )
  }
  if (manifest.source.exportChecksum !== source.rawChecksum) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_EXPORT_CHECKSUM_MISMATCH',
      'Investment Projects export bytes do not match the reviewed manifest',
    )
  }
}

const createPlanExtractor = (
  records: readonly InvestmentProjectsPlanRecord[],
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
      throw new InvestmentProjectsImportError(
        'INVEST_PROJECTS_CURSOR_INVALID',
        'Investment Projects migration cursor is invalid',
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
    readonly sourceRecords: readonly InvestmentProjectsPlanRecord[]
    readonly targetIdFor: (identity: {
      readonly entityType: string
      readonly legacyId: string
    }) => string
  }) => sourceRecords,
}

const previewTarget: MunicipalityMigrationTarget<InvestmentProjectsMigrationValue> =
  {
    ...dryRunOnlyMigrationControls,
    checkpoints: {
      read: async () => {
        throw new Error(
          'Investment Projects dry-run must not read a target checkpoint',
        )
      },
    },
    loader: {
      commitBatch: async () => {
        throw new Error(
          'Investment Projects dry-run must not write target rows',
        )
      },
    },
  }

const createExecutionIdentity = (
  source: VerifiedInvestmentProjectsSourceExport,
  plan: InvestmentProjectsPlan,
): InvestmentProjectsExecutionIdentity => ({
  transformInputsChecksum: checksumJson({
    contract: 'invest-projects-transform/v1',
    snapshotKind: source.source.manifest.snapshotKind,
    sourceVersion: source.source.manifest.sourceVersion,
    schemaFingerprint: source.source.manifest.schemaFingerprint,
    recordsChecksum: source.source.manifest.recordsChecksum,
    objectsChecksum: source.source.manifest.objectsChecksum,
    timezone: source.source.manifest.sourceTimezone,
    translationPolicy: 'exactly-one-uk-other-locales-evidence-only',
    datePolicy: 'source-instant-to-recorded-iana-date-no-order-rewrite',
    lifecyclePolicy: 'true-published-false-or-null-draft',
    addressPolicy: 'plural-singular-fallback-identical-dedupe-conflict-block',
    addressNormalizer: 'structured-raw-text-coordinate-number-v1',
    territorialPolicy: 'reviewed-platform-mapping-no-scalar-inference',
    relationOrderPolicy: 'created-at-then-source-id',
    richTextPolicy: 'tinymce-html-to-tiptap-allowlist-v1',
    assetPolicy: 'verified-precopy-before-ready-metadata-v1',
    deltaPolicy: 'full-snapshot-only-no-tombstones',
  }),
  effectivePlanChecksum: checksumJson({
    featureEnabled: plan.featureEnabled,
    sourceAdapter: plan.sourceAdapter,
    records: plan.records,
    objects: plan.objects,
    issues: plan.issues,
    counts: plan.counts,
    routes: plan.routes,
    addressDecisions: plan.addressDecisions,
    budget: plan.budget,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
  } as unknown as JsonValue),
})

export const investmentProjectsBlockers = (
  plan: InvestmentProjectsPlan,
): InvestmentProjectsPlan['issues'] =>
  plan.issues.filter(({ severity }) => severity === 'blocker')

export type RunInvestmentProjectsMigrationOptions = {
  readonly mode: 'apply' | 'dry-run'
  readonly source: VerifiedInvestmentProjectsSourceExport
  readonly manifest: MigrationManifest
  readonly client?: Client | undefined
  readonly objectTransfer?: InvestmentProjectsObjectTransfer | undefined
  readonly territorialUnitValidator?:
    | InvestmentProjectsTerritorialUnitValidator
    | undefined
  readonly targetOptions?:
    | Omit<
        PostgresInvestmentProjectsTargetOptions,
        'auditEventId' | 'auditOccurredAt' | 'featureEnabled'
      >
    | undefined
  readonly diagnostics?: MunicipalityMigrationOptions<
    InvestmentProjectsPlanRecord,
    InvestmentProjectsMigrationValue
  >['diagnostics']
}

export const runInvestmentProjectsMigration = async (
  options: RunInvestmentProjectsMigrationOptions,
) => {
  validateManifestAndExport(options.manifest, options.source)
  const targetIdFor = (identity: {
    readonly entityType: string
    readonly legacyId: string
  }) => createDeterministicTargetId(options.manifest, identity)
  const plan = buildInvestmentProjectsPlan(options.source.source, targetIdFor)
  const executionIdentity = createExecutionIdentity(options.source, plan)
  const effectiveManifest: MigrationManifest = {
    ...options.manifest,
    executionIdentity,
  }
  const blockers = investmentProjectsBlockers(plan)
  if (options.mode === 'apply' && blockers.length > 0) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_UNRESOLVED_BLOCKERS',
      `Investment Projects apply is blocked by ${blockers.length} source issue(s)`,
    )
  }
  if (options.mode === 'apply' && !options.client) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TENANT_CONNECTION_REQUIRED',
      'Investment Projects apply requires a municipality database connection',
    )
  }
  if (options.mode === 'apply') {
    await assertInvestmentProjectsTenantIdentity(
      options.client as Client,
      options.manifest.municipalityId,
    )
    await validateInvestmentProjectsTerritorialUnits({
      municipalityId: options.manifest.municipalityId,
      territorialUnitIds:
        options.source.source.records.resolvedTerritorialUnits.map(
          ({ targetId }) => targetId,
        ),
      validator: options.territorialUnitValidator,
    })
  }
  const objectTransfer = await transferInvestmentProjectsObjects({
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
  const auditEventId = createDeterministicTargetId(effectiveManifest, {
    entityType: 'investment-project-migration-audit',
    legacyId: 'completed',
  })
  const target =
    options.mode === 'apply'
      ? createPostgresInvestmentProjectsTarget(options.client as Client, {
          auditEventId,
          auditOccurredAt: options.source.source.manifest.capturedAt,
          featureEnabled: plan.featureEnabled,
          ...options.targetOptions,
        })
      : previewTarget
  const reconciler: MigrationReconciler =
    options.mode === 'apply'
      ? createInvestmentProjectsApplyReconciler(
          options.client as Client,
          effectiveManifest,
          plan,
          objectTransfer,
          options.objectTransfer?.copier,
        )
      : createInvestmentProjectsPreviewReconciler(plan, objectTransfer)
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
