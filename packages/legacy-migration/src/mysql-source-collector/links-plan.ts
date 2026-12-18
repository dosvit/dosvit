import {
  checksumLinksSourceRecords,
  type LinksBeta2SourceExport,
  type LinksBeta3SourceExport,
  linksBeta2SchemaFingerprint,
  linksBeta2SchemaInventory,
  linksBeta3SchemaFingerprint,
  linksBeta3SchemaInventory,
} from '../links/links-source'
import type { JsonValue } from '../migration-model'
import {
  candidateRows,
  candidateString,
  candidateTimestamp,
} from './candidate-values'
import { LegacySourceCollectorError } from './collector-error'
import type {
  CandidateBuildContext,
  CollectorQuerySpec,
  CollectorVersionDescriptor,
  MysqlTableRequirement,
  RelationReviewRequirement,
} from './collector-model'
import { reviewedRelationEdges } from './reviewed-relation'

type LinksSourceVersion = '2.1.0-beta.2' | '2.1.0-beta.3'

const linkColumns = [
  'id',
  'status',
  'createdAt',
  'updatedAt',
  'color',
  'url',
] as const
const beta2TranslationColumns = ['id', 'lang', 'label'] as const
const beta3TranslationColumns = [
  ...beta2TranslationColumns,
  'createdAt',
  'updatedAt',
] as const

const relationRequirement = {
  relationTable: '_LinkTranslations',
  columns: ['A', 'B'],
  references: ['Link.id', 'LinkTranslation.id'],
  requiredColumnReferences: ['Link.id', 'LinkTranslation.id'],
} as const satisfies RelationReviewRequirement

const selectTable = (input: {
  readonly key: string
  readonly tableName: string
  readonly columns: readonly string[]
  readonly orderBy: readonly string[]
  readonly maxRows: number
}): CollectorQuerySpec => ({
  key: input.key,
  sql: `SELECT ${input.columns.map((column) => `\`${column}\``).join(', ')} FROM \`${input.tableName}\` ORDER BY ${input.orderBy.map((column) => `\`${column}\``).join(', ')} LIMIT ?`,
  parameters: [],
  maxRows: input.maxRows,
  resultKind: 'records',
})

const linkQuery = selectTable({
  key: 'links',
  tableName: 'Link',
  columns: linkColumns,
  orderBy: ['id'],
  maxRows: 100_000,
})

const relationQuery = selectTable({
  key: 'relation-link-translations',
  tableName: '_LinkTranslations',
  columns: relationRequirement.columns,
  orderBy: relationRequirement.columns,
  maxRows: 500_000,
})

const sourceStatus = (
  row: Record<string, JsonValue>,
): 'ACTIVE' | 'INACTIVE' => {
  const status = candidateString(row, 'status')
  if (status === 'ACTIVE' || status === 'INACTIVE') return status
  throw new LegacySourceCollectorError(
    'MYSQL_LINK_STATUS_INVALID',
    'Links source status is outside the reviewed enum',
  )
}

const duplicateIds = (rows: readonly Record<string, JsonValue>[]): boolean => {
  const ids = rows.map((row) => candidateString(row, 'id'))
  return new Set(ids).size !== ids.length
}

const commonRecords = (context: CandidateBuildContext) => {
  const linkRows = candidateRows(context, 'links')
  const translationRows = candidateRows(context, 'link-translations')
  if (duplicateIds(linkRows) || duplicateIds(translationRows)) {
    throw new LegacySourceCollectorError(
      'MYSQL_ENTITY_ID_DUPLICATE',
      'Links source query returned a duplicate entity ID',
    )
  }
  const links = linkRows.map((row) => ({
    id: candidateString(row, 'id'),
    status: sourceStatus(row),
    color: candidateString(row, 'color'),
    url: candidateString(row, 'url'),
    createdAt: candidateTimestamp(row, 'createdAt'),
    updatedAt: candidateTimestamp(row, 'updatedAt'),
  }))
  const linkIds = new Set(links.map(({ id }) => id))
  const translationIds = new Set(
    translationRows.map((row) => candidateString(row, 'id')),
  )
  const relations = reviewedRelationEdges({
    context,
    queryKey: 'relation-link-translations',
    relationTable: relationRequirement.relationTable,
    ownerReference: 'Link.id',
    relatedReference: 'LinkTranslation.id',
  }).map(({ ownerId, relatedId }) => ({
    linkId: ownerId,
    translationId: relatedId,
  }))
  const relationTranslationIds = relations.map(
    ({ translationId }) => translationId,
  )
  if (
    relations.some(
      ({ linkId, translationId }) =>
        !linkIds.has(linkId) || !translationIds.has(translationId),
    ) ||
    relationTranslationIds.length !== translationIds.size ||
    new Set(relationTranslationIds).size !== translationIds.size
  ) {
    throw new LegacySourceCollectorError(
      'MYSQL_LINK_RELATION_GRAPH_INVALID',
      'Every Links translation must have exactly one valid Link owner',
    )
  }
  return { links, relations, translationRows }
}

const manifestFor = <Version extends LinksSourceVersion>(
  context: CandidateBuildContext,
  version: Version,
  records:
    | LinksBeta2SourceExport['records']
    | LinksBeta3SourceExport['records'],
) => {
  const inventory =
    version === '2.1.0-beta.2'
      ? linksBeta2SchemaInventory
      : linksBeta3SchemaInventory
  return {
    format: 'dosvit-links-export/v1' as const,
    snapshotKind: 'full' as const,
    municipalityId: context.municipalityId,
    featureAssignment: context.featureAssignment,
    sourceDatabase: context.sourceDatabase,
    sourceVersion: version,
    capturedAt: context.capturedAt,
    sourceTimezone: context.session.sessionTimezone,
    schemaFingerprint:
      version === '2.1.0-beta.2'
        ? linksBeta2SchemaFingerprint
        : linksBeta3SchemaFingerprint,
    tableNames: Object.keys(inventory.tables).sort(),
    abandonedPrefixedTables: context.review.tables
      .filter(({ disposition }) => disposition === 'abandoned')
      .map(({ tableName }) => tableName)
      .sort((left, right) => left.localeCompare(right)),
    sourceCounts: {
      Link: records.links.length,
      LinkTranslation: records.translations.length,
      LinkTranslations: records.relations.length,
    },
    recordsChecksum: checksumLinksSourceRecords(records),
  }
}

const buildLinksCandidate = (
  context: CandidateBuildContext,
  version: LinksSourceVersion,
): LinksBeta2SourceExport | LinksBeta3SourceExport => {
  if (context.sourceVersion !== version) {
    throw new LegacySourceCollectorError(
      'MYSQL_ASSEMBLER_VERSION_MISMATCH',
      'Links assembler received the wrong reviewed source version',
    )
  }
  const common = commonRecords(context)
  if (version === '2.1.0-beta.2') {
    const records: LinksBeta2SourceExport['records'] = {
      links: common.links,
      translations: common.translationRows.map((row) => ({
        id: candidateString(row, 'id'),
        lang: candidateString(row, 'lang'),
        label: candidateString(row, 'label'),
      })),
      relations: common.relations,
    }
    return { manifest: manifestFor(context, version, records), records }
  }
  const records: LinksBeta3SourceExport['records'] = {
    links: common.links,
    translations: common.translationRows.map((row) => ({
      id: candidateString(row, 'id'),
      lang: candidateString(row, 'lang'),
      label: candidateString(row, 'label'),
      createdAt: candidateTimestamp(row, 'createdAt'),
      updatedAt: candidateTimestamp(row, 'updatedAt'),
    })),
    relations: common.relations,
  }
  return { manifest: manifestFor(context, version, records), records }
}

const versionEvidence = {
  '2.1.0-beta.2': {
    sourceCommit: '4c403e4a7ae5eee96d916e2ea180f175f47fad99',
    schemaTreeFingerprint: '8a5b0aad084c90679deb7696b17202067561012a',
  },
  '2.1.0-beta.3': {
    sourceCommit: '1427b429977b6ab7d0b1c5a1f188c4ed2f38bbca',
    schemaTreeFingerprint: 'c04882122689790338b7e29930b99025844f2f59',
  },
} as const

const translationColumnsFor = (version: LinksSourceVersion) =>
  version === '2.1.0-beta.2' ? beta2TranslationColumns : beta3TranslationColumns

const versionDescriptor = (
  sourceVersion: LinksSourceVersion,
): CollectorVersionDescriptor => {
  const translationColumns = translationColumnsFor(sourceVersion)
  const tables = [
    { tableName: 'Link', columns: linkColumns },
    { tableName: 'LinkTranslation', columns: translationColumns },
    {
      tableName: relationRequirement.relationTable,
      columns: relationRequirement.columns,
    },
  ] as const satisfies readonly MysqlTableRequirement[]
  return {
    sourceVersion,
    evidence: {
      legacyRepository: 'legacy/apps/links',
      legacyTag: sourceVersion,
      schemaDirectory: 'legacy/apps/links/database/mysql',
      sourceEnvelope: 'packages/legacy-migration/src/links/links-source.ts',
      ...versionEvidence[sourceVersion],
    },
    plan: {
      mode: 'candidate-export',
      assemblerId: `links-${sourceVersion}`,
      assemblerRevision: 1,
      tables,
      relations: [relationRequirement],
      objectInventory: 'none',
      queries: [
        linkQuery,
        selectTable({
          key: 'link-translations',
          tableName: 'LinkTranslation',
          columns: translationColumns,
          orderBy: ['id'],
          maxRows: 500_000,
        }),
        relationQuery,
      ],
      buildCandidate: (context) => buildLinksCandidate(context, sourceVersion),
    },
  }
}

export const linksCollectorVersions = (
  ['2.1.0-beta.2', '2.1.0-beta.3'] as const
).map(versionDescriptor) satisfies readonly CollectorVersionDescriptor[]
