import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type {
  PublicDiscussionActType,
  PublicDiscussionCategory,
  PublicDiscussionSettings,
  PublicDiscussionTag,
} from '@dosvit/contracts/public-discussions'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import { sanitizeManagedRichText } from '@dosvit/rich-text'

import type {
  PublicDiscussionActRecord,
  PublicDiscussionCommentRecord,
  PublicDiscussionConsultationRecord,
  PublicDiscussionReactionRecord,
  PublicDiscussionSectionRecord,
  PublicDiscussionsRepositorySeed,
} from './repository'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly featureEnabled: boolean
  readonly scenario: 'complete' | 'sparse' | 'disabled'
  readonly communityStructureUnitId: string
  readonly enterpriseId: string
  readonly documentPrefix: string
}

const fixtureConfiguration = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '81000000',
    token: 'hromada',
    featureEnabled: true,
    scenario: 'complete',
    communityStructureUnitId: '21000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000011',
    documentPrefix: '61000000',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '82000000',
    token: 'veselka',
    featureEnabled: true,
    scenario: 'sparse',
    communityStructureUnitId: '22000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000111',
    documentPrefix: '62000000',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '83000000',
    token: 'obrii',
    featureEnabled: false,
    scenario: 'disabled',
    communityStructureUnitId: '23000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000211',
    documentPrefix: '63000000',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

type RequiredFixtureSeed = PublicDiscussionsRepositorySeed & {
  readonly settings: PublicDiscussionSettings
  readonly categories: readonly PublicDiscussionCategory[]
  readonly types: readonly PublicDiscussionActType[]
  readonly tags: readonly PublicDiscussionTag[]
  readonly acts: readonly PublicDiscussionActRecord[]
  readonly consultations: readonly PublicDiscussionConsultationRecord[]
  readonly comments: readonly PublicDiscussionCommentRecord[]
  readonly reactions: readonly PublicDiscussionReactionRecord[]
  readonly communityStructureUnits: readonly CommunityStructureUnitReference[]
  readonly enterprises: readonly EnterpriseReference[]
  readonly documents: readonly DocumentReference[]
}

export type PublicDiscussionsTestFixture = RequiredFixtureSeed & {
  readonly featureEnabled: boolean
  readonly ids: {
    readonly usedCategory: string
    readonly unusedCategory: string
    readonly usedType: string
    readonly usedTag: string
    readonly primaryAct: string
    readonly primarySection: string
    readonly topLevelComment: string
    readonly replyComment: string
    readonly upcomingConsultation: string
    readonly firstActor: string
    readonly secondActor: string
  }
}

const fixtureId = (
  configuration: FixtureConfiguration,
  suffix: number,
): string =>
  `${configuration.prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const documentId = (
  configuration: FixtureConfiguration,
  suffix: number,
): string =>
  `${configuration.documentPrefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const richText = (text: string): TiptapManagedDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text }],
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
              attrs: { href: 'https://discussions.example.test/guide' },
            },
          ],
        },
      ],
    },
  ],
})

const sanitizeFixtureRichText = (document: TiptapManagedDocument) =>
  sanitizeManagedRichText(document, {
    resolveManagedImageUrl: () => null,
  })

const section = (
  id: string,
  anchorKey: string,
  title: string,
  position: number,
): PublicDiscussionSectionRecord => {
  const content = sanitizeFixtureRichText(
    richText(`Повністю вигаданий текст розділу «${title}».`),
  )
  return {
    id,
    anchorKey,
    title,
    content: content.document,
    contentHtml: content.html,
    position,
  }
}

const dictionary = (
  id: string,
  name: string,
  timestamp: string,
  color: string | null,
): PublicDiscussionCategory => ({
  id,
  name,
  color,
  isActive: true,
  revision: 0,
  createdAt: timestamp,
  updatedAt: timestamp,
})

const buildAct = (input: {
  readonly id: string
  readonly token: string
  readonly title: string
  readonly lifecycle: PublicDiscussionActRecord['lifecycle']
  readonly visibility: PublicDiscussionActRecord['visibility']
  readonly opensAt: string
  readonly closesAt: string
  readonly categoryId: string
  readonly typeId: string
  readonly tagId: string
  readonly authorId: string
  readonly initiatorId: string
  readonly documentId: string
  readonly sections: readonly PublicDiscussionSectionRecord[]
  readonly timestamp: string
}): PublicDiscussionActRecord => {
  const intro = sanitizeFixtureRichText(
    richText(`Вигаданий вступ до обговорення «${input.title}».`),
  )
  return {
    id: input.id,
    legacyId: `legacy-${input.token}-${input.id.slice(-3)}`,
    title: input.title,
    lifecycle: input.lifecycle,
    visibility: input.visibility,
    intro: intro.document,
    introHtml: intro.html,
    categoryId: input.categoryId,
    typeId: input.typeId,
    tagIds: [input.tagId],
    author: { kind: 'community-structure-unit', id: input.authorId },
    initiator: { kind: 'enterprise', id: input.initiatorId },
    opensAt: input.opensAt,
    closesAt: input.closesAt,
    sections: input.sections,
    relatedDocumentIds: [input.documentId],
    revision: 0,
    createdAt: input.timestamp,
    updatedAt: input.timestamp,
    archivedAt: null,
    closedAt: null,
    closeReason: null,
  }
}

const addressFor = (token: string) => ({
  displayLabel: `вул. Макетна, 7, Неіснуюче місто · ${token}`,
  country: 'Україна',
  countryCode: 'UA',
  region: 'Тестова область',
  district: null,
  locality: 'Неіснуюче місто',
  street: 'вулиця Макетна',
  building: '7',
  apartment: null,
  postcode: '00000',
  provider: 'manual' as const,
  providerPlaceId: null,
  latitude: 49.001,
  longitude: 31.001,
})

const buildConsultation = (input: {
  readonly id: string
  readonly token: string
  readonly title: string
  readonly startsAt: string
  readonly visibility: PublicDiscussionConsultationRecord['visibility']
  readonly initiatorId: string
  readonly actIds: readonly string[]
  readonly timestamp: string
}): PublicDiscussionConsultationRecord => {
  const description = sanitizeFixtureRichText(
    richText(`Вигаданий опис консультації «${input.title}».`),
  )
  return {
    id: input.id,
    legacyId: `legacy-consultation-${input.token}-${input.id.slice(-3)}`,
    title: input.title,
    description: description.document,
    descriptionHtml: description.html,
    startsAt: input.startsAt,
    visibility: input.visibility,
    initiator: { kind: 'enterprise', id: input.initiatorId },
    address: addressFor(input.token),
    addressNote: 'Вхід через умовні тестові двері.',
    actIds: input.actIds,
    revision: 0,
    createdAt: input.timestamp,
    updatedAt: input.timestamp,
    archivedAt: null,
  }
}

/**
 * Builds complete, sparse, and feature-disabled fictional municipality slices.
 * Fixed UUIDs and business timestamps make replacing the slice idempotent.
 */
export const createPublicDiscussionsTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): PublicDiscussionsTestFixture => {
  const configuration =
    fixtureConfiguration[municipalityId as keyof typeof fixtureConfiguration]
  if (!configuration) {
    throw new Error(
      `No Public Discussions test fixture is defined for ${municipalityId}`,
    )
  }

  const id = (suffix: number): string => fixtureId(configuration, suffix)
  const timestamp = seededAt.toISOString()
  const usedCategory = dictionary(
    id(1),
    'Розвиток вигаданого простору',
    timestamp,
    '#2563eb',
  )
  const unusedCategory = dictionary(
    id(2),
    'Невикористана тестова категорія',
    timestamp,
    '#6b7280',
  )
  const usedType: PublicDiscussionActType = dictionary(
    id(3),
    'Проєкт тестового рішення',
    timestamp,
    '#047857',
  )
  const usedTag: PublicDiscussionTag = dictionary(
    id(5),
    'Макет громади',
    timestamp,
    null,
  )
  const primarySection = section(
    id(111),
    'main-proposal',
    'Основна вигадана пропозиція',
    0,
  )
  const secondarySection = section(
    id(112),
    'implementation',
    'Тестове впровадження',
    10,
  )
  const primaryDocumentId = documentId(configuration, 101)
  const primaryAct = buildAct({
    id: id(101),
    token: configuration.token,
    title: `Вигадане обговорення простору · ${municipalityName}`,
    lifecycle: 'scheduled',
    visibility: 'public',
    opensAt:
      configuration.scenario === 'sparse'
        ? '2026-09-01T09:00:00.000Z'
        : '2026-08-01T09:00:00.000Z',
    closesAt: '2026-09-30T18:00:00.000Z',
    categoryId: usedCategory.id,
    typeId: usedType.id,
    tagId: usedTag.id,
    authorId: configuration.communityStructureUnitId,
    initiatorId: configuration.enterpriseId,
    documentId: primaryDocumentId,
    sections: [primarySection, secondarySection],
    timestamp,
  })

  const acts: PublicDiscussionActRecord[] = [primaryAct]
  if (configuration.scenario === 'complete') {
    acts.push(
      buildAct({
        id: id(102),
        token: configuration.token,
        title: `Завершене вигадане обговорення · ${municipalityName}`,
        lifecycle: 'scheduled',
        visibility: 'public',
        opensAt: '2026-06-01T09:00:00.000Z',
        closesAt: '2026-07-01T18:00:00.000Z',
        categoryId: usedCategory.id,
        typeId: usedType.id,
        tagId: usedTag.id,
        authorId: configuration.communityStructureUnitId,
        initiatorId: configuration.enterpriseId,
        documentId: primaryDocumentId,
        sections: [
          section(id(113), 'closed-proposal', 'Завершена пропозиція', 0),
        ],
        timestamp,
      }),
      buildAct({
        id: id(103),
        token: configuration.token,
        title: `Приховане вигадане обговорення · ${municipalityName}`,
        lifecycle: 'scheduled',
        visibility: 'hidden',
        opensAt: '2026-08-01T09:00:00.000Z',
        closesAt: '2026-09-30T18:00:00.000Z',
        categoryId: usedCategory.id,
        typeId: usedType.id,
        tagId: usedTag.id,
        authorId: configuration.communityStructureUnitId,
        initiatorId: configuration.enterpriseId,
        documentId: primaryDocumentId,
        sections: [
          section(id(114), 'hidden-proposal', 'Прихована пропозиція', 0),
        ],
        timestamp,
      }),
      buildAct({
        id: id(104),
        token: configuration.token,
        title: `Публічно позначена чернетка · ${municipalityName}`,
        lifecycle: 'draft',
        visibility: 'public',
        opensAt: '2026-08-01T09:00:00.000Z',
        closesAt: '2026-09-30T18:00:00.000Z',
        categoryId: usedCategory.id,
        typeId: usedType.id,
        tagId: usedTag.id,
        authorId: configuration.communityStructureUnitId,
        initiatorId: configuration.enterpriseId,
        documentId: primaryDocumentId,
        sections: [
          section(id(115), 'draft-proposal', 'Чернеткова пропозиція', 0),
        ],
        timestamp,
      }),
    )
  }

  const consultations: PublicDiscussionConsultationRecord[] = [
    buildConsultation({
      id: id(301),
      token: configuration.token,
      title: `Майбутня тестова консультація · ${municipalityName}`,
      startsAt: '2026-08-20T12:00:00.000Z',
      visibility: 'public',
      initiatorId: configuration.enterpriseId,
      actIds: [primaryAct.id],
      timestamp,
    }),
  ]
  if (configuration.scenario === 'complete') {
    consultations.push(
      buildConsultation({
        id: id(302),
        token: configuration.token,
        title: `Минула тестова консультація · ${municipalityName}`,
        startsAt: '2026-07-10T12:00:00.000Z',
        visibility: 'public',
        initiatorId: configuration.enterpriseId,
        actIds: [id(102)],
        timestamp,
      }),
      buildConsultation({
        id: id(303),
        token: configuration.token,
        title: `Прихована тестова консультація · ${municipalityName}`,
        startsAt: '2026-08-25T12:00:00.000Z',
        visibility: 'hidden',
        initiatorId: configuration.enterpriseId,
        actIds: [primaryAct.id],
        timestamp,
      }),
    )
  }

  const firstActor = id(901)
  const secondActor = id(902)
  const comments: PublicDiscussionCommentRecord[] =
    configuration.scenario === 'complete'
      ? [
          {
            id: id(201),
            target: { kind: 'act', id: primaryAct.id },
            parentId: null,
            actor: {
              id: firstActor,
              displayName: 'Вигадана учасниця',
            },
            message: 'Це синтетичний коментар без реальної особи.',
            moderation: 'visible',
            createdAt: '2026-08-02T10:00:00.000Z',
            updatedAt: '2026-08-02T10:00:00.000Z',
          },
          {
            id: id(202),
            target: { kind: 'act', id: primaryAct.id },
            parentId: id(201),
            actor: {
              id: secondActor,
              displayName: 'Тестовий учасник',
            },
            message: 'Вигадана відповідь першого рівня.',
            moderation: 'visible',
            createdAt: '2026-08-02T11:00:00.000Z',
            updatedAt: '2026-08-02T11:00:00.000Z',
          },
          {
            id: id(203),
            target: { kind: 'section', id: primarySection.id },
            parentId: null,
            actor: {
              id: secondActor,
              displayName: 'Тестовий учасник',
            },
            message: 'Коментар до окремого вигаданого розділу.',
            moderation: 'visible',
            createdAt: '2026-08-03T10:00:00.000Z',
            updatedAt: '2026-08-03T10:00:00.000Z',
          },
        ]
      : []
  const reactions: PublicDiscussionReactionRecord[] =
    configuration.scenario === 'complete'
      ? [
          {
            target: { kind: 'act', id: primaryAct.id },
            actorId: firstActor,
            reaction: 'like',
          },
          {
            target: { kind: 'section', id: primarySection.id },
            actorId: secondActor,
            reaction: 'dislike',
          },
          {
            target: { kind: 'comment', id: id(201) },
            actorId: secondActor,
            reaction: 'like',
          },
        ]
      : []

  const about = sanitizeFixtureRichText(
    richText(`Тестові громадські обговорення громади «${municipalityName}».`),
  )
  const settings: PublicDiscussionSettings = {
    about: about.document,
    aboutHtml: about.html,
    revision: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const communityStructureUnit: CommunityStructureUnitReference = {
    id: configuration.communityStructureUnitId,
    slug: `testovyi-viddil-${configuration.token}`,
    kind: 'department',
    label: `Тестовий відділ · ${municipalityName}`,
    position: null,
  }
  const enterprise: EnterpriseReference = {
    id: configuration.enterpriseId,
    slug: `testove-pidpryiemstvo-${configuration.token}`,
    title: `Тестове підприємство · ${municipalityName}`,
    status: 'active',
    publicPath: `/enterprises-registry/testove-pidpryiemstvo-${configuration.token}`,
  }
  const document: DocumentReference = {
    id: primaryDocumentId,
    number: 'ТЕСТ-7/2026',
    title: `Рішення для повторюваних тестів · ${municipalityName}`,
    type: {
      id: documentId(configuration, 1),
      title: 'Рішення',
      color: '#de2329',
      sortOrder: 10,
      isActive: true,
    },
    publicationDate: '2026-01-15',
    publicPath: `/documents/${primaryDocumentId}`,
  }

  return {
    municipalityId,
    featureEnabled: configuration.featureEnabled,
    settings,
    categories:
      configuration.scenario === 'sparse'
        ? [usedCategory]
        : [usedCategory, unusedCategory],
    types: [usedType],
    tags: [usedTag],
    acts,
    consultations,
    comments,
    reactions,
    communityStructureUnits: [communityStructureUnit],
    enterprises: [enterprise],
    documents: [document],
    ids: {
      usedCategory: usedCategory.id,
      unusedCategory: unusedCategory.id,
      usedType: usedType.id,
      usedTag: usedTag.id,
      primaryAct: primaryAct.id,
      primarySection: primarySection.id,
      topLevelComment: id(201),
      replyComment: id(202),
      upcomingConsultation: id(301),
      firstActor,
      secondActor,
    },
  }
}
