import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { LandingImportError } from './landing-error'
import {
  landingServingSchemaFingerprint,
  landingServingTableEnvelope,
  landingServingTableNames,
} from './landing-schema-inventory'
import {
  type LandingSourceExport,
  type LandingSourceRecords,
  landingSourceExportSchema,
} from './landing-source-schema'
import {
  type LandingSourceAdapter,
  landingDatamodelBlobs,
  landingDatamodelTree,
  selectLandingSourceAdapter,
} from './landing-version'

const asJson = (value: unknown): JsonValue => value as JsonValue
const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(asJson(left)) === checksumJson(asJson(right))

export const createLandingSourceCounts = (
  records: LandingSourceRecords,
): Readonly<Record<string, number>> => ({
  Attachment: records.attachments.length,
  AttachmentTranslation: records.attachmentTranslations.length,
  File: records.files.length,
  Gallery: records.galleries.length,
  GalleryItem: records.galleryItems.length,
  GalleryItemTranslation: records.galleryItemTranslations.length,
  Informer: records.informers.length,
  InformerTranslation: records.informerTranslations.length,
  Link: records.links.length,
  LinkTranslation: records.linkTranslations.length,
  Partner: records.partners.length,
  Settings: records.settings.length,
  Tile: records.tiles.length,
  Widget: records.widgets.length,
  _AttachmentToFile: records.attachmentFileEdges.length,
  _AttachmentTranslations: records.attachmentTranslationEdges.length,
  _FileToGalleryItem: records.galleryItemFileEdges.length,
  _FileToPartner: records.partnerFileEdges.length,
  _FileToSettings: records.settingsCoverEdges.length,
  _GalleryItem: records.galleryItemEdges.length,
  _GalleryItemTranslation: records.galleryItemTranslationEdges.length,
  _InformerTranslation: records.informerTranslationEdges.length,
  _LinkToLinkTranslation: records.linkTranslationEdges.length,
  _SettingsAttachments: records.settingsAttachmentEdges.length,
  _ArticleGallery: records.settingsGalleryEdges.length,
})

export const checksumLandingSourceObjects = (
  records: LandingSourceRecords,
): string =>
  checksumJson(
    records.files
      .filter(
        (
          file,
        ): file is typeof file & {
          readonly sourceObject: NonNullable<typeof file.sourceObject>
        } => file.sourceObject !== null,
      )
      .map(({ id, sourceObject }) => ({ id, sourceObject }))
      .sort((left, right) => left.id.localeCompare(right.id)),
  )

export const canonicalLandingPhysicalDatabaseFingerprint = (
  tableEnvelope: Readonly<Record<string, readonly string[]>>,
): string => checksumJson(tableEnvelope as unknown as JsonValue)

export type VerifiedLandingSourceExport = {
  readonly rawChecksum: string
  readonly source: LandingSourceExport
  readonly adapter: LandingSourceAdapter
}

const fail = (code: string, message: string): never => {
  throw new LandingImportError(code, message)
}

const assertTimezone = (timezone: string): void => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format(new Date(0))
  } catch {
    fail(
      'LANDING_SOURCE_TIMEZONE_INVALID',
      'Landing source timezone is invalid',
    )
  }
}

export const parseLandingSourceExport = (
  input: unknown,
): VerifiedLandingSourceExport => {
  let decoded: unknown = input
  if (typeof input === 'string') {
    try {
      decoded = JSON.parse(input) as unknown
    } catch {
      return fail(
        'LANDING_SOURCE_JSON_INVALID',
        'Landing source is not valid JSON',
      )
    }
  }
  const parsed = landingSourceExportSchema.safeParse(decoded)
  if (!parsed.success) {
    return fail(
      'LANDING_SOURCE_SHAPE_INVALID',
      'Landing source export does not match the strict contract',
    )
  }
  const source = parsed.data
  const adapter = selectLandingSourceAdapter(source.manifest.sourceVersion)
  assertTimezone(source.manifest.sourceTimezone)
  if (
    source.manifest.featureAssignment !== source.manifest.coreAssignment.status
  ) {
    return fail(
      'LANDING_CORE_ASSIGNMENT_MISMATCH',
      'Landing export state disagrees with authoritative Core assignment evidence',
    )
  }
  if (
    source.manifest.coreAssignment.applicationVersionId !==
    adapter.applicationVersionId
  ) {
    return fail(
      'LANDING_CORE_VERSION_MISMATCH',
      'Landing Core application-version ID disagrees with the declared serving release',
    )
  }
  const enabledFeatureKeys = new Set(source.manifest.coreEnabledFeatureKeys)
  if (
    enabledFeatureKeys.size !== source.manifest.coreEnabledFeatureKeys.length ||
    enabledFeatureKeys.has('landing') !==
      (source.manifest.featureAssignment === 'active') ||
    enabledFeatureKeys.has('cc-structure') ||
    enabledFeatureKeys.has('pb-integration')
  ) {
    return fail(
      'LANDING_CORE_FEATURE_STATE_MISMATCH',
      'Landing Core enabled-feature evidence is duplicate, non-canonical, or inconsistent with its assignment',
    )
  }
  if (
    source.manifest.sourceCommit !== adapter.sourceCommit ||
    source.manifest.sourceRootTree !== adapter.sourceRootTree ||
    source.manifest.appTreeFingerprint !== adapter.appTree ||
    source.manifest.manifestBlobFingerprint !== adapter.manifestBlob ||
    source.manifest.detailedFileAuditAvailable !==
      adapter.detailedFileAuditAvailable ||
    source.manifest.datamodelTreeFingerprint !== landingDatamodelTree ||
    !sameJson(source.manifest.datamodelBlobFingerprints, landingDatamodelBlobs)
  ) {
    return fail(
      'LANDING_SOURCE_GIT_FINGERPRINT_MISMATCH',
      'Landing source Git identity differs from its reviewed serving tag',
    )
  }
  if (source.manifest.schemaFingerprint !== landingServingSchemaFingerprint) {
    return fail(
      'LANDING_SCHEMA_FINGERPRINT_MISMATCH',
      'Landing logical schema differs from the reviewed final family',
    )
  }
  if (
    !sameJson(
      [...source.manifest.businessTableNames].sort(),
      landingServingTableNames,
    ) ||
    !sameJson(source.manifest.tableEnvelope, landingServingTableEnvelope) ||
    source.manifest.unexpectedBusinessTables.length > 0 ||
    source.manifest.migrationMetadataTables.length > 0 ||
    source.manifest.abandonedPrefixedTables.length > 0 ||
    source.manifest.relationAnomalies.length > 0 ||
    source.manifest.snapshotAnomalies.length > 0
  ) {
    return fail(
      'LANDING_TABLE_ENVELOPE_MISMATCH',
      'Landing source has missing, changed, unexpected, or residue tables',
    )
  }
  if (
    source.manifest.physicalDatabaseFingerprint !==
    canonicalLandingPhysicalDatabaseFingerprint(source.manifest.tableEnvelope)
  ) {
    return fail(
      'LANDING_PHYSICAL_DATABASE_FINGERPRINT_MISMATCH',
      'Landing physical table envelope checksum is inconsistent',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      createLandingSourceCounts(source.records),
    )
  ) {
    return fail(
      'LANDING_SOURCE_COUNT_MISMATCH',
      'Landing source counts disagree with the immutable record graph',
    )
  }
  if (
    source.manifest.recordsChecksum !== checksumJson(asJson(source.records))
  ) {
    return fail(
      'LANDING_RECORDS_CHECKSUM_MISMATCH',
      'Landing records disagree with the immutable snapshot checksum',
    )
  }
  if (
    source.manifest.objectsChecksum !==
    checksumLandingSourceObjects(source.records)
  ) {
    return fail(
      'LANDING_OBJECTS_CHECKSUM_MISMATCH',
      'Landing object evidence disagrees with the immutable inventory checksum',
    )
  }
  return { rawChecksum: checksumJson(asJson(source)), source, adapter }
}

export const parseLandingSourceExportJson = (
  json: string,
): VerifiedLandingSourceExport => parseLandingSourceExport(json)

export {
  landingServingSchemaFingerprint,
  landingServingSchemaInventory,
  landingServingTableEnvelope,
  landingServingTableNames,
} from './landing-schema-inventory'
export type {
  LandingSourceExport,
  LandingSourceRecords,
} from './landing-source-schema'
