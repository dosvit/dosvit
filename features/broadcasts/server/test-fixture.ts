import type {
  BroadcastAboutAdmin,
  BroadcastAdminVideo,
  BroadcastReferences,
} from '@dosvit/contracts/broadcasts'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { normalizeDeterministicTestObjectIdentity } from '@dosvit/stored-objects/test-fixture-content'

import type { BroadcastsRepositorySeed } from './repository'

type FixtureConfiguration = {
  readonly prefix: string
  readonly documentsPrefix: string
  readonly token: string
}

const fixtureConfiguration = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '81000000',
    documentsPrefix: '61000000',
    token: 'hromada',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '82000000',
    documentsPrefix: '62000000',
    token: 'veselka',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '83000000',
    documentsPrefix: '63000000',
    token: 'obrii',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

const fixtureId = (prefix: string, suffix: number): string =>
  `${prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

export type BroadcastsTestFixture = BroadcastsRepositorySeed & {
  readonly references: BroadcastReferences
  readonly videos: readonly BroadcastAdminVideo[]
  readonly aboutSections: readonly BroadcastAboutAdmin[]
  readonly storedObjects: NonNullable<BroadcastsRepositorySeed['storedObjects']>
  readonly seededAuditEventId: string
}

const aboutDocument = (label: string): TiptapDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: `Це повністю вигаданий опис розділу «${label}» для повторюваних тестів.`,
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Тестова довідка',
          marks: [
            {
              type: 'link',
              attrs: { href: 'https://broadcasts.example.test/guide' },
            },
          ],
        },
      ],
    },
  ],
})

const aboutHtml = (label: string): string =>
  `<p>Це повністю вигаданий опис розділу «${label}» для повторюваних тестів.</p><p><a href="https://broadcasts.example.test/guide" rel="noopener noreferrer">Тестова довідка</a></p>`

const videoUrls = (youtubeVideoId: string) => ({
  youtubeVideoId,
  youtubeWatchUrl: `https://www.youtube.com/watch?v=${youtubeVideoId}`,
  youtubeEmbedUrl: `https://www.youtube-nocookie.com/embed/${youtubeVideoId}`,
})

/**
 * Produces stable Broadcasts data that shares governance IDs with the
 * deterministic Documents fixture for the same fictional municipality.
 */
export const createBroadcastsTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): BroadcastsTestFixture => {
  const configuration =
    fixtureConfiguration[municipalityId as keyof typeof fixtureConfiguration]
  if (!configuration) {
    throw new Error(
      `No Broadcasts test fixture is defined for ${municipalityId}`,
    )
  }

  const id = (suffix: number): string => fixtureId(configuration.prefix, suffix)
  const documentId = (suffix: number): string =>
    fixtureId(configuration.documentsPrefix, suffix)
  const timestamp = seededAt.toISOString()
  const convocation: BroadcastReferences['convocations'][number] = {
    id: documentId(51),
    title: 'I тестове скликання',
    sortOrder: 10,
  }
  const councilSession: BroadcastReferences['sessions'][number] = {
    id: documentId(61),
    title: '7',
    sortOrder: 10,
    convocation,
  }
  const standaloneSession: BroadcastReferences['sessions'][number] = {
    id: documentId(62),
    title: '3',
    sortOrder: null,
    convocation: null,
  }
  const references: BroadcastReferences = {
    convocations: [convocation],
    sessions: [councilSession, standaloneSession],
  }
  const commonTitle = ` · ${municipalityName}`
  const coverIdentity = normalizeDeterministicTestObjectIdentity({
    objectId: id(191),
    ownerFeature: 'broadcasts',
    originalName: `broadcast-cover-${configuration.token}.jpg`,
    mediaType: 'image/jpeg',
    sizeBytes: 6_000,
  })
  const cover = {
    id: coverIdentity.objectId,
    originalName: coverIdentity.originalName,
    mediaType: coverIdentity.mediaType,
    sizeBytes: coverIdentity.sizeBytes,
    imageUrl: `https://media.example.test/${configuration.token}/broadcast-cover.webp`,
  } as const
  const coverObject = {
    municipalityId,
    ownerFeature: 'broadcasts',
    ...cover,
    state: 'ready',
  } as const

  return {
    municipalityId,
    references,
    storedObjects: [coverObject],
    videos: [
      {
        id: id(11),
        kind: 'board_meeting',
        state: 'published',
        title: `Тестове засідання ради${commonTitle}`,
        description: 'Вигаданий запис засідання без реальних учасників.',
        durationLabel: '48 хв',
        ...videoUrls('TstBoard001'),
        eventAt: '2025-12-18T09:00:00.000Z',
        session: councilSession,
        convocation,
        cover,
        createdAt: timestamp,
        updatedAt: timestamp,
        archivedAt: null,
      },
      {
        id: id(12),
        kind: 'board_meeting',
        state: 'published',
        title: `Майбутня дата тестового засідання${commonTitle}`,
        description:
          'Опублікований запис залишається видимим попри майбутню дату події.',
        durationLabel: null,
        ...videoUrls('TstBoard002'),
        eventAt: '2099-01-15T11:00:00.000Z',
        session: standaloneSession,
        convocation: null,
        cover: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        archivedAt: null,
      },
      {
        id: id(13),
        kind: 'board_meeting',
        state: 'draft',
        title: `Чернетка тестової трансляції${commonTitle}`,
        description: null,
        durationLabel: '30 хв',
        ...videoUrls('TstBoard003'),
        eventAt: '2026-01-10T10:00:00.000Z',
        session: councilSession,
        convocation,
        cover: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        archivedAt: null,
      },
      {
        id: id(14),
        kind: 'board_meeting',
        state: 'archived',
        title: `Архівна тестова трансляція${commonTitle}`,
        description: 'Приватний архівний запис.',
        durationLabel: null,
        ...videoUrls('TstBoard004'),
        eventAt: '2025-10-01T10:00:00.000Z',
        session: null,
        convocation: null,
        cover: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        archivedAt: timestamp,
      },
      {
        id: id(15),
        kind: 'surveillance',
        state: 'published',
        title: `Тестова оглядова камера${commonTitle}`,
        description:
          'Вигаданий потік для перевірки розділу без зовнішнього запиту.',
        durationLabel: null,
        ...videoUrls('TstWatch001'),
        eventAt: '2025-12-19T12:00:00.000Z',
        session: null,
        convocation: null,
        cover: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        archivedAt: null,
      },
    ],
    aboutSections: [
      {
        kind: 'board_meeting',
        body: aboutDocument('Засідання ради'),
        bodyHtml: aboutHtml('Засідання ради'),
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        kind: 'surveillance',
        body: aboutDocument('Оглядові камери'),
        bodyHtml: aboutHtml('Оглядові камери'),
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    seededAuditEventId: id(99),
  }
}
