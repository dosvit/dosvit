import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import { LinksImportError } from './links-error'
import { selectLinksSourceAdapter } from './links-version'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/)
const legacyIdSchema = z.string().min(1).max(200)
const timestampSchema = z.string().datetime({ offset: true })

const linkSchema = z
  .object({
    id: legacyIdSchema,
    status: z.enum(['ACTIVE', 'INACTIVE']),
    color: z.string().min(1).max(200),
    url: z.string().min(1).max(10_000),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

const beta2TranslationSchema = z
  .object({
    id: legacyIdSchema,
    lang: z.string().min(1).max(20),
    label: z.string().max(10_000),
  })
  .strict()

const beta3TranslationSchema = beta2TranslationSchema
  .extend({
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

const relationSchema = z
  .object({
    linkId: legacyIdSchema,
    translationId: legacyIdSchema,
  })
  .strict()

const sourceCountsSchema = z
  .object({
    Link: z.number().int().nonnegative(),
    LinkTranslation: z.number().int().nonnegative(),
    LinkTranslations: z.number().int().nonnegative(),
  })
  .strict()

const manifestSchema = z
  .object({
    format: z.literal('dosvit-links-export/v1'),
    snapshotKind: z.literal('full'),
    municipalityId: z.string().uuid(),
    featureAssignment: z.enum(['active', 'inactive']),
    sourceDatabase: z.string().min(1).max(200),
    capturedAt: timestampSchema,
    sourceTimezone: z.string().min(1).max(100),
    schemaFingerprint: checksumSchema,
    tableNames: z.array(z.string().min(1).max(200)).max(20),
    abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(100),
    sourceCounts: sourceCountsSchema,
    recordsChecksum: checksumSchema,
  })
  .strict()

const beta2ExportSchema = z
  .object({
    manifest: manifestSchema
      .extend({ sourceVersion: z.literal('2.1.0-beta.2') })
      .strict(),
    records: z
      .object({
        links: z.array(linkSchema).max(100_000),
        translations: z.array(beta2TranslationSchema).max(500_000),
        relations: z.array(relationSchema).max(500_000),
      })
      .strict(),
  })
  .strict()

const beta3ExportSchema = z
  .object({
    manifest: manifestSchema
      .extend({ sourceVersion: z.literal('2.1.0-beta.3') })
      .strict(),
    records: z
      .object({
        links: z.array(linkSchema).max(100_000),
        translations: z.array(beta3TranslationSchema).max(500_000),
        relations: z.array(relationSchema).max(500_000),
      })
      .strict(),
  })
  .strict()

const linksSourceExportSchema = z.union([beta2ExportSchema, beta3ExportSchema])

export type LinksBeta2SourceExport = z.infer<typeof beta2ExportSchema>
export type LinksBeta3SourceExport = z.infer<typeof beta3ExportSchema>
export type LinksSourceExport = z.infer<typeof linksSourceExportSchema>
export type LinksSourceRecords = LinksSourceExport['records']
export type VerifiedLinksSourceExport = {
  readonly rawChecksum: string
  readonly source: LinksSourceExport
}

/**
 * Logical catalog fingerprints produced by the source collector. They include
 * the Prisma identity-directive change because columns alone cannot
 * distinguish the two serving variants.
 */
export const linksBeta2SchemaInventory = {
  tables: {
    Link: ['id', 'status', 'createdAt', 'updatedAt', 'color', 'url'],
    LinkTranslation: ['id', 'lang', 'label'],
    _LinkTranslations: ['A', 'B'],
  },
  identity: {
    Link: 'unique-index',
    LinkTranslation: 'unique-index',
  },
  enums: { LINK_STATUS: ['ACTIVE', 'INACTIVE'] },
  relationOrientation: {
    _LinkTranslations: { A: 'Link.id', B: 'LinkTranslation.id' },
  },
} as const

export const linksBeta3SchemaInventory = {
  tables: {
    Link: ['id', 'status', 'createdAt', 'updatedAt', 'color', 'url'],
    LinkTranslation: ['id', 'lang', 'label', 'createdAt', 'updatedAt'],
    _LinkTranslations: ['A', 'B'],
  },
  identity: {
    Link: 'primary-key',
    LinkTranslation: 'primary-key',
  },
  enums: { LINK_STATUS: ['ACTIVE', 'INACTIVE'] },
  relationOrientation: {
    _LinkTranslations: { A: 'Link.id', B: 'LinkTranslation.id' },
  },
} as const

const toJsonValue = (value: unknown): JsonValue => value as JsonValue

export const linksBeta2SchemaFingerprint = checksumJson(
  toJsonValue(linksBeta2SchemaInventory),
)
export const linksBeta3SchemaFingerprint = checksumJson(
  toJsonValue(linksBeta3SchemaInventory),
)

const expectedInventory = (
  version: LinksSourceExport['manifest']['sourceVersion'],
) =>
  version === '2.1.0-beta.2'
    ? linksBeta2SchemaInventory
    : linksBeta3SchemaInventory

const expectedFingerprint = (
  version: LinksSourceExport['manifest']['sourceVersion'],
): string =>
  version === '2.1.0-beta.2'
    ? linksBeta2SchemaFingerprint
    : linksBeta3SchemaFingerprint

export const checksumLinksSourceRecords = (
  records: LinksSourceRecords,
): string => checksumJson(toJsonValue(records))

const expectedSourceCounts = (
  records: LinksSourceRecords,
): LinksSourceExport['manifest']['sourceCounts'] => ({
  Link: records.links.length,
  LinkTranslation: records.translations.length,
  LinkTranslations: records.relations.length,
})

const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(toJsonValue(left)) === checksumJson(toJsonValue(right))

export const parseLinksSourceExport = (input: unknown): LinksSourceExport => {
  const source = linksSourceExportSchema.parse(input)
  const sourceVersion = selectLinksSourceAdapter(source.manifest.sourceVersion)
  const inventory = expectedInventory(sourceVersion)

  if (
    source.manifest.schemaFingerprint !== expectedFingerprint(sourceVersion)
  ) {
    throw new LinksImportError(
      'LINKS_SCHEMA_FINGERPRINT_MISMATCH',
      `Links source schema does not match reviewed ${sourceVersion} fingerprint`,
    )
  }
  if (
    !sameJson(
      [...source.manifest.tableNames].sort(),
      Object.keys(inventory.tables).sort(),
    )
  ) {
    throw new LinksImportError(
      'LINKS_SCHEMA_TABLE_INVENTORY_MISMATCH',
      'Links source table inventory does not match the selected adapter',
    )
  }
  if (
    !sameJson(
      source.manifest.sourceCounts,
      expectedSourceCounts(source.records),
    )
  ) {
    throw new LinksImportError(
      'LINKS_SOURCE_COUNT_MISMATCH',
      'Links source counts do not match the complete exported record graph',
    )
  }
  if (
    checksumLinksSourceRecords(source.records) !==
    source.manifest.recordsChecksum
  ) {
    throw new LinksImportError(
      'LINKS_RECORDS_CHECKSUM_MISMATCH',
      'Links source records do not match their embedded checksum',
    )
  }

  return source
}

export const parseLinksSourceExportJson = (
  rawJson: string,
): VerifiedLinksSourceExport => {
  let input: unknown
  try {
    input = JSON.parse(rawJson)
  } catch {
    throw new LinksImportError(
      'LINKS_EXPORT_JSON_INVALID',
      'Links source export is not valid JSON',
    )
  }

  return {
    rawChecksum: createHash('sha256').update(rawJson).digest('hex'),
    source: parseLinksSourceExport(input),
  }
}
