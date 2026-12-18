import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { z } from 'zod'
import { getRetainedFeatureMigration } from '../migration-catalog'
import { parseMigrationManifest } from '../migration-manifest'
import {
  parseLegacyObjectStorageInventory,
  parseReviewedCatalogManifest,
} from '../mysql-source-collector/collector-model'
import {
  legacySourceCollectorRegistry,
  selectLegacySourceCollector,
} from '../mysql-source-collector/collector-registry'
import {
  collectAssignedSourceJson,
  collectLegacySourceCandidate,
} from '../mysql-source-collector/snapshot-engine'
import { mysqlConfiguration } from './mysql-snapshot'
import type {
  ArchivedFeature,
  ArchiveManifest,
  ExportPlan,
  FeaturePlan,
} from './transfer-model'
import { readJson, TransferError } from './transfer-model'

const sourceScopeSchema = z.object({
  manifest: z.object({
    municipalityId: z.uuid(),
    sourceDatabase: z.string(),
    sourceVersion: z.string(),
  }),
})

// Prepared source envelopes require review of free text and attachments. This
// also catches structured identity and credential data accidentally left in them.
export const assertNoPersonalFields = (value: unknown): void => {
  if (!value || typeof value !== 'object') return
  for (const [field, item] of Object.entries(value)) {
    const sensitive =
      /^(?:actorMappings|userProfiles|usersPersonalData|password(?:Hash)?|accessToken|refreshToken|secret|passport(?:Number)?|taxpayerId|firstName|lastName|middleName|fullName|displayName|email|phone|birthDate|ipAddress|resumeText)$/iu.test(
        field,
      )
    const allowedPlaceholder =
      item == null ||
      item === '' ||
      typeof item === 'boolean' ||
      (Array.isArray(item) && item.length === 0)
    if (sensitive && !allowedPlaceholder) {
      throw new TransferError(
        'Native export contains an identified personal field. Review and redact the source before export',
      )
    }
    assertNoPersonalFields(item)
  }
}

export const verifyNativeSource = (
  raw: string,
  municipalityId: string,
  entry: Pick<ArchivedFeature, 'feature' | 'database' | 'version'>,
) => {
  try {
    const { feature } = selectLegacySourceCollector(
      entry.feature,
      entry.version,
    )
    const verified = feature.parseCandidateJson(raw)
    const { manifest } = sourceScopeSchema.parse(verified.source)
    if (
      manifest.municipalityId !== municipalityId ||
      manifest.sourceDatabase !== entry.database ||
      manifest.sourceVersion !== entry.version
    ) {
      throw new TransferError(
        'Native source scope differs from the municipality and feature plan',
      )
    }
    assertNoPersonalFields(verified.source)
    return verified
  } catch (error) {
    if (error instanceof TransferError) throw error
    throw new TransferError(
      `Invalid native source envelope for ${entry.feature}`,
    )
  }
}

export const loadNativeSource = async (
  plan: Pick<ExportPlan, 'municipalityId' | 'municipalityKey'>,
  entry: FeaturePlan,
  planDirectory: string,
): Promise<string | undefined> => {
  if (!entry.native) return undefined
  if (entry.native.kind === 'prepared') {
    return await readFile(
      resolve(planDirectory, entry.native.sourcePath),
      'utf8',
    )
  }
  const { feature, descriptor } = selectLegacySourceCollector(
    entry.feature,
    entry.version,
  )
  if (descriptor.plan.mode !== 'candidate-export') {
    throw new TransferError(
      `${entry.feature} ${entry.version} needs a prepared native source envelope`,
    )
  }
  const inventory = entry.native.objectInventoryPath
    ? parseLegacyObjectStorageInventory(
        await readJson(
          resolve(planDirectory, entry.native.objectInventoryPath),
        ),
      )
    : undefined
  const candidate = await collectLegacySourceCandidate({
    config: await mysqlConfiguration(entry.database, entry.mysqlEnvPrefix),
    feature,
    descriptor,
    municipalityId: plan.municipalityId,
    municipalityKey: plan.municipalityKey,
    assignmentEvidence: await readJson(
      resolve(planDirectory, entry.native.assignmentPath),
    ),
    review: parseReviewedCatalogManifest(
      await readJson(resolve(planDirectory, entry.native.reviewPath)),
    ),
    objectInventory: inventory,
  })
  return candidate.candidateJson
}

export const loadDiscoveredNativeSource = async (
  municipalityId: string,
  entry: FeaturePlan,
  featureAssignment: 'active' | 'inactive',
): Promise<string | undefined> => {
  const feature = legacySourceCollectorRegistry.find(
    ({ featureKey }) => featureKey === entry.feature,
  )
  const descriptor = feature?.versions.find(
    ({ sourceVersion }) => sourceVersion === entry.version,
  )
  if (
    !feature ||
    !descriptor ||
    descriptor.plan.mode !== 'candidate-export' ||
    descriptor.plan.objectInventory !== 'none'
  )
    return undefined
  return await collectAssignedSourceJson({
    config: await mysqlConfiguration(entry.database, entry.mysqlEnvPrefix),
    feature,
    descriptor,
    municipalityId,
    featureAssignment,
  })
}

export const createNativeManifest = (
  archive: ArchiveManifest,
  feature: ArchivedFeature,
  exportChecksum: string,
) =>
  parseMigrationManifest({
    municipalityId: archive.municipalityId,
    municipalityKey: archive.municipalityKey,
    featureKey: feature.feature,
    source: {
      system: `legacy-${feature.feature}-prisma1`,
      database: feature.database,
      version: feature.version,
      exportChecksum,
    },
    importerVersion: getRetainedFeatureMigration(feature.feature).importer
      .version,
    batchSize: 500,
  })
