import { createHash } from 'node:crypto'

import { checksumJson } from '../../canonical-json'
import type { JsonValue } from '../../migration-model'
import {
  parseSurveyTransformDecisions,
  type SurveyTransformDecisions,
} from '../../survey/survey-decisions'
import {
  createSurveyManifest,
  type SurveyManifestInput,
} from '../../survey/survey-migration'
import type {
  SurveyObjectTransfer,
  SurveySourceObjectReader,
} from '../../survey/survey-object-transfer'
import {
  surveyServingBusinessTables,
  surveyServingRelationOrientation,
  surveyServingSchemaFingerprint,
  surveyServingSchemaInventory,
  surveyServingTableEnvelopes,
} from '../../survey/survey-schema-inventory'
import {
  checksumSurveyPhysicalTables,
  checksumSurveySourceObjects,
  createSurveySourceCounts,
  parseSurveySourceExport,
  surveySourceTableRows,
  type VerifiedSurveySourceExport,
} from '../../survey/survey-source'
import type {
  SurveyPhysicalTable,
  SurveySourceExport,
  SurveySourceObject,
} from '../../survey/survey-source-schema'
import {
  surveyServingApplicationTree,
  surveyServingCommit,
  surveyServingDatamodelBlobs,
  surveyServingDatamodelTree,
  surveyServingManifestBlob,
  surveyServingRootTree,
  surveyServingVersion,
} from '../../survey/survey-version'

const defaultMunicipalityId = '00000000-0000-4000-8000-000000000001'
const defaultMunicipalityKey = 'test-hromada'
const capturedAt = '2025-02-03T12:00:00.000Z'

const createdAt = {
  raw: '2025-01-10 11:00:00',
  instant: '2025-01-10T09:00:00.000Z',
} as const
const updatedAt = {
  raw: '2025-02-02 13:30:00',
  instant: '2025-02-02T11:30:00.000Z',
} as const
const startsAt = {
  raw: '2025-01-15 10:00:00',
  instant: '2025-01-15T08:00:00.000Z',
} as const
const endsAt = {
  raw: '2025-01-31 18:00:00',
  instant: '2025-01-31T16:00:00.000Z',
} as const

const timestampFields = { createdAt, updatedAt } as const

export const fictionalSurveyPdfBytes = new TextEncoder().encode(
  '%PDF-1.4\n% Fictional Survey fixture attachment\n%%EOF',
)

const sha256 = (value: Uint8Array | string): string =>
  createHash('sha256').update(value).digest('hex')

const sourceObjectKey = 'fictional/survey/attachments/context.pdf'

const sourceObject: SurveySourceObject = {
  storageArea: 'attachments',
  objectKey: sourceObjectKey,
  byteSize: fictionalSurveyPdfBytes.byteLength,
  sha256: sha256(fictionalSurveyPdfBytes),
  mediaType: 'application/pdf',
  contentVerified: true,
}

const createRecords = (): SurveySourceExport['records'] => ({
  about: [{ id: 'about-main', ...timestampFields }],
  aboutTranslations: [
    {
      id: 'about-main-uk',
      lang: 'uk',
      body: '<h2>Про тестові опитування</h2><p>Повністю вигадані дані громади.</p>',
      ...timestampFields,
    },
  ],
  categories: [
    {
      id: 'category-spaces',
      slug: 'hromadski-prostory',
      color: '#336699',
      display: 'ACTIVE',
      ...timestampFields,
    },
  ],
  categoryTranslations: [
    {
      id: 'category-spaces-uk',
      lang: 'uk-UA',
      name: 'Громадські простори',
      ...timestampFields,
    },
  ],
  comments: [
    {
      id: 'comment-reply',
      userTemp: 'legacy-member-survey',
      display: 'INACTIVE',
      message: 'Це прихована вигадана відповідь.',
      totalLikesCount: 0,
      totalDislikesCount: 0,
      ...timestampFields,
    },
    {
      id: 'comment-root',
      userTemp: 'legacy-member-survey',
      display: 'ACTIVE',
      message: 'Це повністю вигаданий коментар.',
      totalLikesCount: 1,
      totalDislikesCount: 0,
      ...timestampFields,
    },
  ],
  documentMirrors: [
    {
      entityId: 'document-mirror-entity',
      externalId: 'legacy-document-survey',
      ...timestampFields,
    },
  ],
  files: [
    {
      id: 'file-context',
      path: '/legacy/survey/context.pdf',
      filename: 'context.pdf',
      mimetype: 'application/pdf',
      encoding: '7bit',
      legacySize: fictionalSurveyPdfBytes.byteLength,
      sourceObject,
      ...timestampFields,
    },
  ],
  likes: [
    {
      id: 'like-comment-root',
      userTemp: 'legacy-member-survey',
      type: 'LIKE',
      ...timestampFields,
    },
  ],
  questions: [
    {
      id: 'question-multiple',
      type: 'MULTIPLE',
      title: 'Що потрібно додати?',
      ...timestampFields,
    },
    {
      id: 'question-single',
      type: 'SINGLE',
      title: 'Який варіант вам ближчий?',
      ...timestampFields,
    },
    {
      id: 'question-text',
      type: 'TEXT',
      title: 'Що ще варто врахувати?',
      ...timestampFields,
    },
  ],
  responses: [
    {
      id: 'response-multiple-a',
      userTemp: 'legacy-member-survey',
      text: null,
      ...timestampFields,
    },
    {
      id: 'response-multiple-b',
      userTemp: 'legacy-member-survey',
      text: null,
      ...timestampFields,
    },
    {
      id: 'response-single',
      userTemp: 'legacy-member-survey',
      text: null,
      ...timestampFields,
    },
    {
      id: 'response-text',
      userTemp: 'legacy-member-survey',
      text: 'Додати більше зелені та місць для відпочинку.',
      ...timestampFields,
    },
  ],
  surveys: [
    {
      id: 'survey-finished',
      status: 'FINISHED',
      display: 'ACTIVE',
      title: 'Майбутнє вигаданої площі',
      description:
        '<h2>Контекст</h2><p>Оберіть повністю вигаданий сценарій оновлення площі.</p>',
      surveyStart: startsAt,
      surveyStop: endsAt,
      withComment: true,
      extraInfo: true,
      totalCommentsCount: 2,
      totalLikesCount: 0,
      totalDislikesCount: 0,
      ...timestampFields,
    },
  ],
  surveyAttachments: [{ id: 'attachment-context', ...timestampFields }],
  users: [
    {
      entityId: 'user-mirror-entity',
      externalId: 'legacy-member-survey',
      ...timestampFields,
    },
  ],
  variants: [
    {
      id: 'variant-multiple-benches',
      title: 'Лавки',
      ...timestampFields,
    },
    {
      id: 'variant-multiple-trees',
      title: 'Дерева',
      ...timestampFields,
    },
    {
      id: 'variant-single-a',
      title: 'Пішохідний простір',
      ...timestampFields,
    },
    {
      id: 'variant-single-b',
      title: 'Змішаний простір',
      ...timestampFields,
    },
  ],
  documentTempRows: [
    {
      surveyId: 'survey-finished',
      position: 0,
      value: 'legacy-document-survey',
    },
  ],
  relations: {
    aboutTranslations: [{ a: 'about-main', b: 'about-main-uk' }],
    categoryTranslations: [{ a: 'category-spaces', b: 'category-spaces-uk' }],
    commentParents: [{ a: 'comment-reply', b: 'comment-root' }],
    commentUsers: [
      { a: 'comment-reply', b: 'user-mirror-entity' },
      { a: 'comment-root', b: 'user-mirror-entity' },
    ],
    documentSurveys: [{ a: 'document-mirror-entity', b: 'survey-finished' }],
    fileAttachments: [{ a: 'file-context', b: 'attachment-context' }],
    commentLikes: [{ a: 'comment-root', b: 'like-comment-root' }],
    likeUsers: [{ a: 'like-comment-root', b: 'user-mirror-entity' }],
    questionResponses: [
      { a: 'question-multiple', b: 'response-multiple-a' },
      { a: 'question-multiple', b: 'response-multiple-b' },
      { a: 'question-single', b: 'response-single' },
      { a: 'question-text', b: 'response-text' },
    ],
    questionSurveys: [
      { a: 'question-multiple', b: 'survey-finished' },
      { a: 'question-single', b: 'survey-finished' },
      { a: 'question-text', b: 'survey-finished' },
    ],
    responseUsers: [
      { a: 'response-multiple-a', b: 'user-mirror-entity' },
      { a: 'response-multiple-b', b: 'user-mirror-entity' },
      { a: 'response-single', b: 'user-mirror-entity' },
      { a: 'response-text', b: 'user-mirror-entity' },
    ],
    surveyCategories: [{ a: 'category-spaces', b: 'survey-finished' }],
    surveyComments: [
      { a: 'comment-reply', b: 'survey-finished' },
      { a: 'comment-root', b: 'survey-finished' },
    ],
    surveyAttachments: [{ a: 'survey-finished', b: 'attachment-context' }],
    surveyLikes: [],
    surveyResponses: [
      { a: 'response-multiple-a', b: 'survey-finished' },
      { a: 'response-multiple-b', b: 'survey-finished' },
      { a: 'response-single', b: 'survey-finished' },
      { a: 'response-text', b: 'survey-finished' },
    ],
    questionVariants: [
      { a: 'question-multiple', b: 'variant-multiple-benches' },
      { a: 'question-multiple', b: 'variant-multiple-trees' },
      { a: 'question-single', b: 'variant-single-a' },
      { a: 'question-single', b: 'variant-single-b' },
    ],
    variantResponses: [
      { a: 'response-multiple-a', b: 'variant-multiple-benches' },
      { a: 'response-multiple-b', b: 'variant-multiple-trees' },
      { a: 'response-single', b: 'variant-single-a' },
    ],
  },
})

const databaseType = (name: string): string => {
  if (
    name === 'createdAt' ||
    name === 'updatedAt' ||
    name === 'surveyStart' ||
    name === 'surveyStop'
  ) {
    return 'datetime(6)'
  }
  if (name === 'position' || name === 'size' || name.startsWith('total')) {
    return 'int'
  }
  if (name === 'withComment' || name === 'extraInfo') return 'tinyint(1)'
  if (
    name === 'body' ||
    name === 'description' ||
    name === 'message' ||
    name === 'text'
  ) {
    return 'longtext'
  }
  return 'varchar(191)'
}

const textualColumn = (name: string): boolean =>
  ![
    'createdAt',
    'updatedAt',
    'surveyStart',
    'surveyStop',
    'position',
    'size',
    'withComment',
    'extraInfo',
    'totalCommentsCount',
    'totalLikesCount',
    'totalDislikesCount',
  ].includes(name)

const indexColumns = (names: readonly string[]) =>
  names.map((name, index) => ({
    name,
    position: index + 1,
    prefixLength: null,
    descending: false,
  }))

const compareNames = (
  left: { readonly name: string },
  right: { readonly name: string },
): number => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0)

const createPhysicalTables = (): SurveyPhysicalTable[] =>
  Object.entries(surveyServingTableEnvelopes)
    .map(([name, envelope]): SurveyPhysicalTable => {
      const nullable = new Set<string>(envelope.nullable)
      const indexes: SurveyPhysicalTable['indexes'][number][] =
        envelope.unique.map((columns) => ({
          name:
            columns.length === 1 && columns[0] === 'id'
              ? 'PRIMARY'
              : `${name}_${columns.join('_')}_key`,
          kind:
            columns.length === 1 && columns[0] === 'id' ? 'primary' : 'unique',
          columns: indexColumns(columns),
        }))
      const foreignKeys: SurveyPhysicalTable['foreignKeys'][number][] =
        Object.entries(surveyServingRelationOrientation)
          .filter(([source]) => source.startsWith(`${name}.`))
          .map(([source, target]) => {
            const sourceColumn = source.slice(name.length + 1)
            const separator = target.lastIndexOf('.')
            return {
              name: `${name}_${sourceColumn}_fkey`,
              columns: [sourceColumn],
              referencedTable: target.slice(0, separator),
              referencedColumns: [target.slice(separator + 1)],
              updateRule: 'CASCADE',
              deleteRule: 'CASCADE',
            }
          })
      return {
        name,
        engine: 'InnoDB',
        collation: 'utf8mb4_unicode_ci',
        columns: envelope.columns.map((columnName, index) => ({
          name: columnName,
          ordinalPosition: index + 1,
          databaseType: databaseType(columnName),
          nullable: nullable.has(columnName),
          defaultExpression: null,
          extra: null,
          collation: textualColumn(columnName) ? 'utf8mb4_unicode_ci' : null,
        })),
        indexes: indexes.sort(compareNames),
        foreignKeys: foreignKeys.sort(compareNames),
      }
    })
    .sort(compareNames)

const createSource = (
  municipalityId: string,
  featureAssignment: 'active' | 'inactive',
): VerifiedSurveySourceExport => {
  const records = createRecords()
  const physicalTables = createPhysicalTables()
  const tableChecksums = Object.fromEntries(
    Object.entries(surveySourceTableRows(records)).map(([table, rows]) => [
      table,
      checksumJson(rows as unknown as JsonValue),
    ]),
  )
  const source: SurveySourceExport = {
    manifest: {
      format: 'dosvit-survey-export/v1',
      snapshotKind: 'full',
      municipalityId,
      featureAssignment,
      coreAssignment: {
        assignmentId: 901,
        applicationVersionId: 1196,
        slug: 'survey',
        status: featureAssignment,
        favorite: true,
        migrateFromAssignmentId: null,
        createdAt: '2024-12-01T08:00:00.000Z',
        updatedAt: capturedAt,
      },
      fallbackAssignments: [],
      sourceDatabase: 'survey_test_hromada_beta18',
      sourceVersion: surveyServingVersion,
      sourceCommit: surveyServingCommit,
      sourceRootTree: surveyServingRootTree,
      applicationTreeFingerprint: surveyServingApplicationTree,
      datamodelTreeFingerprint: surveyServingDatamodelTree,
      datamodelBlobFingerprints: surveyServingDatamodelBlobs,
      manifestBlobFingerprint: surveyServingManifestBlob,
      schemaFingerprint: surveyServingSchemaFingerprint,
      physicalDatabaseFingerprint: checksumSurveyPhysicalTables(physicalTables),
      sourceTimezone: 'Europe/Kyiv',
      mysqlSessionTimeZone: '+02:00',
      timestampPolicy: 'raw-and-source-timezone-instant',
      capturedAt,
      businessTableNames: [...surveyServingBusinessTables],
      metadataTableNames: ['_Migration'],
      unexpectedBusinessTables: [],
      abandonedPrefixedTables: [],
      scalarListAnomalies: [],
      relationAnomalies: [],
      sourceCounts: createSurveySourceCounts(records),
      tableChecksums,
      recordsChecksum: checksumJson(records as unknown as JsonValue),
      objectsChecksum: checksumSurveySourceObjects(records),
    },
    schemaInventory: surveyServingSchemaInventory,
    physicalTables,
    records,
  }
  return parseSurveySourceExport(source)
}

export const fictionalSurveyTargetIds = {
  actor: '86000000-0000-4000-8000-000000000001',
  document: '86000000-0000-4000-8000-000000000002',
} as const

const createDecisions = (
  source: VerifiedSurveySourceExport,
): SurveyTransformDecisions =>
  parseSurveyTransformDecisions({
    format: 'dosvit-survey-decisions/v1',
    municipalityId: source.source.manifest.municipalityId,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: surveyServingVersion,
    sourceExportChecksum: source.rawChecksum,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    sourceTimezone: source.source.manifest.sourceTimezone,
    mysqlSessionTimeZone: source.source.manifest.mysqlSessionTimeZone,
    review: {
      reviewId: 'fictional-survey-beta18-review-v1',
      changeTicket: 'fictional-survey-migration',
      reviewedBy: 'fixture-reviewer',
      reviewedAt: capturedAt,
    },
    policies: {
      translation: 'single-reviewed-uk-source-row-other-locales-evidence-only',
      mysqlDateTime: 'raw-source-timezone-and-utc-instant',
      lifecycle: 'reviewed-per-survey-no-inference',
      ordering: 'reviewed-explicit-source-relation-order',
      questionnaire: 'single-exactly-one-multiple-one-to-all-text-max-5000',
      questionnaireTimestamps: 'source-evidence-only',
      submissions:
        'group-by-survey-and-reviewed-target-actor-one-answer-per-question',
      demographics: 'reviewed-snapshot-or-explicit-source-unavailability',
      textAnswers: 'retain-exact-private-to-participant-and-authorized-admin',
      responseTimestamps:
        'submission-max-created-at-individual-values-source-evidence-only',
      commentsAndReactions: 'retain-exact-no-survey-level-likes',
      documents:
        'mirror-and-temp-set-equality-position-retained-in-source-evidence',
      media: 'verified-bytes-before-ready-metadata',
      richText: 'allowlisted-html-to-tiptap',
      routeContinuity: 'legacy-id-public-lookup-canonical-uuid-redirect',
    },
    localeAliases: ['uk', 'uk-ua'],
    translationSelections: [
      {
        kind: 'about',
        ownerId: 'about-main',
        translationId: 'about-main-uk',
      },
      {
        kind: 'category',
        ownerId: 'category-spaces',
        translationId: 'category-spaces-uk',
      },
    ],
    actorMappings: [
      {
        legacyActorId: 'legacy-member-survey',
        targetActorId: fictionalSurveyTargetIds.actor,
        targetDisplayName: 'Вигадана учасниця опитування',
        evidence: 'Fictional Logto membership fixture',
      },
    ],
    documentMappings: [
      {
        legacyDocumentId: 'legacy-document-survey',
        targetDocumentId: fictionalSurveyTargetIds.document,
      },
    ],
    categoryStateResolutions: [],
    surveyQuestionOrder: [
      {
        surveyId: 'survey-finished',
        questionIds: ['question-single', 'question-multiple', 'question-text'],
      },
    ],
    questionVariantOrder: [
      {
        questionId: 'question-multiple',
        variantIds: ['variant-multiple-benches', 'variant-multiple-trees'],
      },
      {
        questionId: 'question-single',
        variantIds: ['variant-single-a', 'variant-single-b'],
      },
      { questionId: 'question-text', variantIds: [] },
    ],
    surveyAttachmentOrder: [
      { surveyId: 'survey-finished', attachmentIds: ['attachment-context'] },
    ],
    lifecycleResolutions: [
      {
        surveyId: 'survey-finished',
        lifecycle: 'finished',
        visibility: 'public',
        startsAt: '2025-01-15T08:00:00.000000Z',
        endsAt: '2025-01-31T16:00:00.000000Z',
        finishedAt: '2025-01-31T16:00:00.000000Z',
        manualFinishReason: null,
        commentsEnabled: true,
        collectsDemographics: true,
        rationale: 'Exact finished source lifecycle and schedule',
      },
    ],
    demographicDecisions: [
      {
        disposition: 'snapshot',
        surveyId: 'survey-finished',
        legacyActorId: 'legacy-member-survey',
        ageBand: '26_TO_40',
        gender: 'UNDISCLOSED',
        consentVersion: 'fictional-survey-consent-v1',
        capturedAt: '2025-02-02T11:30:00.000Z',
        evidence: 'Fictional external profile snapshot',
      },
    ],
    richTextReplacements: [],
    valueReplacements: [],
    ambiguousTimestampApprovals: [],
  })

export type FictionalSurveyFixture = {
  readonly source: VerifiedSurveySourceExport
  readonly decisions: SurveyTransformDecisions
  readonly manifest: ReturnType<typeof createSurveyManifest>
  readonly objects: ReadonlyMap<string, Uint8Array>
  readonly targetIds: typeof fictionalSurveyTargetIds
}

export const createFictionalSurveyFixture = (input?: {
  readonly municipalityId?: string | undefined
  readonly municipalityKey?: string | undefined
  readonly featureAssignment?: 'active' | 'inactive' | undefined
}): FictionalSurveyFixture => {
  const municipalityId = input?.municipalityId ?? defaultMunicipalityId
  const source = createSource(
    municipalityId,
    input?.featureAssignment ?? 'active',
  )
  const manifestInput: SurveyManifestInput = {
    municipalityId,
    municipalityKey: input?.municipalityKey ?? defaultMunicipalityKey,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: surveyServingVersion,
    exportChecksum: source.rawChecksum,
    batchSize: 3,
  }
  return {
    source,
    decisions: createDecisions(source),
    manifest: createSurveyManifest(manifestInput),
    objects: new Map([
      [sourceObjectKey, Uint8Array.from(fictionalSurveyPdfBytes)],
    ]),
    targetIds: fictionalSurveyTargetIds,
  }
}

export const createFictionalSurveyObjectReader = (
  fixture: FictionalSurveyFixture,
): SurveySourceObjectReader => ({
  read: async ({ objectKey }) => {
    const bytes = fixture.objects.get(objectKey)
    return bytes ? Uint8Array.from(bytes) : null
  },
})

export const createFictionalSurveyObjectTransfer = (
  fixture: FictionalSurveyFixture,
): {
  readonly transfer: SurveyObjectTransfer
  readonly targetBytes: Map<string, Uint8Array>
} => {
  const targetBytes = new Map<string, Uint8Array>()
  return {
    targetBytes,
    transfer: {
      reader: createFictionalSurveyObjectReader(fixture),
      copier: {
        inspect: async ({ objectKey }) => {
          const bytes = targetBytes.get(objectKey)
          return bytes
            ? { byteSize: bytes.byteLength, sha256: sha256(bytes) }
            : null
        },
        copy: async ({ objectKey }, bytes) => {
          targetBytes.set(objectKey, Uint8Array.from(bytes))
        },
        remove: async ({ objectKey }) => {
          targetBytes.delete(objectKey)
        },
        inventory: async (namespacePrefix) =>
          [...targetBytes.entries()]
            .filter(([objectKey]) => objectKey.startsWith(namespacePrefix))
            .map(([objectKey, bytes]) => ({
              objectKey,
              byteSize: bytes.byteLength,
              sha256: sha256(bytes),
            })),
      },
    },
  }
}
