import { createHash } from 'node:crypto'

import { genderEqualitySectionKeys } from '@dosvit/contracts/gender-equality'

import {
  type GenderEqualityTransformDecisions,
  parseGenderEqualityTransformDecisionsJson,
} from '../../gender-equality/gender-equality-decisions'
import {
  createGenderEqualityManifest,
  type GenderEqualityManifestInput,
} from '../../gender-equality/gender-equality-migration'
import {
  canonicalGenderEqualityPhysicalDatabaseFingerprint,
  canonicalGenderEqualityPhysicalTableFingerprints,
  checksumGenderEqualitySourceRecords,
  type GenderEqualitySourceExport,
  genderEqualityDatamodelBlobFingerprints,
  genderEqualityDatamodelTreeFingerprint,
  genderEqualitySchemaFingerprint,
  genderEqualitySchemaInventory,
  parseGenderEqualitySourceExportJson,
} from '../../gender-equality/gender-equality-source'
import { genderEqualityServingCommits } from '../../gender-equality/gender-equality-version'

const capturedAt = '2026-01-15T12:00:00.000Z'
const createdAt = '2025-01-10T09:00:00.000Z'
const updatedAt = '2025-03-10T09:00:00.000Z'

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

const indexColumn = (name: string) => ({
  name,
  position: 1,
  prefixLength: null,
  descending: false,
})

const column = (
  name: string,
  ordinalPosition: number,
  databaseType: string,
  nullable: boolean,
  textual = false,
) => ({
  name,
  ordinalPosition,
  databaseType,
  nullable,
  defaultExpression: null,
  extra: null,
  collation: textual ? 'utf8mb4_unicode_ci' : null,
})

const physicalTables = {
  Article: {
    engine: 'InnoDB',
    collation: 'utf8mb4_unicode_ci',
    columns: [
      column('id', 1, 'varchar(25)', false, true),
      column('body', 2, 'mediumtext', true, true),
      column('status', 3, 'varchar(191)', false, true),
      column('type', 4, 'varchar(191)', false, true),
      column('createdAt', 5, 'datetime(3)', false),
      column('updatedAt', 6, 'datetime(3)', false),
    ],
    indexes: [
      {
        name: 'Article_type_key',
        kind: 'unique',
        columns: [indexColumn('type')],
      },
      {
        name: 'PRIMARY',
        kind: 'primary',
        columns: [indexColumn('id')],
      },
    ],
    foreignKeys: [],
  },
  Settings: {
    engine: 'InnoDB',
    collation: 'utf8mb4_unicode_ci',
    columns: [
      column('id', 1, 'varchar(25)', false, true),
      column('newsTagId', 2, 'varchar(25)', true, true),
      column('documentsTagId', 3, 'varchar(25)', true, true),
      column('createdAt', 4, 'datetime(3)', false),
      column('updatedAt', 5, 'datetime(3)', false),
    ],
    indexes: [
      {
        name: 'PRIMARY',
        kind: 'primary',
        columns: [indexColumn('id')],
      },
    ],
    foreignKeys: [],
  },
} satisfies GenderEqualitySourceExport['manifest']['physicalTables']

const physicalTableFingerprints =
  canonicalGenderEqualityPhysicalTableFingerprints(physicalTables)
const physicalDatabaseFingerprint =
  canonicalGenderEqualityPhysicalDatabaseFingerprint(physicalTableFingerprints)

type FixtureKind = 'disabled' | 'rich' | 'sparse'

const fixtureScopes = {
  rich: {
    municipalityId: '00000000-0000-4000-8000-000000000301',
    municipalityKey: 'fictional-test-hromada',
    sourceDatabase: 'fictional_gender_equality_hromada',
    assignmentId: 900_301,
    featureAssignment: 'active',
    newsTagId: '51000000-0000-4000-8000-000000000040',
    documentsTagId: '61000000-0000-4000-8000-000000000031',
  },
  sparse: {
    municipalityId: '00000000-0000-4000-8000-000000000302',
    municipalityKey: 'fictional-veselka',
    sourceDatabase: 'fictional_gender_equality_veselka',
    assignmentId: 900_302,
    featureAssignment: 'active',
    newsTagId: null,
    documentsTagId: null,
  },
  disabled: {
    municipalityId: '00000000-0000-4000-8000-000000000303',
    municipalityKey: 'fictional-obrii',
    sourceDatabase: 'fictional_gender_equality_obrii',
    assignmentId: 900_303,
    featureAssignment: 'inactive',
    newsTagId: '53000000-0000-4000-8000-000000000040',
    documentsTagId: '63000000-0000-4000-8000-000000000031',
  },
} as const satisfies Readonly<
  Record<
    FixtureKind,
    {
      readonly municipalityId: string
      readonly municipalityKey: string
      readonly sourceDatabase: string
      readonly assignmentId: number
      readonly featureAssignment: 'active' | 'inactive'
      readonly newsTagId: string | null
      readonly documentsTagId: string | null
    }
  >
>

const sourceArticles = (
  kind: FixtureKind,
): GenderEqualitySourceExport['records']['articles'] => {
  const keys =
    kind === 'rich'
      ? genderEqualitySectionKeys
      : kind === 'sparse'
        ? [
            'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
          ]
        : ['what-is-gender-equality', 'useful-resources']
  return keys.map((type, index) => ({
    id: `fictional-${kind}-article-${String(index + 1).padStart(2, '0')}`,
    type,
    body:
      kind === 'rich' && index === 2
        ? null
        : `<p>Вигаданий матеріал <strong>${type}</strong> для ${kind}.</p>`,
    status:
      kind === 'rich' && index % 3 === 1
        ? ('INACTIVE' as const)
        : ('ACTIVE' as const),
    createdAt,
    updatedAt,
  }))
}

const sourceSettings = (
  kind: FixtureKind,
): GenderEqualitySourceExport['records']['settings'] => {
  if (kind === 'sparse') return []
  return [
    {
      id: `fictional-${kind}-settings`,
      newsTagId: `legacy-${kind}-news-tag`,
      documentsTagId: `legacy-${kind}-documents-tag`,
      createdAt,
      updatedAt,
    },
  ]
}

const createSourceValue = (kind: FixtureKind): GenderEqualitySourceExport => {
  const scope = fixtureScopes[kind]
  const records = {
    articles: sourceArticles(kind),
    settings: sourceSettings(kind),
  }
  return {
    manifest: {
      format: 'dosvit-gender-equality-export/v1',
      snapshotKind: 'full',
      municipalityId: scope.municipalityId,
      featureAssignment: scope.featureAssignment,
      coreAssignment: {
        assignmentId: scope.assignmentId,
        applicationVersionId: 1142,
        applicationRegistrationId: '5e85476c-61cc-4eec-b41d-f1ab48aab8d6',
        slug: 'gender-equality',
        status: scope.featureAssignment,
        favorite: false,
        createdAt,
        updatedAt,
      },
      sourceDatabase: scope.sourceDatabase,
      sourceVersion: '0.0.1-beta.2',
      sourceCommit: genderEqualityServingCommits['0.0.1-beta.2'],
      capturedAt,
      sourceTimezone: 'Europe/Kyiv',
      datamodelTreeFingerprint: genderEqualityDatamodelTreeFingerprint,
      datamodelBlobFingerprints: genderEqualityDatamodelBlobFingerprints,
      schemaFingerprint: genderEqualitySchemaFingerprint,
      physicalDatabaseFingerprint,
      physicalTableFingerprints,
      physicalTables,
      businessTableNames: ['Article', 'Settings'],
      unexpectedBusinessTables: [],
      abandonedPrefixedTables: [],
      abandonedV1Artifacts: [],
      sourceCounts: {
        Article: records.articles.length,
        Settings: records.settings.length,
      },
      recordsChecksum: checksumGenderEqualitySourceRecords(records),
    },
    schemaInventory:
      genderEqualitySchemaInventory as unknown as GenderEqualitySourceExport['schemaInventory'],
    records,
  }
}

const mappedTagDecision = (
  legacyId: string,
  targetId: string | null,
): GenderEqualityTransformDecisions['settings']['newsTag'] =>
  targetId
    ? {
        resolution: 'mapped',
        expectedLegacyTagId: legacyId,
        targetTagId: targetId,
        reasonCode: 'fictional-repeatable-reference-map',
      }
    : null

export const createFictionalGenderEqualityMigrationFixture = (
  kind: FixtureKind,
) => {
  const scope = fixtureScopes[kind]
  const sourceValue = createSourceValue(kind)
  const sourceRaw = JSON.stringify(sourceValue)
  const source = parseGenderEqualitySourceExportJson(sourceRaw)
  const selectedSettings = sourceValue.records.settings[0] ?? null
  const decisionsValue: GenderEqualityTransformDecisions = {
    format: 'dosvit-gender-equality-decisions/v1',
    municipalityId: scope.municipalityId,
    sourceDatabase: scope.sourceDatabase,
    sourceVersion: '0.0.1-beta.2',
    sourceExportChecksum: sha256(sourceRaw),
    physicalDatabaseFingerprint,
    review: {
      reviewId: `fictional-gender-equality-${kind}-review-v1`,
      changeTicket: `FICTIONAL-GE-${scope.assignmentId}`,
      reviewedAt: capturedAt,
    },
    settings: {
      selectedSourceId: selectedSettings?.id ?? null,
      discardedSourceIds: [],
      newsTag: selectedSettings
        ? mappedTagDecision(selectedSettings.newsTagId ?? '', scope.newsTagId)
        : null,
      documentsTag: selectedSettings
        ? mappedTagDecision(
            selectedSettings.documentsTagId ?? '',
            scope.documentsTagId,
          )
        : null,
    },
    richTextReplacements: [],
  }
  const decisionsRaw = JSON.stringify(decisionsValue)
  const decisions = parseGenderEqualityTransformDecisionsJson(decisionsRaw)
  const manifestInput: GenderEqualityManifestInput = {
    municipalityId: scope.municipalityId,
    municipalityKey: scope.municipalityKey,
    sourceDatabase: scope.sourceDatabase,
    sourceVersion: '0.0.1-beta.2',
    exportChecksum: source.rawChecksum,
    batchSize: 4,
  }
  return {
    kind,
    scope,
    sourceValue,
    sourceRaw,
    source,
    decisionsValue,
    decisionsRaw,
    decisions,
    manifest: createGenderEqualityManifest(manifestInput),
    targetReferences: [scope.newsTagId, scope.documentsTagId].filter(
      (value) => value !== null,
    ),
    physicalDatabaseFingerprint,
  }
}

export type FictionalGenderEqualityMigrationFixture = ReturnType<
  typeof createFictionalGenderEqualityMigrationFixture
>
