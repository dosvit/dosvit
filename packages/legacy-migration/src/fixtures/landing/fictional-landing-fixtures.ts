import { checksumJson } from '../../canonical-json'
import { landingBundledPartners } from '../../landing/landing-bundled-partners'
import type { LandingTransformDecisions } from '../../landing/landing-decisions'
import {
  createLandingManifest,
  type LandingManifestInput,
} from '../../landing/landing-migration'
import type { LandingSourceObjectReader } from '../../landing/landing-object-transfer'
import {
  canonicalLandingPhysicalDatabaseFingerprint,
  checksumLandingSourceObjects,
  createLandingSourceCounts,
  landingServingSchemaFingerprint,
  landingServingTableEnvelope,
  landingServingTableNames,
  parseLandingSourceExport,
  type VerifiedLandingSourceExport,
} from '../../landing/landing-source'
import type {
  LandingSourceExport,
  LandingSourceRecords,
} from '../../landing/landing-source-schema'
import {
  type LandingSourceVersion,
  landingDatamodelBlobs,
  landingDatamodelTree,
  landingReleaseIdentity,
} from '../../landing/landing-version'
import type { JsonValue } from '../../migration-model'

const timestamp = '2024-06-15T09:30:00.000Z'

const municipality = {
  active: {
    id: '41b4ecad-740a-5b27-9c6c-bf2482de55d1',
    key: 'vyhadana-dibrova',
    database: 'fictional_landing_active',
    assignmentId: 7_701,
    applicationRegistrationId: '6cd3a8de-3c86-5c04-b17b-2e5f51dd5a7d',
  },
  inactive: {
    id: 'fa70b5e7-708a-58b8-98a7-b972cf08fd31',
    key: 'vyhadanyi-berezhok',
    database: 'fictional_landing_inactive',
    assignmentId: 7_702,
    applicationRegistrationId: 'd038383e-3154-5261-a58a-7e5dbe117783',
  },
} as const

const baseRecords = (): LandingSourceRecords => ({
  settings: [
    {
      id: 'settings-1',
      blazonSize: 'BIG',
      titleFontSize: 'MIDDLE',
      blazonPosition: 'LEFT',
      blazonTitleView: 'ON_THE_COVER',
      informersView: 'OVER_COVER',
      coverType: 'SLIDER',
      displayHead: true,
      informerSize: 'MIDDLE',
      informerWithCover: true,
      displayWelcomeMessage: true,
      welcomeMessage: 'Ласкаво просимо до повністю вигаданої громади.',
      tilesCornerType: 'CURLED',
      tilesShape: 'SQUARE',
      tilesSize: 'SMALL',
      video: 'https://www.youtube.com/watch?v=TestVideo01',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  files: [
    {
      id: 'file-cover',
      path: '/landing/settings/gc-logo.png',
      filename: 'fictional-cover.png',
      mimetype: 'image/png',
      encoding: '7bit',
      legacySize: landingBundledPartners[0].source.byteSize,
      sourceObject: {
        ...landingBundledPartners[0].source,
        imageDecodeVerified: true,
        snapshotStable: true,
      },
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: 'file-gallery',
      path: '/landing/gallery/usaid-logo.png',
      filename: 'fictional-gallery.png',
      mimetype: 'image/png',
      encoding: '7bit',
      legacySize: landingBundledPartners[1].source.byteSize,
      sourceObject: {
        ...landingBundledPartners[1].source,
        imageDecodeVerified: true,
        snapshotStable: true,
      },
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: 'file-partner',
      path: '/landing/partners/socialboost-logo.png',
      filename: 'fictional-partner.png',
      mimetype: 'image/png',
      encoding: '7bit',
      legacySize: landingBundledPartners[2].source.byteSize,
      sourceObject: {
        ...landingBundledPartners[2].source,
        imageDecodeVerified: true,
        snapshotStable: true,
      },
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  informers: [
    {
      id: 'informer-residents',
      order: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: 'informer-villages',
      order: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  informerTranslations: [
    {
      id: 'informer-residents-uk',
      lang: 'uk',
      title: 'Вигаданих мешканців',
      value: '12345',
      description: 'Лише тестові дані',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: 'informer-villages-uk',
      lang: 'uk_UA',
      title: 'Тестових сіл',
      value: '17',
      description: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  informerTranslationEdges: [
    {
      informerId: 'informer-residents',
      translationId: 'informer-residents-uk',
    },
    { informerId: 'informer-villages', translationId: 'informer-villages-uk' },
  ],
  tiles: [
    {
      id: 'tile-news',
      order: 0,
      applicationName: 'news',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: 'tile-structure',
      order: 1,
      applicationName: 'cc-structure',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: 'tile-budget',
      order: 2,
      applicationName: 'pb-integration',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  widgets: [
    {
      id: 'widget-news',
      order: 0,
      applicationName: 'news',
      name: 'latest_news',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: 'widget-budget',
      order: 1,
      applicationName: 'pb-integration',
      name: 'participation_budget',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  partners: [
    {
      id: 'partner-1',
      link: 'https://fictional-partner.example.test/',
      order: 0,
      status: 'ACTIVE',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  links: [
    {
      id: 'useful-1',
      link: 'https://fictional-guide.example.test/',
      order: 0,
      status: 'INACTIVE',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  linkTranslations: [
    {
      id: 'useful-1-uk',
      lang: 'uk',
      title: 'Вигаданий довідник',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  linkTranslationEdges: [{ linkId: 'useful-1', translationId: 'useful-1-uk' }],
  attachments: [],
  attachmentTranslations: [],
  attachmentFileEdges: [],
  attachmentTranslationEdges: [],
  galleries: [{ id: 'gallery-1', createdAt: timestamp, updatedAt: timestamp }],
  galleryItems: [
    { id: 'gallery-item-1', createdAt: timestamp, updatedAt: timestamp },
  ],
  galleryItemTranslations: [
    {
      id: 'gallery-item-1-uk',
      lang: 'uk',
      title: 'Вигаданий краєвид',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  galleryItemEdges: [
    {
      galleryId: 'gallery-1',
      galleryItemId: 'gallery-item-1',
      sourcePosition: 0,
    },
  ],
  galleryItemFileEdges: [
    { galleryItemId: 'gallery-item-1', fileId: 'file-gallery' },
  ],
  galleryItemTranslationEdges: [
    { galleryItemId: 'gallery-item-1', translationId: 'gallery-item-1-uk' },
  ],
  settingsCoverEdges: [{ settingsId: 'settings-1', fileId: 'file-cover' }],
  settingsGalleryEdges: [{ settingsId: 'settings-1', galleryId: 'gallery-1' }],
  settingsAttachmentEdges: [],
  partnerFileEdges: [{ partnerId: 'partner-1', fileId: 'file-partner' }],
})

const checksumIds = (ids: readonly string[]): string =>
  checksumJson([...ids].sort())

const createFixture = (input: {
  readonly state: keyof typeof municipality
  readonly version: LandingSourceVersion
}): {
  readonly municipalityKey: string
  readonly source: VerifiedLandingSourceExport
  readonly decisions: LandingTransformDecisions
  readonly manifest: ReturnType<typeof createLandingManifest>
} => {
  const configuration = municipality[input.state]
  const records = baseRecords()
  const identity = landingReleaseIdentity[input.version]
  const exportValue: LandingSourceExport = {
    manifest: {
      format: 'dosvit-landing-export/v1',
      snapshotKind: 'full',
      collectorVersion: 'fictional-landing-collector/1',
      snapshotIsolation: 'REPEATABLE READ',
      municipalityId: configuration.id,
      featureAssignment: input.state,
      coreAssignment: {
        assignmentId: configuration.assignmentId,
        applicationVersionId: identity.applicationVersionId,
        applicationRegistrationId: configuration.applicationRegistrationId,
        slug: 'landing',
        status: input.state,
        favorite: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      coreRouting: {
        defaultFeatureKey: input.state === 'active' ? 'landing' : 'news',
        menuDisabled: false,
      },
      coreEnabledFeatureKeys:
        input.state === 'active'
          ? ['community-structure', 'landing', 'news']
          : ['community-structure', 'news'],
      sourceDatabase: configuration.database,
      sourceVersion: input.version,
      sourceCommit: identity.commit,
      sourceRootTree: identity.rootTree,
      appTreeFingerprint: identity.appTree,
      capturedAt: timestamp,
      sourceTimezone: 'Europe/Kyiv',
      mysqlSessionTimeZone: '+03:00',
      timestampPolicy: 'mysql-local-converted-to-offset-instants',
      datamodelTreeFingerprint: landingDatamodelTree,
      datamodelBlobFingerprints: landingDatamodelBlobs,
      manifestBlobFingerprint: identity.manifestBlob,
      detailedFileAuditAvailable: identity.detailedFileAuditAvailable,
      schemaFingerprint: landingServingSchemaFingerprint,
      tableEnvelope: Object.fromEntries(
        Object.entries(landingServingTableEnvelope).map(([name, columns]) => [
          name,
          [...columns],
        ]),
      ),
      physicalDatabaseFingerprint: canonicalLandingPhysicalDatabaseFingerprint(
        landingServingTableEnvelope,
      ),
      businessTableNames: [...landingServingTableNames],
      unexpectedBusinessTables: [],
      migrationMetadataTables: [],
      abandonedPrefixedTables: [],
      relationAnomalies: [],
      snapshotAnomalies: [],
      sourceCounts: createLandingSourceCounts(records),
      recordsChecksum: checksumJson(records as unknown as JsonValue),
      objectsChecksum: checksumLandingSourceObjects(records),
    },
    records,
  }
  const source = parseLandingSourceExport(exportValue)
  const galleryEvidence = records.galleryItemEdges.map(
    ({ galleryItemId, sourcePosition }) => ({ galleryItemId, sourcePosition }),
  )
  const decisions: LandingTransformDecisions = {
    format: 'dosvit-landing-decisions/v1',
    municipalityId: configuration.id,
    sourceDatabase: configuration.database,
    sourceVersion: input.version,
    sourceExportChecksum: source.rawChecksum,
    physicalDatabaseFingerprint:
      exportValue.manifest.physicalDatabaseFingerprint,
    review: {
      reviewId: `fictional-${input.state}-landing-review`,
      reviewedAt: timestamp,
      reviewer: 'DOSVIT fictional fixture',
    },
    settingsSingleton: {
      sourceSettingsIdsChecksum: checksumIds(['settings-1']),
      selectedSettingsId: 'settings-1',
      reason: 'The fictional source has exactly one Settings row.',
    },
    translations: [
      [
        'Informer',
        'informer-residents',
        ['informer-residents-uk'],
        'informer-residents-uk',
      ],
      [
        'Informer',
        'informer-villages',
        ['informer-villages-uk'],
        'informer-villages-uk',
      ],
      [
        'GalleryItem',
        'gallery-item-1',
        ['gallery-item-1-uk'],
        'gallery-item-1-uk',
      ],
      ['Link', 'useful-1', ['useful-1-uk'], 'useful-1-uk'],
    ].map(([entityType, ownerId, candidates, selectedTranslationId]) => ({
      entityType: entityType as 'Informer' | 'GalleryItem' | 'Link',
      ownerId: ownerId as string,
      candidateTranslationIdsChecksum: checksumIds(candidates as string[]),
      selectedTranslationId: selectedTranslationId as string,
      reason: 'The fixture has one explicit Ukrainian translation.',
    })),
    urls: [
      {
        entityType: 'Partner',
        legacyId: 'partner-1',
        sourceValue: 'https://fictional-partner.example.test/',
        targetUrl: 'https://fictional-partner.example.test/',
        reason: 'Already a safe absolute fixture URL.',
      },
      {
        entityType: 'Link',
        legacyId: 'useful-1',
        sourceValue: 'https://fictional-guide.example.test/',
        targetUrl: 'https://fictional-guide.example.test/',
        reason: 'Already a safe absolute fixture URL.',
      },
    ],
    videos: [
      {
        settingsId: 'settings-1',
        sourceValue: 'https://www.youtube.com/watch?v=TestVideo01',
        youtubeVideoId: 'TestVideo01',
        reason: 'Extracted from the reviewed fixture watch URL.',
      },
    ],
    tileMappings: [
      {
        tileId: 'tile-news',
        sourceApplicationName: 'news',
        targetFeatureKey: 'news',
        reason: 'Canonical key is unchanged.',
      },
      {
        tileId: 'tile-structure',
        sourceApplicationName: 'cc-structure',
        targetFeatureKey: 'community-structure',
        reason: 'Legacy key is canonicalized at the boundary.',
      },
      {
        tileId: 'tile-budget',
        sourceApplicationName: 'pb-integration',
        targetFeatureKey: 'participation-budget',
        reason: 'Legacy key is canonicalized at the boundary.',
      },
    ],
    widgetMappings: [
      {
        widgetId: 'widget-news',
        sourceApplicationName: 'news',
        sourceName: 'latest_news',
        targetContributionKey: 'news.latest-news',
        reason: 'Exact compiled contribution mapping.',
      },
      {
        widgetId: 'widget-budget',
        sourceApplicationName: 'pb-integration',
        sourceName: 'participation_budget',
        targetContributionKey: 'participation-budget.participation-budget',
        reason:
          'Legacy source tuple maps to the canonical target contribution.',
      },
    ],
    partnerLabels: [
      {
        partnerId: 'partner-1',
        label: 'Вигаданий партнер громади',
        reason: 'Reviewed accessible fixture label.',
      },
    ],
    galleryOrders: [
      {
        galleryId: 'gallery-1',
        sourceItemsChecksum: checksumIds(['gallery-item-1']),
        sourceOrderingChecksum: checksumJson(galleryEvidence),
        orderedItemIds: ['gallery-item-1'],
        reason:
          'The captured source return position is stable in this fixture.',
      },
    ],
    welcomeTextReplacements: [],
    optionalCoverOmissions: [],
  }
  const manifestInput: LandingManifestInput = {
    municipalityId: configuration.id,
    municipalityKey: configuration.key,
    sourceDatabase: configuration.database,
    sourceVersion: input.version,
    exportChecksum: source.rawChecksum,
    batchSize: 4,
  }
  return {
    municipalityKey: configuration.key,
    source,
    decisions,
    manifest: createLandingManifest(manifestInput),
  }
}

export const fictionalLandingFixtures = [
  createFixture({ state: 'active', version: '0.3.3-beta.7' }),
  createFixture({ state: 'inactive', version: '0.3.3-beta.8' }),
] as const

export const createFictionalLandingFixture = createFixture

export const createFictionalLandingObjectReader =
  (): LandingSourceObjectReader => ({
    read: async (source) => {
      if (source.storageArea !== 'legacy-web-front-bundle') return null
      try {
        const { readFile } = await import('node:fs/promises')
        return Uint8Array.from(
          await readFile(
            new URL(
              `../../../../../legacy/web-front/${source.objectKey}`,
              import.meta.url,
            ),
          ),
        )
      } catch {
        return null
      }
    },
  })
