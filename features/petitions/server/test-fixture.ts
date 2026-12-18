import { communityStructurePublicUnitPath } from '@dosvit/community-structure/definition'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type { NewsArticleCard } from '@dosvit/contracts/news'
import type {
  PetitionAddress,
  PetitionCategory,
  PetitionLifecycle,
  PetitionReceptionPoint,
} from '@dosvit/contracts/petitions'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { sanitizeRichText } from '@dosvit/rich-text'
import { normalizeDeterministicTestObjectIdentity } from '@dosvit/stored-objects/test-fixture-content'

import type {
  PetitionActorSnapshot,
  PetitionAuditEvent,
  PetitionFileLinkRecord,
  PetitionHelp,
  PetitionMemberProfile,
  PetitionNotificationDelivery,
  PetitionOutboxIntent,
  PetitionRecord,
  PetitionSettingsRecord,
  PetitionStoredObjectRecord,
  PetitionsRepositorySeed,
  PetitionVoteRecord,
} from './model'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly featureEnabled: boolean
  readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
  readonly communityStructureUnitId: string
  readonly enterpriseId: string
  readonly newsPrefix: string
  readonly documentPrefix: string
  readonly clock: string
  readonly numberSequence: number
  readonly threshold: number
  readonly durationDays: number
}

const configurations = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '85000000',
    token: 'test-hromada',
    featureEnabled: true,
    scenario: 'rich',
    communityStructureUnitId: '21000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000011',
    newsPrefix: '51000000',
    documentPrefix: '61000000',
    clock: '2026-08-31T09:00:00.000Z',
    numberSequence: 107,
    threshold: 3,
    durationDays: 30,
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '85100000',
    token: 'test-veselka',
    featureEnabled: true,
    scenario: 'sparse',
    communityStructureUnitId: '22000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000111',
    newsPrefix: '52000000',
    documentPrefix: '62000000',
    clock: '2026-03-29T00:59:59.999Z',
    numberSequence: 506,
    threshold: 1,
    durationDays: 7,
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '85200000',
    token: 'test-obrii',
    featureEnabled: false,
    scenario: 'disabled-retained',
    communityStructureUnitId: '23000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000211',
    newsPrefix: '53000000',
    documentPrefix: '63000000',
    clock: '2026-08-31T09:00:00.000Z',
    numberSequence: 9,
    threshold: 2,
    durationDays: 14,
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

const idFor = (configuration: FixtureConfiguration, suffix: number): string =>
  `${configuration.prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const document = (text: string): TiptapDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      ...(text ? { content: [{ type: 'text' as const, text }] } : {}),
    },
  ],
})

const rendered = (text: string) => sanitizeRichText(document(text))

const actor = (
  id: string,
  displayName: string,
  sequence: number,
): PetitionActorSnapshot => ({
  actorId: id,
  displayName,
  email: `person-${sequence}@petitions.example.test`,
  phone: `+38000000${String(sequence).padStart(3, '0')}`,
})

const address = (token: string): PetitionAddress => ({
  displayLabel: `вул. Макетна, 7, Неіснуюче місто · ${token}`,
  provider: 'manual',
  providerPlaceId: null,
  country: 'Україна',
  countryCode: 'UA',
  region: 'Неіснуюча тестова область',
  district: null,
  locality: 'Неіснуюче місто',
  street: 'вулиця Макетна',
  building: '7',
  apartment: null,
  postcode: '00000',
  latitude: 49.001,
  longitude: 31.001,
})

const category = (
  id: string,
  code: string,
  label: string,
  active: boolean,
  position: number,
  timestamp: string,
): PetitionCategory => ({
  id,
  code,
  label,
  color: active ? '#2468a2' : '#777777',
  isActive: active,
  position,
  revision: active ? 0 : 1,
  createdAt: timestamp,
  updatedAt: timestamp,
})

const storedObject = (
  id: string,
  municipalityId: string,
  _token: string,
  originalName: string,
  mediaType: string,
  byteSize: number,
  ownerFeature = 'petitions',
): PetitionStoredObjectRecord => {
  const identity = normalizeDeterministicTestObjectIdentity({
    objectId: id,
    ownerFeature,
    originalName,
    mediaType,
    sizeBytes: byteSize,
  })
  return {
    id,
    municipalityId,
    ownerFeature,
    originalName,
    mediaType,
    byteSize: identity.sizeBytes,
    objectKey: `originals/${municipalityId}/${ownerFeature}/${id}.${originalName.split('.').at(-1) ?? 'bin'}`,
    state: 'ready',
  }
}

const fileLink = (
  relationId: string,
  object: PetitionStoredObjectRecord,
  role: PetitionFileLinkRecord['role'],
  position: number,
  title: string | null,
): PetitionFileLinkRecord => ({
  relationId,
  objectId: object.id,
  role,
  title,
  position,
  originalName: object.originalName,
  mediaType: object.mediaType,
  byteSize: object.byteSize,
})

const vote = (
  actingActor: PetitionActorSnapshot,
  signedAt: string,
  consentVersion = 'fictional-consent-v1',
): PetitionVoteRecord => ({
  actor: structuredClone(actingActor),
  signedAt,
  consentVersion,
  imported: false,
})

const record = (input: {
  readonly id: string
  readonly number: number
  readonly source: PetitionRecord['source']
  readonly lifecycle: PetitionLifecycle
  readonly categoryId: string
  readonly title: string
  readonly author: PetitionActorSnapshot
  readonly submittedBy: PetitionActorSnapshot
  readonly bodyText: string
  readonly responseText?: string
  readonly responsible?: PetitionRecord['responsible']
  readonly files?: readonly PetitionFileLinkRecord[]
  readonly votes?: readonly PetitionVoteRecord[]
  readonly requiredSignatureCount: number
  readonly signatureDurationDays: number
  readonly publishedAt: string | null
  readonly signatureDeadlineAt: string | null
  readonly answeredAt?: string | null
  readonly createdAt: string
  readonly eventId: (index: number) => string
}): PetitionRecord => {
  const body = rendered(input.bodyText)
  const response = input.responseText ? rendered(input.responseText) : null
  const path: PetitionLifecycle[] = ['pending-moderation']
  switch (input.lifecycle) {
    case 'pending-moderation':
      break
    case 'rejected':
      path.push('rejected')
      break
    case 'collecting':
      path.push('collecting')
      break
    case 'insufficient-support':
      path.push('collecting', 'insufficient-support')
      break
    case 'awaiting-response':
      path.push('collecting', 'awaiting-response')
      break
    case 'answered':
      path.push('collecting', 'awaiting-response', 'answered')
      break
  }
  let previous: PetitionLifecycle | null = null
  const history = path.map((next, index) => {
    const fallbackTimestamp = new Date(
      Date.parse(input.createdAt) + index * 60_000,
    ).toISOString()
    const eventTimestamp =
      next === 'collecting'
        ? (input.publishedAt ?? fallbackTimestamp)
        : next === 'insufficient-support' || next === 'awaiting-response'
          ? (input.signatureDeadlineAt ?? fallbackTimestamp)
          : next === 'answered'
            ? (input.answeredAt ?? fallbackTimestamp)
            : fallbackTimestamp
    const event = {
      id: input.eventId(index),
      from: previous,
      to: next,
      actor: structuredClone(input.submittedBy),
      reason: next === 'rejected' ? 'Вигадана причина відхилення.' : null,
      imported: false,
      createdAt: eventTimestamp,
    }
    previous = next
    return event
  })
  return {
    id: input.id,
    number: input.number,
    source: input.source,
    lifecycle: input.lifecycle,
    categoryId: input.categoryId,
    title: input.title,
    author: structuredClone(input.author),
    submittedBy: structuredClone(input.submittedBy),
    body: body.document,
    bodyHtml: body.html,
    bodyText: input.bodyText,
    response: response?.document ?? null,
    responseHtml: response?.html ?? null,
    responseText: input.responseText ?? null,
    responsible: structuredClone(input.responsible ?? null),
    files: structuredClone(input.files ?? []),
    votes: structuredClone(input.votes ?? []),
    history,
    requiredSignatureCount: input.requiredSignatureCount,
    signatureDurationDays: input.signatureDurationDays,
    publishedAt: input.publishedAt,
    signatureDeadlineAt: input.signatureDeadlineAt,
    answeredAt: input.answeredAt ?? null,
    revision: history.length - 1,
    createdAt: input.createdAt,
    updatedAt: history.at(-1)?.createdAt ?? input.createdAt,
  }
}

const referencesFor = (
  ids: PetitionsFixtureIds,
  token: string,
  timestamp: string,
) => {
  const unit: CommunityStructureUnitReference = {
    id: ids.unit,
    slug: `fictional-petitions-unit-${token}`,
    kind: 'department',
    label: `Вигаданий відділ петицій · ${token}`,
    position: 'Тестовий підрозділ',
  }
  const enterprise: EnterpriseReference = {
    id: ids.enterprise,
    slug: `fictional-petitions-enterprise-${token}`,
    title: `Вигадане комунальне підприємство · ${token}`,
    status: 'active',
    publicPath: `/enterprises-registry/fictional-petitions-enterprise-${token}`,
  }
  const newsCategory = {
    id: ids.newsCategory,
    slug: `fictional-petitions-${token}`,
    label: `Тестові петиції · ${token}`,
    description: 'Повністю вигадана категорія новин.',
    color: '#2468a2',
    isActive: true,
  }
  const news: NewsArticleCard = {
    id: ids.news,
    slug: `fictional-petitions-news-${token}`,
    title: `Вигадана новина про петиції · ${token}`,
    teaser: 'Це повністю вигадана новина для повторюваних тестів.',
    publishedAt: timestamp,
    category: newsCategory,
    tags: [],
    cover: null,
    isPinned: false,
    isHighlighted: false,
    updatedAt: timestamp,
  }
  const documentReference: DocumentReference = {
    id: ids.document,
    number: 'ТЕСТ-ПЕТ-1',
    title: `Вигадане рішення про петиції · ${token}`,
    type: {
      id: ids.documentType,
      title: 'Тестове рішення',
      color: '#2468a2',
      sortOrder: 1,
      isActive: true,
    },
    publicationDate: timestamp.slice(0, 10),
    publicPath: `/documents/${ids.document}`,
  }
  return { unit, enterprise, news, document: documentReference }
}

const settingsFor = (
  configuration: FixtureConfiguration,
  ids: PetitionsFixtureIds,
  timestamp: string,
): PetitionSettingsRecord => {
  const consent = rendered(
    `Вигадана згода на підпис петиції · ${configuration.token}.`,
  )
  return {
    requiredSignatureCount: configuration.threshold,
    signatureDurationDays: configuration.durationDays,
    profileRequirements: {
      addressMode: configuration.scenario === 'sparse' ? 'none' : 'either',
      requireBirthDate: configuration.scenario === 'rich',
      requirePhone: configuration.scenario === 'rich',
      requireEmail: true,
      prohibitAuthorSignature: true,
    },
    consent: {
      content: consent.document,
      contentHtml: consent.html,
      version: 'fictional-consent-v1',
      effectiveAt: timestamp,
    },
    relatedNewsIds: configuration.scenario === 'rich' ? [ids.news] : [],
    relatedDocumentIds: configuration.scenario === 'rich' ? [ids.document] : [],
    moderationReminderHours: configuration.scenario === 'sparse' ? null : 120,
    responseReminderHours: configuration.scenario === 'sparse' ? null : 120,
    revision: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

const helpFor = (
  configuration: FixtureConfiguration,
  timestamp: string,
): PetitionHelp => {
  const value = rendered(
    configuration.scenario === 'sparse'
      ? ''
      : `Вигадані правила електронних петицій · ${configuration.token}.`,
  )
  return {
    content: value.document,
    contentHtml: value.html,
    version: 'fictional-help-v1',
    effectiveAt: timestamp,
    revision: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

const receptionPointFor = (
  ids: PetitionsFixtureIds,
  token: string,
  timestamp: string,
): PetitionReceptionPoint => ({
  id: ids.receptionPoint,
  name: `Вигадана громадська приймальня · ${token}`,
  address: address(token),
  schedules: [
    {
      id: ids.schedule,
      displayDays: 'щовівторка та останньої суботи місяця',
      displayTime: 'з дев’ятої до шістнадцятої, перерва 12:30–13:15',
      normalizedDay: null,
      startsAt: null,
      endsAt: null,
      position: 20,
    },
    {
      id: ids.normalizedSchedule,
      displayDays: 'Понеділок',
      displayTime: '09:00–11:00',
      normalizedDay: 'monday',
      startsAt: '09:00',
      endsAt: '11:00',
      position: 10,
    },
  ],
  contacts: [
    {
      id: ids.phoneContact,
      kind: 'phone',
      value: '+380 00 000 20 00',
      position: 20,
    },
    {
      id: ids.emailContact,
      kind: 'email',
      value: `reception.${token}@example.test`,
      position: 10,
    },
  ],
  isActive: true,
  position: 10,
  revision: 0,
  createdAt: timestamp,
  updatedAt: timestamp,
})

export type PetitionsFixtureIds = {
  readonly owner: string
  readonly ownerProfile: string
  readonly otherMember: string
  readonly otherMemberProfile: string
  readonly signer: string
  readonly signerProfile: string
  readonly secondSigner: string
  readonly secondSignerProfile: string
  readonly ineligibleMember: string
  readonly ineligibleMemberProfile: string
  readonly staff: string
  readonly staffProfile: string
  readonly primaryCategory: string
  readonly inactiveCategory: string
  readonly unit: string
  readonly enterprise: string
  readonly newsCategory: string
  readonly news: string
  readonly documentType: string
  readonly document: string
  readonly receptionPoint: string
  readonly schedule: string
  readonly normalizedSchedule: string
  readonly phoneContact: string
  readonly emailContact: string
  readonly pendingPetition: string
  readonly collectingPetition: string
  readonly boundaryPetition: string
  readonly insufficientPetition: string
  readonly awaitingPetition: string
  readonly answeredPetition: string
  readonly rejectedPetition: string
  readonly beforeDeadlinePetition: string
  readonly retainedPetition: string
  readonly coverObject: string
  readonly galleryObject: string
  readonly documentObject: string
  readonly responseObject: string
  readonly wrongFeatureObject: string
  readonly coverRelation: string
  readonly responseRelation: string
  readonly failedNotification: string
}

const idsFor = (configuration: FixtureConfiguration): PetitionsFixtureIds => ({
  owner: idFor(configuration, 1),
  ownerProfile: idFor(configuration, 801),
  otherMember: idFor(configuration, 2),
  otherMemberProfile: idFor(configuration, 802),
  signer: idFor(configuration, 3),
  signerProfile: idFor(configuration, 803),
  secondSigner: idFor(configuration, 4),
  secondSignerProfile: idFor(configuration, 804),
  ineligibleMember: idFor(configuration, 5),
  ineligibleMemberProfile: idFor(configuration, 805),
  staff: idFor(configuration, 6),
  staffProfile: idFor(configuration, 806),
  primaryCategory: idFor(configuration, 20),
  inactiveCategory: idFor(configuration, 21),
  unit: configuration.communityStructureUnitId,
  enterprise: configuration.enterpriseId,
  newsCategory: `${configuration.newsPrefix}-0000-4000-8000-000000000010`,
  news: `${configuration.newsPrefix}-0000-4000-8000-000000000011`,
  documentType: `${configuration.documentPrefix}-0000-4000-8000-000000000001`,
  document: `${configuration.documentPrefix}-0000-4000-8000-000000000101`,
  receptionPoint: idFor(configuration, 40),
  schedule: idFor(configuration, 41),
  normalizedSchedule: idFor(configuration, 42),
  phoneContact: idFor(configuration, 43),
  emailContact: idFor(configuration, 44),
  pendingPetition: idFor(configuration, 100),
  collectingPetition: idFor(configuration, 101),
  boundaryPetition: idFor(configuration, 102),
  insufficientPetition: idFor(configuration, 103),
  awaitingPetition: idFor(configuration, 104),
  answeredPetition: idFor(configuration, 105),
  rejectedPetition: idFor(configuration, 106),
  beforeDeadlinePetition: idFor(configuration, 107),
  retainedPetition: idFor(configuration, 108),
  coverObject: idFor(configuration, 200),
  galleryObject: idFor(configuration, 201),
  documentObject: idFor(configuration, 202),
  responseObject: idFor(configuration, 203),
  wrongFeatureObject: idFor(configuration, 204),
  coverRelation: idFor(configuration, 300),
  responseRelation: idFor(configuration, 301),
  failedNotification: idFor(configuration, 400),
})

export type PetitionsTestFixture = PetitionsRepositorySeed & {
  readonly featureEnabled: boolean
  readonly scenario: FixtureConfiguration['scenario']
  readonly clock: Date
  readonly ids: PetitionsFixtureIds
}

/** Builds only the three registered fictional municipality scenarios. */
export const createPetitionsTestFixture = (
  municipalityId: string,
): PetitionsTestFixture => {
  const configuration = (
    configurations as Readonly<Record<string, FixtureConfiguration>>
  )[municipalityId]
  if (!configuration) {
    throw new Error(
      `Petitions fixtures are restricted to registered test municipalities: ${municipalityId}`,
    )
  }
  const ids = idsFor(configuration)
  const timestamp = '2026-01-01T00:00:00.000Z'
  const clock = new Date(configuration.clock)
  const owner = actor(ids.owner, `Вигадана авторка · ${configuration.token}`, 1)
  const otherMember = actor(
    ids.otherMember,
    `Вигаданий автор · ${configuration.token}`,
    2,
  )
  const signer = actor(
    ids.signer,
    `Вигадана підписантка · ${configuration.token}`,
    3,
  )
  const secondSigner = actor(
    ids.secondSigner,
    `Вигаданий підписант · ${configuration.token}`,
    4,
  )
  const ineligible = {
    ...actor(
      ids.ineligibleMember,
      `Вигаданий неповний профіль · ${configuration.token}`,
      5,
    ),
    email: null,
    phone: null,
  }
  const staff = actor(
    ids.staff,
    `Вигадана модераторка · ${configuration.token}`,
    6,
  )
  const fixtureAddress = address(configuration.token)
  const eligibleMembers: readonly (readonly [string, PetitionActorSnapshot])[] =
    [
      [ids.ownerProfile, owner],
      [ids.otherMemberProfile, otherMember],
      [ids.signerProfile, signer],
      [ids.secondSignerProfile, secondSigner],
      [ids.staffProfile, staff],
    ]
  const members: PetitionMemberProfile[] = eligibleMembers.map(
    ([profileId, member]) => ({
      profileId,
      actor: structuredClone(member),
      registrationAddress: structuredClone(fixtureAddress),
      livingAddress: null,
      birthDate: '1990-01-01',
    }),
  )
  members.push({
    profileId: ids.ineligibleMemberProfile,
    actor: ineligible,
    registrationAddress: null,
    livingAddress: null,
    birthDate: null,
  })

  const primaryCategory = category(
    ids.primaryCategory,
    'public-space',
    `Громадський простір · ${configuration.token}`,
    true,
    10,
    timestamp,
  )
  const inactiveCategory = category(
    ids.inactiveCategory,
    'historical-road',
    `Історична категорія · ${configuration.token}`,
    false,
    20,
    timestamp,
  )
  const references = referencesFor(ids, configuration.token, timestamp)
  const coverObject = storedObject(
    ids.coverObject,
    municipalityId,
    configuration.token,
    'fictional-cover.png',
    'image/png',
    43_000,
  )
  const galleryObject = storedObject(
    ids.galleryObject,
    municipalityId,
    configuration.token,
    'fictional-gallery.jpg',
    'image/jpeg',
    6_000,
  )
  const documentObject = storedObject(
    ids.documentObject,
    municipalityId,
    configuration.token,
    'fictional-evidence.pdf',
    'application/pdf',
    4_096,
  )
  const responseObject = storedObject(
    ids.responseObject,
    municipalityId,
    configuration.token,
    'fictional-response.pdf',
    'application/pdf',
    3_072,
  )
  const wrongFeatureObject = storedObject(
    ids.wrongFeatureObject,
    municipalityId,
    configuration.token,
    'foreign-image.png',
    'image/png',
    43_000,
    'news',
  )
  const storedObjects = [
    coverObject,
    galleryObject,
    documentObject,
    responseObject,
    wrongFeatureObject,
  ]

  const richRecords = (): PetitionRecord[] => {
    const publishedAt = '2026-08-01T09:00:00.000Z'
    const futureDeadline = '2026-09-30T09:00:00.000Z'
    const pastDeadline = '2026-08-20T09:00:00.000Z'
    return [
      record({
        id: ids.pendingPetition,
        number: 101,
        source: 'citizen',
        lifecycle: 'pending-moderation',
        categoryId: primaryCategory.id,
        title: 'Вигадана петиція на модерації',
        author: owner,
        submittedBy: owner,
        bodyText: 'Повністю вигадана пропозиція, яка очікує модерації.',
        requiredSignatureCount: 3,
        signatureDurationDays: 30,
        publishedAt: null,
        signatureDeadlineAt: null,
        createdAt: '2026-08-20T08:00:00.000Z',
        eventId: (index) => idFor(configuration, 500 + index),
      }),
      record({
        id: ids.collectingPetition,
        number: 102,
        source: 'citizen',
        lifecycle: 'collecting',
        categoryId: primaryCategory.id,
        title: 'Вигадана петиція зі збором підписів',
        author: owner,
        submittedBy: owner,
        bodyText: 'Створити неіснуючий тестовий сквер для перевірки підписів.',
        files: [
          fileLink(ids.coverRelation, coverObject, 'cover', 0, null),
          fileLink(
            idFor(configuration, 302),
            galleryObject,
            'gallery',
            0,
            'Вигадане фото скверу',
          ),
          fileLink(
            idFor(configuration, 303),
            documentObject,
            'document',
            0,
            'Вигадане обґрунтування',
          ),
        ],
        votes: [vote(signer, '2026-08-10T10:00:00.000Z')],
        requiredSignatureCount: 3,
        signatureDurationDays: 30,
        publishedAt,
        signatureDeadlineAt: futureDeadline,
        createdAt: '2026-07-31T09:00:00.000Z',
        eventId: (index) => idFor(configuration, 510 + index),
      }),
      record({
        id: ids.boundaryPetition,
        number: 103,
        source: 'citizen',
        lifecycle: 'collecting',
        categoryId: primaryCategory.id,
        title: 'Вигадана петиція на межі строку й порогу',
        author: otherMember,
        submittedBy: otherMember,
        bodyText: 'Перевірка завершення рівно на строку з точним порогом.',
        votes: [
          vote(owner, '2026-08-05T10:00:00.000Z'),
          vote(signer, '2026-08-06T10:00:00.000Z'),
          vote(secondSigner, '2026-08-07T10:00:00.000Z'),
        ],
        requiredSignatureCount: 3,
        signatureDurationDays: 30,
        publishedAt,
        signatureDeadlineAt: configuration.clock,
        createdAt: '2026-07-30T09:00:00.000Z',
        eventId: (index) => idFor(configuration, 520 + index),
      }),
      record({
        id: ids.insufficientPetition,
        number: 104,
        source: 'citizen',
        lifecycle: 'insufficient-support',
        categoryId: inactiveCategory.id,
        title: 'Вигадана петиція без достатньої підтримки',
        author: otherMember,
        submittedBy: otherMember,
        bodyText: 'Історична вигадана петиція з неактивною категорією.',
        responsible: {
          kind: 'community-structure-unit',
          referenceId: idFor(configuration, 999),
          title: 'Історичний вигаданий підрозділ',
          publicPath: null,
          isHistorical: true,
        },
        requiredSignatureCount: 3,
        signatureDurationDays: 30,
        publishedAt: '2026-07-01T09:00:00.000Z',
        signatureDeadlineAt: '2026-07-31T09:00:00.000Z',
        createdAt: '2026-06-30T09:00:00.000Z',
        eventId: (index) => idFor(configuration, 530 + index),
      }),
      record({
        id: ids.awaitingPetition,
        number: 105,
        source: 'admin',
        lifecycle: 'awaiting-response',
        categoryId: primaryCategory.id,
        title: 'Вигадана петиція в очікуванні відповіді',
        author: otherMember,
        submittedBy: staff,
        bodyText:
          'Підтримана вигадана петиція, створена працівницею від імені члена.',
        responsible: {
          kind: 'community-structure-unit',
          referenceId: references.unit.id,
          title: references.unit.label,
          publicPath: communityStructurePublicUnitPath(references.unit.slug),
          isHistorical: false,
        },
        votes: [
          vote(owner, '2026-07-05T10:00:00.000Z'),
          vote(signer, '2026-07-06T10:00:00.000Z'),
          vote(secondSigner, '2026-07-07T10:00:00.000Z'),
        ],
        requiredSignatureCount: 3,
        signatureDurationDays: 30,
        publishedAt: '2026-07-01T09:00:00.000Z',
        signatureDeadlineAt: pastDeadline,
        createdAt: '2026-06-29T09:00:00.000Z',
        eventId: (index) => idFor(configuration, 540 + index),
      }),
      record({
        id: ids.answeredPetition,
        number: 106,
        source: 'citizen',
        lifecycle: 'answered',
        categoryId: primaryCategory.id,
        title: 'Вигадана петиція з офіційною відповіддю',
        author: owner,
        submittedBy: owner,
        bodyText: 'Повністю вигадана петиція з оприлюдненою відповіддю.',
        responseText: 'Це офіційна вигадана відповідь для тестів.',
        responsible: {
          kind: 'enterprise',
          referenceId: references.enterprise.id,
          title: references.enterprise.title,
          publicPath: references.enterprise.publicPath,
          isHistorical: false,
        },
        files: [
          fileLink(
            ids.responseRelation,
            responseObject,
            'response',
            0,
            'Вигадана офіційна відповідь',
          ),
        ],
        votes: [
          vote(signer, '2026-06-05T10:00:00.000Z'),
          vote(secondSigner, '2026-06-06T10:00:00.000Z'),
          vote(otherMember, '2026-06-07T10:00:00.000Z'),
        ],
        requiredSignatureCount: 3,
        signatureDurationDays: 30,
        publishedAt: '2026-06-01T09:00:00.000Z',
        signatureDeadlineAt: '2026-07-01T09:00:00.000Z',
        answeredAt: '2026-07-10T09:00:00.000Z',
        createdAt: '2026-05-31T09:00:00.000Z',
        eventId: (index) => idFor(configuration, 550 + index),
      }),
      record({
        id: ids.rejectedPetition,
        number: 107,
        source: 'citizen',
        lifecycle: 'rejected',
        categoryId: primaryCategory.id,
        title: 'Вигадана відхилена петиція',
        author: otherMember,
        submittedBy: otherMember,
        bodyText: 'Ця вигадана петиція видима лише власнику та працівникам.',
        requiredSignatureCount: 3,
        signatureDurationDays: 30,
        publishedAt: null,
        signatureDeadlineAt: null,
        createdAt: '2026-08-10T09:00:00.000Z',
        eventId: (index) => idFor(configuration, 560 + index),
      }),
    ]
  }

  const sparseRecords = (): PetitionRecord[] => [
    record({
      id: ids.beforeDeadlinePetition,
      number: 505,
      source: 'citizen',
      lifecycle: 'collecting',
      categoryId: primaryCategory.id,
      title: 'Вигадана петиція за мілісекунду до строку',
      author: owner,
      submittedBy: owner,
      bodyText: 'Тест відкритого інтервалу безпосередньо перед строком.',
      requiredSignatureCount: 1,
      signatureDurationDays: 7,
      publishedAt: '2026-03-22T00:00:00.000Z',
      signatureDeadlineAt: '2026-03-29T01:00:00.000Z',
      createdAt: '2026-03-21T00:00:00.000Z',
      eventId: (index) => idFor(configuration, 570 + index),
    }),
    record({
      id: ids.boundaryPetition,
      number: 506,
      source: 'citizen',
      lifecycle: 'collecting',
      categoryId: primaryCategory.id,
      title: 'Вигадана петиція рівно на строку',
      author: otherMember,
      submittedBy: otherMember,
      bodyText: 'Тест закритої межі рівно на збереженому строку.',
      votes: [vote(signer, '2026-03-25T10:00:00.000Z')],
      requiredSignatureCount: 1,
      signatureDurationDays: 7,
      publishedAt: '2026-03-22T00:00:00.000Z',
      signatureDeadlineAt: configuration.clock,
      createdAt: '2026-03-21T00:00:00.000Z',
      eventId: (index) => idFor(configuration, 580 + index),
    }),
    record({
      id: ids.insufficientPetition,
      number: 504,
      source: 'admin',
      lifecycle: 'insufficient-support',
      categoryId: inactiveCategory.id,
      title: 'Вигадана історична петиція Веселки',
      author: owner,
      submittedBy: staff,
      bodyText:
        'Тест неактивної категорії та втраченої історичної відповідальності.',
      responsible: {
        kind: 'community-structure-unit',
        referenceId: idFor(configuration, 998),
        title: 'Втрачений вигаданий підрозділ Веселки',
        publicPath: null,
        isHistorical: true,
      },
      requiredSignatureCount: 1,
      signatureDurationDays: 7,
      publishedAt: '2026-02-01T09:00:00.000Z',
      signatureDeadlineAt: '2026-02-08T09:00:00.000Z',
      createdAt: '2026-01-31T09:00:00.000Z',
      eventId: (index) => idFor(configuration, 590 + index),
    }),
  ]

  const disabledRecords = (): PetitionRecord[] => [
    record({
      id: ids.retainedPetition,
      number: 9,
      source: 'citizen',
      lifecycle: 'collecting',
      categoryId: primaryCategory.id,
      title: 'Вигадана прихована петиція Обрію',
      author: owner,
      submittedBy: owner,
      bodyText: 'Рядок і підпис збережено, хоча функцію вимкнено.',
      votes: [vote(signer, '2026-08-25T10:00:00.000Z')],
      requiredSignatureCount: 2,
      signatureDurationDays: 14,
      publishedAt: '2026-08-20T09:00:00.000Z',
      signatureDeadlineAt: '2026-09-03T09:00:00.000Z',
      createdAt: '2026-08-19T09:00:00.000Z',
      eventId: (index) => idFor(configuration, 600 + index),
    }),
  ]

  const petitions =
    configuration.scenario === 'rich'
      ? richRecords()
      : configuration.scenario === 'sparse'
        ? sparseRecords()
        : disabledRecords()
  const activityTimestamp = petitions[0]?.createdAt ?? timestamp
  const notifications: PetitionNotificationDelivery[] = [
    {
      id: idFor(configuration, 399),
      petitionId: petitions[0]?.id ?? ids.retainedPetition,
      templateKey: 'petition-submitted',
      state: 'delivered',
      attemptCount: 1,
      nextAttemptAt: null,
      deliveredAt: activityTimestamp,
      lastErrorCode: null,
      createdAt: activityTimestamp,
      updatedAt: activityTimestamp,
    },
    {
      id: ids.failedNotification,
      petitionId: petitions[0]?.id ?? ids.retainedPetition,
      templateKey: 'petition-reminder',
      state: 'failed',
      attemptCount: 2,
      nextAttemptAt: null,
      deliveredAt: null,
      lastErrorCode: 'fictional-provider-timeout',
      createdAt: activityTimestamp,
      updatedAt: activityTimestamp,
    },
  ]
  const auditEvents: PetitionAuditEvent[] = [
    {
      id: idFor(configuration, 700),
      featureKey: 'petitions',
      action: 'petitions.created',
      actor: {
        id: staff.actorId,
        municipalityId,
        subject: `subject_${staff.actorId}`,
        organizationId: `org_${configuration.token.replaceAll('-', '_')}`,
      },
      requestId: `fixture_${configuration.token}`,
      target: {
        type: 'petition',
        id: petitions[0]?.id ?? ids.retainedPetition,
      },
      details: {
        previousRevision: null,
        revision: 0,
        fromLifecycle: null,
        toLifecycle: 'pending-moderation',
        representedActorId: null,
        consentVersion: null,
        format: null,
        rowCount: null,
      },
      occurredAt: activityTimestamp,
    },
  ]
  const outboxIntents: PetitionOutboxIntent[] = [
    {
      id: idFor(configuration, 701),
      petitionId: petitions[0]?.id ?? ids.retainedPetition,
      kind: 'notification',
      templateKey: 'petition-submitted',
      recipientActorId: null,
      lifecycleEventId: petitions[0]?.history[0]?.id ?? null,
      availableAt: activityTimestamp,
      processedAt: null,
      createdAt: activityTimestamp,
    },
  ]

  return {
    municipalityId,
    numberSequence: configuration.numberSequence,
    settings: settingsFor(configuration, ids, timestamp),
    help: helpFor(configuration, timestamp),
    categories: [primaryCategory, inactiveCategory],
    receptionPoints:
      configuration.scenario === 'rich'
        ? [receptionPointFor(ids, configuration.token, timestamp)]
        : [],
    petitions,
    members,
    storedObjects,
    communityStructureUnits: [references.unit],
    enterprises: [references.enterprise],
    news: [references.news],
    documents: [references.document],
    notifications,
    auditEvents,
    outboxIntents,
    featureEnabled: configuration.featureEnabled,
    scenario: configuration.scenario,
    clock,
    ids,
  }
}
