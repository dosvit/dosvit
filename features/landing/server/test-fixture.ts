import type {
  LandingAdminInformer,
  LandingAdminSection,
  LandingAdminShortcut,
  LandingAdminUsefulLink,
  LandingCommunityHead,
  LandingContributionKey,
} from '@dosvit/contracts/landing'
import {
  deterministicTestObjectSha256,
  normalizeDeterministicTestObjectIdentity,
} from '@dosvit/stored-objects/test-fixture-content'

import type {
  LandingGalleryItemSeed,
  LandingPartnerSeed,
  LandingRepositorySeed,
  LandingStoredObjectSeed,
} from './repository'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly currentHeadId: string
}

const fixtureConfiguration = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '91000000',
    token: 'hromada',
    currentHeadId: '21000000-0000-4000-8000-000000000001',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '92000000',
    token: 'veselka',
    currentHeadId: '22000000-0000-4000-8000-000000000001',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '93000000',
    token: 'obrii',
    currentHeadId: '23000000-0000-4000-8000-000000000001',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

const fixtureId = (prefix: string, suffix: number): string =>
  `${prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

export type LandingTestFixture = LandingRepositorySeed & {
  readonly communityHead: LandingCommunityHead
  readonly seededAuditEventId: string
}

/**
 * Produces unmistakably fictional, network-independent Landing content for the
 * three registered municipality databases. Every identity and timestamp is
 * derived from explicit fixture input.
 */
export const createLandingTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): LandingTestFixture => {
  const configuration =
    fixtureConfiguration[municipalityId as keyof typeof fixtureConfiguration]
  if (!configuration) {
    throw new Error(`No Landing test fixture is defined for ${municipalityId}`)
  }

  const id = (suffix: number): string => fixtureId(configuration.prefix, suffix)
  const timestamp = seededAt.toISOString()
  const imageObject = (
    suffix: number,
    role: string,
    mediaType: 'image/png' | 'image/webp' = 'image/webp',
  ): LandingStoredObjectSeed => {
    const extension = mediaType === 'image/png' ? 'png' : 'webp'
    const objectId = id(suffix)
    const originalName = `fictional-${configuration.token}-${role}.${extension}`
    const sizeBytes =
      mediaType === 'image/webp'
        ? 4_000
        : role.includes('partner')
          ? 3_000
          : 43_000
    const identity = normalizeDeterministicTestObjectIdentity({
      objectId,
      ownerFeature: 'landing',
      originalName,
      mediaType,
      sizeBytes,
    })
    return {
      id: objectId,
      municipalityId,
      ownerFeature: 'landing',
      objectKey: `originals/${municipalityId}/landing/${objectId}.${extension}`,
      originalName,
      mediaType,
      sizeBytes: identity.sizeBytes,
      sha256: deterministicTestObjectSha256(identity),
      state: 'ready',
      createdAt: timestamp,
      readyAt: timestamp,
      retiredAt: null,
      deletedAt: null,
      imageUrl: `https://images-${configuration.token}.example.test/landing/${role}.${extension}`,
    }
  }

  const storedObjects = [
    imageObject(1, 'cover', 'image/png'),
    imageObject(2, 'gallery-one'),
    imageObject(3, 'gallery-two'),
    imageObject(4, 'partner-built-in-one', 'image/png'),
    imageObject(5, 'partner-built-in-two', 'image/png'),
    imageObject(6, 'partner-built-in-three', 'image/png'),
    imageObject(7, 'partner-custom-one', 'image/png'),
    imageObject(8, 'partner-custom-two', 'image/png'),
    imageObject(9, 'partner-inactive', 'image/png'),
    {
      ...imageObject(10, 'spare-pending'),
      state: 'pending' as const,
      readyAt: null,
    },
  ]

  const gallery: LandingGalleryItemSeed[] = [
    {
      id: id(21),
      objectId: id(2),
      altText: `Вигаданий краєвид · ${municipalityName}`,
      sortOrder: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(22),
      objectId: id(3),
      altText: `Тестовий громадський простір · ${municipalityName}`,
      sortOrder: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ]

  const informers: LandingAdminInformer[] = [
    {
      id: id(31),
      value: '12 345',
      title: 'Вигаданих мешканців',
      description: 'Число існує лише для тесту',
      sortOrder: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(32),
      value: '17',
      title: 'Тестових населених пунктів',
      description: null,
      sortOrder: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(33),
      value: '100%',
      title: 'Фіктивних даних',
      description: 'Жодних реальних контактів',
      sortOrder: 2,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ]

  const shortcutKeys = ['news', 'documents', 'links', 'calendar'] as const
  const shortcuts: LandingAdminShortcut[] = shortcutKeys.map(
    (featureKey, sortOrder) => ({
      id: id(40 + sortOrder),
      featureKey,
      sortOrder,
      createdAt: timestamp,
      updatedAt: timestamp,
    }),
  )

  const contributionKeys = [
    'news.latest-news',
    'documents.latest-documents',
    'calendar.latest-events',
    'links.external-links',
    'services.latest-services',
    'survey.latest-surveys',
  ] as const satisfies readonly LandingContributionKey[]
  const sections: LandingAdminSection[] = contributionKeys.map(
    (contributionKey, sortOrder) => ({
      id: id(50 + sortOrder),
      contributionKey,
      sortOrder,
      createdAt: timestamp,
      updatedAt: timestamp,
    }),
  )

  const partner = (
    suffix: number,
    logoSuffix: number,
    label: string,
    isActive: boolean,
    sortOrder: number,
  ): LandingPartnerSeed => ({
    id: id(suffix),
    logoObjectId: id(logoSuffix),
    label,
    url: `https://partner-${configuration.token}-${sortOrder}.example.test`,
    isActive,
    sortOrder,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  const partners = [
    partner(61, 4, 'Вигаданий партнер програми A', true, 0),
    partner(62, 5, 'Вигаданий партнер програми B', true, 1),
    partner(63, 6, 'Вигаданий партнер програми C', true, 2),
    partner(64, 7, `Тестовий партнер · ${municipalityName}`, true, 3),
    partner(65, 8, 'Навчальна фіктивна організація', true, 4),
    partner(66, 9, 'Неактивний вигаданий партнер', false, 5),
  ]

  const usefulLinks: LandingAdminUsefulLink[] = [
    {
      id: id(71),
      title: 'Тестовий каталог громади',
      url: `https://catalogue-${configuration.token}.example.test`,
      isActive: true,
      sortOrder: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(72),
      title: 'Вигаданий довідковий ресурс',
      url: `https://guide-${configuration.token}.example.test`,
      isActive: true,
      sortOrder: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: id(73),
      title: 'Неактивне тестове посилання',
      url: `https://inactive-${configuration.token}.example.test`,
      isActive: false,
      sortOrder: 2,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ]

  return {
    municipalityId,
    storedObjects,
    appearance: {
      emblemSize: 'large',
      titleSize: 'large',
      emblemAlignment: 'left',
      identitySurface: 'cover',
      informersSurface: 'separate',
      coverMode: 'slider',
      coverObjectId: id(1),
      showCommunityHead: true,
      informerSize: 'medium',
      informerCardsHaveBackground: true,
      welcomeEnabled: true,
      welcomeText: `Це повністю вигадана сторінка громади «${municipalityName}».\nДані призначені лише для повторюваних тестів.`,
      shortcutCorner: 'rounded',
      shortcutShape: 'square',
      shortcutSize: 'small',
      youtubeVideoId: 'TestVideo01',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    gallery,
    informers,
    shortcuts,
    sections,
    partners,
    usefulLinks,
    communityHead: {
      id: configuration.currentHeadId,
      name: 'Олена Тестова',
      position: 'Вигадана голова громади',
      profilePath: `/cc-structure/unit/fictional-head-${configuration.token}`,
      photoUrl: `https://images-${configuration.token}.example.test/community-structure/head.webp`,
    },
    seededAuditEventId: id(99),
  }
}
