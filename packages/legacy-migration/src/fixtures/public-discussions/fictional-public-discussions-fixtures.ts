import { createHash } from 'node:crypto'

import { checksumJson } from '../../canonical-json'
import type { JsonValue } from '../../migration-model'
import {
  type PublicDiscussionsTransformDecisions,
  parsePublicDiscussionsTransformDecisions,
} from '../../public-discussions/public-discussions-decisions'
import {
  createPublicDiscussionsManifest,
  type PublicDiscussionsManifestInput,
} from '../../public-discussions/public-discussions-migration'
import type {
  PublicDiscussionsObjectTransfer,
  PublicDiscussionsSourceObjectReader,
} from '../../public-discussions/public-discussions-object-transfer'
import {
  publicDiscussionsServingBusinessTables,
  publicDiscussionsServingRelationOrientation,
  publicDiscussionsServingSchemaFingerprint,
  publicDiscussionsServingSchemaInventory,
  publicDiscussionsServingTableEnvelopes,
} from '../../public-discussions/public-discussions-schema-inventory'
import {
  checksumPublicDiscussionsPhysicalTables,
  checksumPublicDiscussionsSourceObjects,
  createPublicDiscussionsSourceCounts,
  parsePublicDiscussionsSourceExport,
  publicDiscussionsSourceTableRows,
  type VerifiedPublicDiscussionsSourceExport,
} from '../../public-discussions/public-discussions-source'
import type {
  PublicDiscussionsPhysicalTable,
  PublicDiscussionsSourceExport,
  PublicDiscussionsSourceObject,
} from '../../public-discussions/public-discussions-source-schema'
import {
  publicDiscussionsServingCommit,
  publicDiscussionsServingDatamodelBlobs,
  publicDiscussionsServingDatamodelTree,
  publicDiscussionsServingManifestBlob,
  publicDiscussionsServingRootTree,
  publicDiscussionsServingVersion,
} from '../../public-discussions/public-discussions-version'

const defaultMunicipalityId = '00000000-0000-4000-8000-000000000001'
const defaultMunicipalityKey = 'test-hromada'
const capturedAt = '2026-01-15T12:00:00.000Z'

const createdAt = {
  raw: '2025-01-10 11:00:00',
  instant: '2025-01-10T09:00:00.000Z',
} as const
const updatedAt = {
  raw: '2025-01-20 13:30:00',
  instant: '2025-01-20T11:30:00.000Z',
} as const
const openAt = {
  raw: '2026-01-01 10:00:00',
  instant: '2026-01-01T08:00:00.000Z',
} as const
const openEndsAt = {
  raw: '2026-02-01 10:00:00',
  instant: '2026-02-01T08:00:00.000Z',
} as const
const closedAt = {
  raw: '2025-11-01 10:00:00',
  instant: '2025-11-01T08:00:00.000Z',
} as const
const closedEndsAt = {
  raw: '2025-12-01 10:00:00',
  instant: '2025-12-01T08:00:00.000Z',
} as const
const scheduledAt = {
  raw: '2026-02-10 10:00:00',
  instant: '2026-02-10T08:00:00.000Z',
} as const
const scheduledEndsAt = {
  raw: '2026-03-10 10:00:00',
  instant: '2026-03-10T08:00:00.000Z',
} as const
const consultationPastAt = {
  raw: '2025-12-10 10:00:00',
  instant: '2025-12-10T08:00:00.000Z',
} as const

export const fictionalPublicDiscussionsPngBytes = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  ),
)

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const objectKey = 'fictional/public-discussions/inline/community-plan.png'
const sourceUrl = '/legacy/public-discussions/community-plan.png'

const imageObject = (): PublicDiscussionsSourceObject => ({
  storageArea: 'public-discussions-embedded',
  objectKey,
  byteSize: fictionalPublicDiscussionsPngBytes.byteLength,
  sha256: sha256(fictionalPublicDiscussionsPngBytes),
  mediaType: 'image/png',
  contentVerified: true,
  imageVerified: true,
  width: 1,
  height: 1,
})

const timestampFields = { createdAt, updatedAt } as const

const createRecords = (): PublicDiscussionsSourceExport['records'] => ({
  abouts: [{ id: 'about-default', ...timestampFields }],
  aboutTranslations: [
    {
      id: 'about-default-uk',
      lang: 'uk',
      body: `<h2>Громадські обговорення тестової громади</h2><p><img src="${sourceUrl}" alt="Схема вигаданої громади"></p><table><thead><tr><th>Етап</th><th>Стан</th></tr></thead><tbody><tr><td>Обговорення</td><td>Тестове</td></tr></tbody></table><p><img src="${sourceUrl}" alt="Схема вигаданої громади"></p>`,
      ...timestampFields,
    },
  ],
  acts: [
    {
      id: 'act-closed',
      status: 'DISCUSSION_OVER',
      display: 'ACTIVE',
      title: 'Завершене обговорення вигаданого скверу',
      intro: '<p>Повністю синтетичне завершене обговорення.</p>',
      publicationDate: closedAt,
      discussionEndDate: closedEndsAt,
      authorId: 'legacy-community-public-discussions',
      authorType: 'CcStructureUnit',
      initiatorId: 'legacy-community-public-discussions',
      initiatorType: 'CcStructureUnit',
      totalCommentsCount: 0,
      totalLikesCount: 0,
      totalDislikesCount: 0,
      selfCommentsCount: 0,
      ...timestampFields,
    },
    {
      id: 'act-open',
      status: 'ON_DISCUSSION',
      display: 'ACTIVE',
      title: 'План розвитку повністю вигаданої громади',
      intro:
        '<h2>Проєкт плану</h2><p>Долучайтеся до тестового обговорення.</p>',
      publicationDate: openAt,
      discussionEndDate: openEndsAt,
      authorId: 'legacy-community-public-discussions',
      authorType: 'CcStructureUnit',
      initiatorId: 'legacy-enterprise-public-discussions',
      initiatorType: 'EnterprisesRegistryEnterprise',
      totalCommentsCount: 3,
      totalLikesCount: 1,
      totalDislikesCount: 1,
      selfCommentsCount: 2,
      ...timestampFields,
    },
    {
      id: 'act-scheduled',
      status: 'FINAL',
      display: 'ACTIVE',
      title: 'Майбутнє обговорення тестового маршруту',
      intro: '<p>Синтетичне обговорення ще не почалося.</p>',
      publicationDate: scheduledAt,
      discussionEndDate: scheduledEndsAt,
      authorId: 'legacy-enterprise-public-discussions',
      authorType: 'EnterprisesRegistryEnterprise',
      initiatorId: 'legacy-community-public-discussions',
      initiatorType: 'CcStructureUnit',
      totalCommentsCount: 0,
      totalLikesCount: 0,
      totalDislikesCount: 0,
      selfCommentsCount: 0,
      ...timestampFields,
    },
  ],
  actRelatedTemp: [{ nodeId: 'act-open', position: 0, value: 'act-closed' }],
  categories: [
    {
      id: 'category-development',
      color: '#2563eb',
      display: 'ACTIVE',
      ...timestampFields,
    },
  ],
  categoryTranslations: [
    {
      id: 'category-development-uk',
      lang: 'uk-UA',
      name: 'Розвиток тестової громади',
      ...timestampFields,
    },
  ],
  comments: [
    {
      id: 'comment-reply',
      userTemp: 'user-b',
      display: 'ACTIVE',
      message: 'Підтримую цю повністю вигадану пропозицію.',
      totalLikesCount: 0,
      totalDislikesCount: 0,
      ...timestampFields,
    },
    {
      id: 'comment-section',
      userTemp: 'user-a',
      display: 'INACTIVE',
      message: 'Тестовий прихований коментар до розділу.',
      totalLikesCount: 0,
      totalDislikesCount: 0,
      ...timestampFields,
    },
    {
      id: 'comment-top',
      userTemp: 'user-a',
      display: 'ACTIVE',
      message: 'Пропоную додати ще одну вигадану зупинку.',
      totalLikesCount: 1,
      totalDislikesCount: 0,
      ...timestampFields,
    },
  ],
  consultations: [
    {
      id: 'consultation-past',
      dateTime: consultationPastAt,
      status: 'PAST',
      display: 'INACTIVE',
      title: 'Минула тестова зустріч',
      description: '<p>Архівна синтетична консультація.</p>',
      initiatorId: null,
      initiatorType: null,
      addressInfo: null,
      ...timestampFields,
    },
    {
      id: 'consultation-upcoming',
      dateTime: scheduledAt,
      status: 'COMING_UP',
      display: 'ACTIVE',
      title: 'Майбутня зустріч тестової громади',
      description: '<p>Зустріч щодо вигаданого плану розвитку.</p>',
      initiatorId: 'legacy-community-public-discussions',
      initiatorType: 'CcStructureUnit',
      addressInfo: 'Вхід з боку тестової площі',
      ...timestampFields,
    },
  ],
  documents: [
    {
      id: 'document-mirror',
      entityId: 'document-entity',
      ...timestampFields,
    },
  ],
  addresses: [
    {
      id: 'address-past',
      lat: 49.1,
      lon: 31.1,
      postcode: '00001',
      country: 'Україна',
      countryCode: 'UA',
      city: 'Неіснуюче місто',
      state: 'Тестова область',
      district: 'Вигаданий район',
      street: 'вулиця Архівна',
      building: '2',
      apartment: null,
      ...timestampFields,
    },
    {
      id: 'address-upcoming',
      lat: 49.2,
      lon: 31.2,
      postcode: '00002',
      country: 'Україна',
      countryCode: 'UA',
      city: 'Неіснуюче місто',
      state: 'Тестова область',
      district: 'Вигаданий район',
      street: 'вулиця Макетна',
      building: '7',
      apartment: null,
      ...timestampFields,
    },
  ],
  likes: [
    { id: 'like-act', userTemp: 'user-b', type: 'LIKE', ...timestampFields },
    {
      id: 'like-comment',
      userTemp: 'user-b',
      type: 'LIKE',
      ...timestampFields,
    },
    {
      id: 'like-section',
      userTemp: 'user-a',
      type: 'DISLIKE',
      ...timestampFields,
    },
  ],
  sections: [
    {
      id: 'section-closed',
      title: 'Підсумок',
      content: '<p>Синтетичне обговорення завершено.</p>',
      sort: 0,
      totalCommentsCount: 0,
      totalLikesCount: 0,
      totalDislikesCount: 0,
      ...timestampFields,
    },
    {
      id: 'section-open-one',
      title: 'Транспорт',
      content: '<p>Пропозиції щодо вигаданого транспорту.</p>',
      sort: 10,
      totalCommentsCount: 1,
      totalLikesCount: 0,
      totalDislikesCount: 1,
      ...timestampFields,
    },
    {
      id: 'section-open-two',
      title: 'Зелені зони',
      content: '<p>Пропозиції щодо тестових зелених зон.</p>',
      sort: 20,
      totalCommentsCount: 0,
      totalLikesCount: 0,
      totalDislikesCount: 0,
      ...timestampFields,
    },
    {
      id: 'section-scheduled',
      title: null,
      content: '<p>Матеріали з’являться перед початком.</p>',
      sort: 0,
      totalCommentsCount: 0,
      totalLikesCount: 0,
      totalDislikesCount: 0,
      ...timestampFields,
    },
  ],
  tags: [
    {
      id: 'tag-environment',
      display: 'ACTIVE',
      color: '#16a34a',
      ...timestampFields,
    },
    {
      id: 'tag-transport',
      display: 'INACTIVE',
      color: '#64748b',
      ...timestampFields,
    },
  ],
  tagTranslations: [
    {
      id: 'tag-environment-uk',
      lang: 'uk',
      title: 'Довкілля',
      ...timestampFields,
    },
    {
      id: 'tag-transport-uk',
      lang: 'uk',
      title: 'Тестовий транспорт',
      ...timestampFields,
    },
  ],
  types: [
    {
      id: 'type-consultation',
      color: '#7c3aed',
      display: 'ACTIVE',
      ...timestampFields,
    },
  ],
  typeTranslations: [
    {
      id: 'type-consultation-uk',
      lang: 'uk',
      name: 'Електронна консультація',
      ...timestampFields,
    },
  ],
  users: [
    { id: 'user-a', entityId: 'user-entity-a', ...timestampFields },
    { id: 'user-b', entityId: 'user-entity-b', ...timestampFields },
  ],
  aboutTranslationEdges: [{ a: 'about-default', b: 'about-default-uk' }],
  actCategoryEdges: [
    { a: 'act-closed', b: 'category-development' },
    { a: 'act-open', b: 'category-development' },
    { a: 'act-scheduled', b: 'category-development' },
  ],
  actCommentEdges: [
    { a: 'act-open', b: 'comment-reply' },
    { a: 'act-open', b: 'comment-top' },
  ],
  actLikeEdges: [{ a: 'act-open', b: 'like-act' }],
  actTagEdges: [
    { a: 'act-closed', b: 'tag-environment' },
    { a: 'act-open', b: 'tag-environment' },
    { a: 'act-open', b: 'tag-transport' },
  ],
  actConsultationEdges: [
    { a: 'act-closed', b: 'consultation-past' },
    { a: 'act-open', b: 'consultation-upcoming' },
  ],
  actDocumentEdges: [{ a: 'act-open', b: 'document-entity' }],
  actTypeEdges: [
    { a: 'act-closed', b: 'type-consultation' },
    { a: 'act-open', b: 'type-consultation' },
    { a: 'act-scheduled', b: 'type-consultation' },
  ],
  categoryTranslationEdges: [
    { a: 'category-development', b: 'category-development-uk' },
  ],
  commentParentEdges: [{ a: 'comment-reply', b: 'comment-top' }],
  commentUserEdges: [
    { a: 'user-entity-a', b: 'comment-section' },
    { a: 'user-entity-a', b: 'comment-top' },
    { a: 'user-entity-b', b: 'comment-reply' },
  ],
  commentLikeEdges: [{ a: 'comment-top', b: 'like-comment' }],
  likeUserEdges: [
    { a: 'user-entity-a', b: 'like-section' },
    { a: 'user-entity-b', b: 'like-act' },
    { a: 'user-entity-b', b: 'like-comment' },
  ],
  sectionActEdges: [
    { a: 'act-closed', b: 'section-closed' },
    { a: 'act-open', b: 'section-open-one' },
    { a: 'act-open', b: 'section-open-two' },
    { a: 'act-scheduled', b: 'section-scheduled' },
  ],
  sectionCommentEdges: [{ a: 'comment-section', b: 'section-open-one' }],
  sectionLikeEdges: [{ a: 'like-section', b: 'section-open-one' }],
  tagTranslationEdges: [
    { a: 'tag-environment', b: 'tag-environment-uk' },
    { a: 'tag-transport', b: 'tag-transport-uk' },
  ],
  typeTranslationEdges: [{ a: 'type-consultation', b: 'type-consultation-uk' }],
  consultationAddressEdges: [
    { a: 'consultation-past', b: 'address-past' },
    { a: 'consultation-upcoming', b: 'address-upcoming' },
  ],
  inlineAssets: [
    {
      id: 'asset-about-0',
      ownerKind: 'about',
      ownerId: 'about-default',
      bodyImageIndex: 0,
      sourceUrl,
      filename: 'community-plan.png',
      altText: 'Схема вигаданої громади',
      sourceObject: imageObject(),
    },
    {
      id: 'asset-about-1',
      ownerKind: 'about',
      ownerId: 'about-default',
      bodyImageIndex: 1,
      sourceUrl,
      filename: 'community-plan.png',
      altText: 'Схема вигаданої громади',
      sourceObject: imageObject(),
    },
  ],
})

const textualColumn = (name: string): boolean =>
  ![
    'createdAt',
    'updatedAt',
    'publicationDate',
    'discussionEndDate',
    'dateTime',
    'position',
    'sort',
    'totalCommentsCount',
    'totalLikesCount',
    'totalDislikesCount',
    'selfCommentsCount',
    'lat',
    'lon',
  ].includes(name)

const databaseType = (name: string): string => {
  if (
    [
      'createdAt',
      'updatedAt',
      'publicationDate',
      'discussionEndDate',
      'dateTime',
    ].includes(name)
  ) {
    return 'datetime(6)'
  }
  if (['lat', 'lon'].includes(name)) return 'double'
  if (
    [
      'position',
      'sort',
      'totalCommentsCount',
      'totalLikesCount',
      'totalDislikesCount',
      'selfCommentsCount',
    ].includes(name)
  ) {
    return 'int'
  }
  if (['body', 'intro', 'description', 'content', 'message'].includes(name)) {
    return 'longtext'
  }
  return 'varchar(191)'
}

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

const createPhysicalTables = (): PublicDiscussionsPhysicalTable[] =>
  Object.entries(publicDiscussionsServingTableEnvelopes)
    .map(([name, envelope]): PublicDiscussionsPhysicalTable => {
      const nullable = new Set<string>(envelope.nullable)
      const indexes: PublicDiscussionsPhysicalTable['indexes'][number][] =
        envelope.unique.map((columns) => ({
          name:
            columns.length === 1 && columns[0] === 'id'
              ? 'PRIMARY'
              : `${name}_${columns.join('_')}_key`,
          kind:
            columns.length === 1 && columns[0] === 'id' ? 'primary' : 'unique',
          columns: indexColumns(columns),
        }))
      const foreignKeys: PublicDiscussionsPhysicalTable['foreignKeys'][number][] =
        Object.entries(publicDiscussionsServingRelationOrientation)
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
): VerifiedPublicDiscussionsSourceExport => {
  const records = createRecords()
  const physicalTables = createPhysicalTables()
  const tableChecksums = Object.fromEntries(
    Object.entries(publicDiscussionsSourceTableRows(records)).map(
      ([table, rows]) => [table, checksumJson(rows as unknown as JsonValue)],
    ),
  )
  const source: PublicDiscussionsSourceExport = {
    manifest: {
      format: 'dosvit-public-discussions-export/v1',
      snapshotKind: 'full',
      municipalityId,
      featureAssignment,
      coreAssignment: {
        assignmentId: 901,
        applicationVersionId: 1191,
        slug: 'public-discussions',
        status: featureAssignment,
        favorite: true,
        migrateFromAssignmentId: null,
        createdAt: '2024-12-01T08:00:00.000Z',
        updatedAt: capturedAt,
      },
      lineageAssignments: [
        {
          assignmentId: 900,
          applicationVersionId: 1190,
          version: '0.1.1-beta.14',
          status: 'fallback',
          migrateFromAssignmentId: null,
        },
      ],
      sourceDatabase: 'public_discussions_test_hromada_beta15',
      sourceVersion: publicDiscussionsServingVersion,
      sourceCommit: publicDiscussionsServingCommit,
      sourceRootTree: publicDiscussionsServingRootTree,
      datamodelTreeFingerprint: publicDiscussionsServingDatamodelTree,
      datamodelBlobFingerprints: publicDiscussionsServingDatamodelBlobs,
      manifestBlobFingerprint: publicDiscussionsServingManifestBlob,
      schemaFingerprint: publicDiscussionsServingSchemaFingerprint,
      physicalDatabaseFingerprint:
        checksumPublicDiscussionsPhysicalTables(physicalTables),
      sourceTimezone: 'Europe/Kyiv',
      mysqlSessionTimeZone: '+02:00',
      timestampPolicy: 'raw-and-source-timezone-instant',
      capturedAt,
      businessTableNames: [...publicDiscussionsServingBusinessTables],
      metadataTableNames: ['_Migration'],
      unexpectedBusinessTables: [],
      abandonedPrefixedTables: [],
      relationAnomalies: [],
      inlineImageScan: {
        bodyImageSourceCount: 2,
        matchedAssetCount: 2,
        unresolvedSourceUrls: [],
      },
      sourceCounts: createPublicDiscussionsSourceCounts(records),
      tableChecksums,
      recordsChecksum: checksumJson(records as unknown as JsonValue),
      objectsChecksum: checksumPublicDiscussionsSourceObjects(records),
    },
    schemaInventory: publicDiscussionsServingSchemaInventory,
    physicalTables,
    records,
  }
  return parsePublicDiscussionsSourceExport(source)
}

export const fictionalPublicDiscussionsReferenceTargetIds = {
  communityStructure: '71000000-0000-4000-8000-000000000001',
  enterprise: '72000000-0000-4000-8000-000000000001',
  document: '73000000-0000-4000-8000-000000000001',
  actorA: '74000000-0000-4000-8000-000000000001',
  actorB: '74000000-0000-4000-8000-000000000002',
} as const

const normalizedAddress = (
  address: PublicDiscussionsSourceExport['records']['addresses'][number],
) => ({
  displayLabel: `${address.street}, ${address.building}, ${address.city}`,
  country: address.country,
  countryCode: address.countryCode,
  region: address.state,
  district: address.district,
  locality: address.city ?? 'Неіснуюче місто',
  street: address.street ?? 'Невідома вулиця',
  building: address.building ?? '—',
  apartment: address.apartment,
  postcode: address.postcode,
  provider: 'manual' as const,
  providerPlaceId: null,
  latitude: address.lat,
  longitude: address.lon,
})

const createDecisions = (
  source: VerifiedPublicDiscussionsSourceExport,
): PublicDiscussionsTransformDecisions =>
  parsePublicDiscussionsTransformDecisions({
    format: 'dosvit-public-discussions-decisions/v1',
    municipalityId: source.source.manifest.municipalityId,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: publicDiscussionsServingVersion,
    sourceExportChecksum: source.rawChecksum,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    sourceTimezone: source.source.manifest.sourceTimezone,
    mysqlSessionTimeZone: source.source.manifest.mysqlSessionTimeZone,
    review: {
      reviewId: 'fictional-public-discussions-beta15-review-v1',
      changeTicket: 'fictional-public-discussions-migration',
      reviewedBy: 'fixture-reviewer',
      reviewedAt: capturedAt,
    },
    policies: {
      translation: 'single-reviewed-uk-source-row-other-locales-evidence-only',
      mysqlDateTime: 'raw-source-timezone-and-utc-instant',
      lifecycle:
        'preserve-valid-status-and-dates-review-every-unrepresentable-row',
      visibility: 'active-public-inactive-hidden',
      reference: 'explicit-discriminator-and-owning-feature-mapping-only',
      actor: 'external-user-mirror-to-tenant-actor-and-logto-identity',
      participation:
        'preserve-every-comment-and-reaction-no-silent-deduplication',
      relationOrder: 'source-edge-key-then-child-id',
      relatedTemp: 'resolved-act-identities-retained-as-mapping-evidence',
      address: 'legacy-evidence-normalized-as-manual-address',
      media: 'verified-image-bytes-before-ready-metadata',
      richText: 'allowlisted-html-to-managed-tiptap-with-loss-reporting',
      routes: 'canonical-uuid-and-safe-legacy-id-alias',
    },
    datasetClassification: 'fictional',
    productionParticipantApproval: null,
    localeAliases: ['uk', 'uk-ua'],
    translationSelections: [
      {
        kind: 'about',
        ownerId: 'about-default',
        translationId: 'about-default-uk',
      },
      {
        kind: 'category',
        ownerId: 'category-development',
        translationId: 'category-development-uk',
      },
      {
        kind: 'tag',
        ownerId: 'tag-environment',
        translationId: 'tag-environment-uk',
      },
      {
        kind: 'tag',
        ownerId: 'tag-transport',
        translationId: 'tag-transport-uk',
      },
      {
        kind: 'type',
        ownerId: 'type-consultation',
        translationId: 'type-consultation-uk',
      },
    ],
    actorMappings: [
      {
        legacyUserId: 'user-a',
        targetActorId: fictionalPublicDiscussionsReferenceTargetIds.actorA,
        logtoSubject: 'fictional-public-discussions-user-a',
        logtoOrganizationId: 'fictional-test-hromada',
        displayName: 'Тестова користувачка А',
      },
      {
        legacyUserId: 'user-b',
        targetActorId: fictionalPublicDiscussionsReferenceTargetIds.actorB,
        logtoSubject: 'fictional-public-discussions-user-b',
        logtoOrganizationId: 'fictional-test-hromada',
        displayName: 'Тестовий користувач Б',
      },
    ],
    communityStructureMappings: [
      {
        legacyId: 'legacy-community-public-discussions',
        targetId:
          fictionalPublicDiscussionsReferenceTargetIds.communityStructure,
        targetLabel: 'Відділ вигаданого розвитку',
      },
    ],
    enterpriseMappings: [
      {
        legacyId: 'legacy-enterprise-public-discussions',
        targetId: fictionalPublicDiscussionsReferenceTargetIds.enterprise,
        targetLabel: 'КП «Тестове підприємство»',
      },
    ],
    documentMappings: [
      {
        legacyId: 'document-mirror',
        targetId: fictionalPublicDiscussionsReferenceTargetIds.document,
      },
    ],
    addressResolutions: source.source.records.addresses.map((address) => ({
      addressId: address.id,
      sourceAddressSha256: checksumJson(address as unknown as JsonValue),
      address: normalizedAddress(address),
      reason: 'Deterministic fictional municipality fixture normalization',
    })),
    richTextReplacements: [],
    textReplacements: [],
    ambiguousTimestampApprovals: [],
    lifecycleResolutions: [],
    consultationStartResolutions: [],
  })

export type FictionalPublicDiscussionsFixture = {
  readonly source: VerifiedPublicDiscussionsSourceExport
  readonly decisions: PublicDiscussionsTransformDecisions
  readonly manifest: ReturnType<typeof createPublicDiscussionsManifest>
  readonly objects: ReadonlyMap<string, Uint8Array>
  readonly referenceTargetIds: typeof fictionalPublicDiscussionsReferenceTargetIds
}

export const createFictionalPublicDiscussionsFixture = (input?: {
  readonly municipalityId?: string | undefined
  readonly municipalityKey?: string | undefined
  readonly featureAssignment?: 'active' | 'inactive' | undefined
}): FictionalPublicDiscussionsFixture => {
  const municipalityId = input?.municipalityId ?? defaultMunicipalityId
  const source = createSource(
    municipalityId,
    input?.featureAssignment ?? 'active',
  )
  const manifestInput: PublicDiscussionsManifestInput = {
    municipalityId,
    municipalityKey: input?.municipalityKey ?? defaultMunicipalityKey,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: publicDiscussionsServingVersion,
    exportChecksum: source.rawChecksum,
    batchSize: 3,
  }
  return {
    source,
    decisions: createDecisions(source),
    manifest: createPublicDiscussionsManifest(manifestInput),
    objects: new Map([
      [objectKey, Uint8Array.from(fictionalPublicDiscussionsPngBytes)],
    ]),
    referenceTargetIds: fictionalPublicDiscussionsReferenceTargetIds,
  }
}

export const createFictionalPublicDiscussionsObjectReader = (
  fixture: FictionalPublicDiscussionsFixture,
): PublicDiscussionsSourceObjectReader => ({
  read: async ({ objectKey: requestedKey }) => {
    const bytes = fixture.objects.get(requestedKey)
    return bytes ? Uint8Array.from(bytes) : null
  },
})

export const createFictionalPublicDiscussionsObjectTransfer = (
  fixture: FictionalPublicDiscussionsFixture,
): {
  readonly transfer: PublicDiscussionsObjectTransfer
  readonly targetBytes: Map<string, Uint8Array>
} => {
  const targetBytes = new Map<string, Uint8Array>()
  return {
    targetBytes,
    transfer: {
      reader: createFictionalPublicDiscussionsObjectReader(fixture),
      copier: {
        inspect: async ({ objectKey: targetKey }) => {
          const bytes = targetBytes.get(targetKey)
          return bytes
            ? { byteSize: bytes.byteLength, sha256: sha256(bytes) }
            : null
        },
        copy: async ({ objectKey: targetKey }, bytes) => {
          targetBytes.set(targetKey, Uint8Array.from(bytes))
        },
        remove: async ({ objectKey: targetKey }) => {
          targetBytes.delete(targetKey)
        },
        inventory: async (namespacePrefix) =>
          [...targetBytes.entries()]
            .filter(([targetKey]) => targetKey.startsWith(namespacePrefix))
            .map(([targetKey, bytes]) => ({
              objectKey: targetKey,
              byteSize: bytes.byteLength,
              sha256: sha256(bytes),
            })),
      },
    },
  }
}
