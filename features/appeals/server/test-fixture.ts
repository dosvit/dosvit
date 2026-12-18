import { communityStructurePublicUnitPath } from '@dosvit/community-structure/definition'
import type {
  AppealAddress,
  AppealStatus,
  AppealTopic,
} from '@dosvit/contracts/appeals'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { sanitizeRichText } from '@dosvit/rich-text'
import { normalizeDeterministicTestObjectIdentity } from '@dosvit/stored-objects/test-fixture-content'

import type {
  AppealActorSnapshot,
  AppealFileLinkRecord,
  AppealMemberProfile,
  AppealNotificationDelivery,
  AppealRecord,
  AppealSettingsRecord,
  AppealStoredObjectRecord,
  AppealsRepositorySeed,
  AppealTransitionRule,
} from './model'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly featureEnabled: boolean
  readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
  readonly communityStructureUnitId: string
  readonly enterpriseId: string
  readonly documentPrefix: string
}

const configurations = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '91000000',
    token: 'test-hromada',
    featureEnabled: true,
    scenario: 'rich',
    communityStructureUnitId: '21000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000011',
    documentPrefix: '61000000',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '92000000',
    token: 'veselka',
    featureEnabled: true,
    scenario: 'sparse',
    communityStructureUnitId: '22000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000111',
    documentPrefix: '62000000',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '93000000',
    token: 'obrii',
    featureEnabled: false,
    scenario: 'disabled-retained',
    communityStructureUnitId: '23000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000211',
    documentPrefix: '63000000',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

const fixtureId = (
  configuration: FixtureConfiguration,
  suffix: number,
): string =>
  `${configuration.prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const textDocument = (text: string): TiptapDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text }],
    },
  ],
})

const renderedText = (text: string) => sanitizeRichText(textDocument(text))

const actor = (
  id: string,
  displayName: string,
  sequence: number,
): AppealActorSnapshot => ({
  actorId: id,
  displayName,
  email: `person-${sequence}@appeals.example.test`,
  phone: `+38000000${String(sequence).padStart(3, '0')}`,
})

const address = (
  token: string,
  provider: AppealAddress['provider'],
  latitude: number | null,
  longitude: number | null,
): AppealAddress => ({
  displayLabel: `вул. Макетна, 7, Неіснуюче місто · ${token}`,
  provider,
  providerPlaceId: provider === 'photon' ? `photon-${token}-7` : null,
  country: 'Україна',
  countryCode: 'UA',
  region: 'Тестова область',
  district: null,
  locality: 'Неіснуюче місто',
  street: 'вулиця Макетна',
  building: '7',
  apartment: '1',
  postcode: '00000',
  latitude,
  longitude,
  territorialUnitId: null,
})

const topic = (
  id: string,
  code: string,
  label: string,
  color: string,
  position: number,
  timestamp: string,
): AppealTopic => ({
  id,
  code,
  label,
  color,
  isActive: true,
  position,
  revision: 0,
  createdAt: timestamp,
  updatedAt: timestamp,
})

const status = (
  id: string,
  code: string,
  label: string,
  behavior: AppealStatus['behavior'],
  options: {
    readonly public: boolean
    readonly initial?: boolean
    readonly terminal?: boolean
    readonly position: number
  },
  timestamp: string,
): AppealStatus => ({
  id,
  code,
  label,
  color:
    behavior === 'resolved'
      ? '#228b22'
      : behavior === 'rejected'
        ? '#a52a2a'
        : behavior === 'in-review'
          ? '#1e90ff'
          : '#daa520',
  behavior,
  isPublic: options.public,
  isInitial: options.initial ?? false,
  isTerminal: options.terminal ?? false,
  isActive: true,
  position: options.position,
  revision: 0,
  createdAt: timestamp,
  updatedAt: timestamp,
})

const transition = (
  id: string,
  fromStatusId: string,
  toStatusId: string,
  requiresResponse: boolean,
  requiresResponsible: boolean,
): AppealTransitionRule => ({
  id,
  fromStatusId,
  toStatusId,
  requiresResponse,
  requiresResponsible,
  isActive: true,
  revision: 0,
})

const object = (
  id: string,
  municipalityId: string,
  mediaType: string,
  originalName: string,
  byteSize: number,
): AppealStoredObjectRecord => {
  const identity = normalizeDeterministicTestObjectIdentity({
    objectId: id,
    ownerFeature: 'appeals',
    originalName,
    mediaType,
    sizeBytes: byteSize,
  })
  return {
    id,
    municipalityId,
    ownerFeature: 'appeals',
    objectKey: `originals/${municipalityId}/appeals/${id}.${originalName.split('.').at(-1)}`,
    originalName,
    mediaType,
    byteSize: identity.sizeBytes,
    state: 'ready',
  }
}

const file = (
  relationId: string,
  storedObject: AppealStoredObjectRecord,
  role: AppealFileLinkRecord['role'],
  position: number,
  title: string | null,
): AppealFileLinkRecord => ({
  relationId,
  objectId: storedObject.id,
  role,
  title,
  position,
  originalName: storedObject.originalName,
  mediaType: storedObject.mediaType as AppealFileLinkRecord['mediaType'],
  byteSize: storedObject.byteSize,
})

const event = (
  id: string,
  fromStatus: AppealStatus | null,
  toStatus: AppealStatus,
  actingActor: AppealActorSnapshot,
  createdAt: string,
) => ({
  id,
  fromStatus: fromStatus ? structuredClone(fromStatus) : null,
  toStatus: structuredClone(toStatus),
  actor: structuredClone(actingActor),
  reason: null,
  createdAt,
  imported: false,
})

const appeal = (input: {
  readonly id: string
  readonly number: string
  readonly source: AppealRecord['source']
  readonly type: AppealRecord['type']
  readonly isPublic: boolean
  readonly topic: AppealTopic
  readonly currentStatus: AppealStatus
  readonly historyStatuses: readonly AppealStatus[]
  readonly author: AppealActorSnapshot
  readonly submittedBy: AppealActorSnapshot
  readonly bodyText: string
  readonly responseText?: string
  readonly address: AppealAddress | null
  readonly responsible: AppealRecord['responsible']
  readonly files: readonly AppealFileLinkRecord[]
  readonly createdAt: string
  readonly generateEventId: (index: number) => string
}): AppealRecord => {
  const body = renderedText(input.bodyText)
  const response = input.responseText ? renderedText(input.responseText) : null
  let previous: AppealStatus | null = null
  const history = input.historyStatuses.map((next, index) => {
    const result = event(
      input.generateEventId(index),
      previous,
      next,
      input.submittedBy,
      new Date(Date.parse(input.createdAt) + index * 60_000).toISOString(),
    )
    previous = next
    return result
  })
  return {
    id: input.id,
    number: input.number,
    source: input.source,
    type: input.type,
    isPublic: input.isPublic,
    topicId: input.topic.id,
    statusId: input.currentStatus.id,
    author: structuredClone(input.author),
    submittedBy: structuredClone(input.submittedBy),
    body: body.document,
    bodyHtml: body.html,
    bodyText: input.bodyText,
    response: response?.document ?? null,
    responseHtml: response?.html ?? null,
    responseText: input.responseText ?? null,
    address: structuredClone(input.address),
    responsible: structuredClone(input.responsible),
    files: input.files.map((item) => structuredClone(item)),
    history,
    revision: history.length - 1,
    createdAt: input.createdAt,
    updatedAt: history.at(-1)?.createdAt ?? input.createdAt,
  }
}

const documentReference = (id: string, token: string): DocumentReference => ({
  id,
  number: 'ТЕСТ-1',
  title: `Вигаданий документ про звернення · ${token}`,
  type: {
    id: id.replace(/\d{12}$/u, '000000000099'),
    title: 'Тестове рішення',
    color: '#336699',
    sortOrder: 1,
    isActive: true,
  },
  publicationDate: '2026-01-01',
  publicPath: `/documents/${id}`,
})

const settingsFor = (
  timestamp: string,
  relatedDocumentIds: readonly string[],
  sparse: boolean,
): AppealSettingsRecord => {
  const rules = renderedText('Вигадані правила подання звернень для тестів.')
  const terms = renderedText('Вигадані строки розгляду звернень для тестів.')
  return {
    profileRequirements: {
      addressMode: sparse ? 'none' : 'either',
      requireBirthDate: !sparse,
      requirePhone: !sparse,
      requireEmail: !sparse,
      requireSocialStatus: false,
      requirePreferentialCategory: false,
    },
    rules: {
      content: rules.document,
      contentHtml: rules.html,
      version: 'fictional-1',
      effectiveAt: timestamp,
    },
    terms: {
      content: terms.document,
      contentHtml: terms.html,
      version: 'fictional-1',
      effectiveAt: timestamp,
    },
    relatedDocumentIds: [...relatedDocumentIds],
    reminderAfterHours: sparse ? null : 48,
    revision: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

export type AppealsTestFixture = AppealsRepositorySeed & {
  readonly featureEnabled: boolean
  readonly scenario: FixtureConfiguration['scenario']
  readonly ids: {
    readonly owner: string
    readonly ownerProfile: string
    readonly otherOwner: string
    readonly otherOwnerProfile: string
    readonly staff: string
    readonly submittedStatus: string
    readonly inReviewStatus: string
    readonly actionRequiredStatus: string
    readonly resolvedStatus: string
    readonly primaryTopic: string
    readonly unusedTopic: string
    readonly publicAppeal: string
    readonly privateAppeal: string
    readonly resolvedAppeal: string
    readonly staffCreatedAppeal: string
    readonly coverRelation: string
    readonly failedNotification: string
    readonly readyImageObject: string
    readonly wrongFeatureObject: string
  }
}

/** Builds only the three registered fictional municipality scenarios. */
export const createAppealsTestFixture = (
  municipalityId: string,
  municipalityLabel: string,
  createdAt: Date,
): AppealsTestFixture => {
  const configuration =
    configurations[municipalityId as keyof typeof configurations]
  if (!configuration) {
    throw new Error(
      `Appeals fixtures are unavailable for unregistered municipality ${municipalityId}.`,
    )
  }
  const timestamp = createdAt.toISOString()
  const id = (suffix: number): string => fixtureId(configuration, suffix)
  const primaryTopic = topic(
    id(1),
    'infrastructure',
    'Тестова інфраструктура',
    '#336699',
    0,
    timestamp,
  )
  const unusedTopic = topic(
    id(2),
    'unused-fiction',
    'Невикористана тестова тема',
    '#778899',
    1,
    timestamp,
  )
  const secondaryTopic = topic(
    id(3),
    'environment',
    'Тестове довкілля',
    '#228b22',
    2,
    timestamp,
  )
  const submitted = status(
    id(11),
    'submitted',
    'Подано',
    'submitted',
    { public: false, initial: true, position: 0 },
    timestamp,
  )
  const inReview = status(
    id(12),
    'in-review',
    'На розгляді',
    'in-review',
    { public: true, position: 1 },
    timestamp,
  )
  const actionRequired = status(
    id(13),
    'action-required',
    'Потребує дії',
    'action-required',
    { public: false, position: 2 },
    timestamp,
  )
  const resolved = status(
    id(14),
    'resolved',
    'Вирішено',
    'resolved',
    { public: true, terminal: true, position: 3 },
    timestamp,
  )
  const rejected = status(
    id(15),
    'rejected',
    'Відхилено',
    'rejected',
    { public: true, terminal: true, position: 4 },
    timestamp,
  )
  const owner = actor(id(101), 'Вигадана Олена Тестова', 1)
  const otherOwner = actor(id(102), 'Вигаданий Іван Прикладний', 2)
  const staff = actor(id(103), 'Вигадана менеджерка громади', 3)
  const members: AppealMemberProfile[] = [owner, otherOwner].map(
    (memberActor, index) => ({
      profileId: id(801 + index),
      actor: memberActor,
      registrationAddress: address(
        `${configuration.token}-registration-${index}`,
        'manual',
        49.1 + index / 100,
        31.1 + index / 100,
      ),
      livingAddress: address(
        `${configuration.token}-living-${index}`,
        'photon',
        49.2 + index / 100,
        31.2 + index / 100,
      ),
      birthDate: '1990-01-01',
      socialStatus: null,
      preferentialCategory: null,
    }),
  )
  const unit: CommunityStructureUnitReference = {
    id: configuration.communityStructureUnitId,
    slug: `fictional-unit-${configuration.token}`,
    kind: 'department',
    label: `Вигаданий відділ · ${municipalityLabel}`,
    position: null,
  }
  const enterprise: EnterpriseReference = {
    id: configuration.enterpriseId,
    slug: `fictional-enterprise-${configuration.token}`,
    title: `Вигадане підприємство · ${municipalityLabel}`,
    status: 'active',
    publicPath: `/enterprises-registry/fictional-enterprise-${configuration.token}`,
  }
  const document = documentReference(
    `${configuration.documentPrefix}-0000-4000-8000-000000000101`,
    configuration.token,
  )
  const coverObject = object(
    id(301),
    municipalityId,
    'image/jpeg',
    'fictional-cover.jpg',
    120_000,
  )
  const galleryObject = object(
    id(302),
    municipalityId,
    'image/png',
    'fictional-gallery.png',
    240_000,
  )
  const videoObject = object(
    id(303),
    municipalityId,
    'video/mp4',
    'fictional-video.mp4',
    1_500_000,
  )
  const documentObject = object(
    id(304),
    municipalityId,
    'application/pdf',
    'fictional-attachment.pdf',
    180_000,
  )
  const wrongFeatureObject: AppealStoredObjectRecord = {
    ...object(
      id(305),
      municipalityId,
      'image/jpeg',
      'not-owned-by-appeals.jpg',
      10_000,
    ),
    ownerFeature: 'news',
  }
  const coverLink = file(id(401), coverObject, 'cover', 0, null)
  const galleryLink = file(
    id(402),
    galleryObject,
    'gallery',
    0,
    'Вигадане фото',
  )
  const videoLink = file(id(403), videoObject, 'video', 0, 'Вигадане відео')
  const documentLink = file(
    id(404),
    documentObject,
    'document',
    0,
    'Вигаданий файл',
  )
  const publicAppealId = id(501)
  const resolvedAppealId = id(502)
  const privateAppealId = id(503)
  const staffCreatedAppealId = id(504)
  const commonAppeal = {
    topic: primaryTopic,
    submittedBy: owner,
    address: address(configuration.token, 'manual', 49.3, 31.3),
    responsible: null,
    createdAt: timestamp,
  } as const

  let appealRows: AppealRecord[]
  if (configuration.scenario === 'rich') {
    appealRows = [
      appeal({
        ...commonAppeal,
        id: publicAppealId,
        number: 'ЗВ-000001',
        source: 'citizen',
        type: 'proposal',
        isPublic: true,
        currentStatus: inReview,
        historyStatuses: [submitted, inReview],
        author: owner,
        bodyText: 'Повністю вигадана пропозиція щодо тестової дороги.',
        files: [coverLink, galleryLink],
        generateEventId: (index) => id(601 + index),
      }),
      appeal({
        ...commonAppeal,
        id: resolvedAppealId,
        number: 'ЗВ-000002',
        source: 'citizen',
        type: 'complaint',
        isPublic: true,
        topic: secondaryTopic,
        currentStatus: resolved,
        historyStatuses: [submitted, inReview, resolved],
        author: otherOwner,
        submittedBy: otherOwner,
        bodyText: 'Повністю вигадана скарга для перевірки відповіді.',
        responseText: 'Вигадану проблему успішно вирішено в тестових даних.',
        address: address(configuration.token, 'photon', 49.4, 31.4),
        responsible: {
          kind: 'community-structure-unit',
          referenceId: unit.id,
          title: unit.label,
          publicPath: communityStructurePublicUnitPath(unit.slug),
          isHistorical: false,
        },
        files: [videoLink, documentLink],
        generateEventId: (index) => id(611 + index),
      }),
      appeal({
        ...commonAppeal,
        id: privateAppealId,
        number: 'ЗВ-000003',
        source: 'citizen',
        type: 'application',
        isPublic: false,
        currentStatus: submitted,
        historyStatuses: [submitted],
        author: owner,
        bodyText:
          'Приватна вигадана заява, видима лише власнику і працівникам.',
        address: null,
        files: [],
        generateEventId: (index) => id(621 + index),
      }),
      appeal({
        ...commonAppeal,
        id: staffCreatedAppealId,
        number: 'ЗВ-000004',
        source: 'admin',
        type: 'complaint',
        isPublic: true,
        currentStatus: inReview,
        historyStatuses: [submitted, inReview],
        author: otherOwner,
        submittedBy: staff,
        bodyText: 'Вигадане звернення, внесене працівником від імені мешканця.',
        responsible: {
          kind: 'enterprise',
          referenceId: enterprise.id,
          title: enterprise.title,
          publicPath: enterprise.publicPath,
          isHistorical: false,
        },
        files: [],
        generateEventId: (index) => id(631 + index),
      }),
    ]
  } else if (configuration.scenario === 'sparse') {
    appealRows = [
      appeal({
        ...commonAppeal,
        id: publicAppealId,
        number: 'ЗВ-000001',
        source: 'citizen',
        type: 'application',
        isPublic: true,
        currentStatus: submitted,
        historyStatuses: [submitted],
        author: owner,
        bodyText: 'Формально публічне, але ще непублічне за станом звернення.',
        responsible: {
          kind: 'community-structure-unit',
          referenceId: id(299),
          title: 'Історичний вигаданий підрозділ',
          publicPath: null,
          isHistorical: true,
        },
        files: [],
        generateEventId: (index) => id(601 + index),
      }),
    ]
  } else {
    appealRows = [
      appeal({
        ...commonAppeal,
        id: publicAppealId,
        number: 'ЗВ-000001',
        source: 'citizen',
        type: 'proposal',
        isPublic: true,
        currentStatus: resolved,
        historyStatuses: [submitted, inReview, resolved],
        author: owner,
        bodyText: 'Збережене вигадане звернення вимкненої громади.',
        responseText: 'Збережена вигадана відповідь.',
        files: [coverLink],
        generateEventId: (index) => id(601 + index),
      }),
    ]
  }

  const failedNotificationId = id(701)
  const notifications: AppealNotificationDelivery[] = [
    {
      id: failedNotificationId,
      appealId: appealRows[0]?.id ?? publicAppealId,
      templateKey: 'appeal-submitted',
      state: configuration.scenario === 'sparse' ? 'failed' : 'delivered',
      attemptCount: configuration.scenario === 'sparse' ? 3 : 1,
      nextAttemptAt: null,
      deliveredAt: configuration.scenario === 'sparse' ? null : timestamp,
      lastErrorCode:
        configuration.scenario === 'sparse' ? 'fictional-mailbox-error' : null,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    ...(configuration.scenario === 'rich'
      ? [
          {
            id: id(702),
            appealId: privateAppealId,
            templateKey: 'appeal-submitted',
            state: 'pending' as const,
            attemptCount: 0,
            nextAttemptAt: timestamp,
            deliveredAt: null,
            lastErrorCode: null,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        ]
      : []),
  ]

  return {
    municipalityId,
    numberSequence: appealRows.length,
    workflowRevision: 0,
    settings: settingsFor(
      timestamp,
      configuration.scenario === 'sparse' ? [] : [document.id],
      configuration.scenario === 'sparse',
    ),
    topics:
      configuration.scenario === 'sparse'
        ? [primaryTopic, unusedTopic]
        : [primaryTopic, unusedTopic, secondaryTopic],
    statuses: [submitted, inReview, actionRequired, resolved, rejected],
    transitionRules: [
      transition(id(21), submitted.id, inReview.id, false, false),
      transition(id(22), submitted.id, rejected.id, true, false),
      transition(id(23), inReview.id, actionRequired.id, false, true),
      transition(id(24), inReview.id, resolved.id, true, true),
      transition(id(25), actionRequired.id, resolved.id, true, true),
      transition(id(26), actionRequired.id, rejected.id, true, false),
    ],
    appeals: appealRows,
    members,
    storedObjects: [
      coverObject,
      galleryObject,
      videoObject,
      documentObject,
      wrongFeatureObject,
    ],
    communityStructureUnits: configuration.scenario === 'sparse' ? [] : [unit],
    enterprises: configuration.scenario === 'sparse' ? [] : [enterprise],
    documents: configuration.scenario === 'sparse' ? [] : [document],
    notifications,
    hotline:
      configuration.scenario === 'sparse'
        ? null
        : {
            label: `Вигадана гаряча лінія · ${municipalityLabel}`,
            phone: '+380000000000',
            email: 'hotline@appeals.example.test',
          },
    featureEnabled: configuration.featureEnabled,
    scenario: configuration.scenario,
    ids: {
      owner: owner.actorId,
      ownerProfile: members[0]?.profileId ?? id(801),
      otherOwner: otherOwner.actorId,
      otherOwnerProfile: members[1]?.profileId ?? id(802),
      staff: staff.actorId,
      submittedStatus: submitted.id,
      inReviewStatus: inReview.id,
      actionRequiredStatus: actionRequired.id,
      resolvedStatus: resolved.id,
      primaryTopic: primaryTopic.id,
      unusedTopic: unusedTopic.id,
      publicAppeal: publicAppealId,
      privateAppeal: privateAppealId,
      resolvedAppeal: resolvedAppealId,
      staffCreatedAppeal: staffCreatedAppealId,
      coverRelation: coverLink.relationId,
      failedNotification: failedNotificationId,
      readyImageObject: coverObject.id,
      wrongFeatureObject: wrongFeatureObject.id,
    },
  }
}
