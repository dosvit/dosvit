import { describe, expect, it } from 'vitest'

import {
  petitionActiveCategoryListSchema,
  petitionAddressSchema,
  petitionAddressWriteSchema,
  petitionAdminListInputSchema,
  petitionAdminStoredFileSchema,
  petitionAnswerInputSchema,
  petitionCreateForMemberSchema,
  petitionCreateMineSchema,
  petitionMineSummarySchema,
  petitionPublicDetailSchema,
  petitionPublicLifecycleSchema,
  petitionPublicListInputSchema,
  petitionReceptionPointWriteSchema,
  petitionReceptionScheduleWriteSchema,
  petitionSettingsWriteSchema,
  petitionSignInputSchema,
  petitionStoredFileSchema,
  petitionSummarySchema,
  petitionsContract,
} from './petitions'

const ids = {
  petition: '85000000-0000-4000-8000-000000000001',
  category: '85000000-0000-4000-8000-000000000002',
  actor: '85000000-0000-4000-8000-000000000003',
  responsible: '85000000-0000-4000-8000-000000000004',
  object1: '85000000-0000-4000-8000-000000000005',
  object2: '85000000-0000-4000-8000-000000000006',
  object3: '85000000-0000-4000-8000-000000000007',
  object4: '85000000-0000-4000-8000-000000000008',
  object5: '85000000-0000-4000-8000-000000000009',
  object6: '85000000-0000-4000-8000-000000000010',
  event: '85000000-0000-4000-8000-000000000011',
  document: '85000000-0000-4000-8000-000000000012',
  news: '85000000-0000-4000-8000-000000000013',
  schedule1: '85000000-0000-4000-8000-000000000014',
  schedule2: '85000000-0000-4000-8000-000000000015',
} as const

const createdAt = '2026-07-31T12:00:00+03:00'
const publishedAt = '2026-08-01T09:00:00+03:00'
const deadlineAt = '2026-08-31T09:00:00+03:00'

const emptyDocument = {
  type: 'doc' as const,
  content: [{ type: 'paragraph' as const }],
}

const validAddress = {
  displayLabel: 'вул. Макетна, 7, Неіснуюче місто',
  provider: 'manual' as const,
  providerPlaceId: null,
  country: 'Україна',
  countryCode: 'UA',
  region: 'Тестова область',
  district: null,
  locality: 'Неіснуюче місто',
  street: 'вулиця Макетна',
  building: '7',
  apartment: null,
  postcode: '00000',
  latitude: 49.001,
  longitude: 31.001,
}

const validCreate = {
  title: 'Вигадана електронна петиція',
  categoryId: ids.category,
  body: emptyDocument,
  coverObjectId: ids.object1,
  gallery: [
    {
      objectId: ids.object2,
      title: 'Вигадане фото',
      position: 0,
    },
  ],
  documents: [
    {
      objectId: ids.object3,
      title: 'Вигаданий документ',
      position: 0,
    },
  ],
}

const category = {
  id: ids.category,
  code: 'public-space',
  label: 'Громадський простір',
  color: '#123abc',
  isActive: true,
}

const validSummary = {
  id: ids.petition,
  number: 101,
  title: validCreate.title,
  lifecycle: 'collecting' as const,
  category,
  responsible: null,
  signatureCount: 17,
  requiredSignatureCount: 100,
  publishedAt,
  signatureDeadlineAt: deadlineAt,
  answeredAt: null,
  bodyExcerpt: 'Повністю вигаданий текст петиції.',
  publicPath: `/petitions/show/${ids.petition}`,
  createdAt,
  updatedAt: createdAt,
}

const validPublicDetail = {
  ...validSummary,
  bodyHtml: '<p>Повністю вигаданий текст петиції.</p>',
  responseHtml: null,
  media: {
    cover: null,
    gallery: [],
    documents: [],
    response: [],
  },
  history: [
    {
      id: ids.event,
      from: 'pending-moderation' as const,
      to: 'collecting' as const,
      createdAt: publishedAt,
    },
  ],
  similar: [],
}

describe('Petitions contract schemas', () => {
  it('keeps pending and rejected Petitions out of the public lifecycle', () => {
    expect(petitionPublicLifecycleSchema.parse('collecting')).toBe('collecting')
    expect(
      petitionPublicLifecycleSchema.safeParse('pending-moderation').success,
    ).toBe(false)
    expect(petitionPublicLifecycleSchema.safeParse('rejected').success).toBe(
      false,
    )
  })

  it('requires coordinate pairs and keeps legacy provenance read-only', () => {
    expect(petitionAddressWriteSchema.safeParse(validAddress).success).toBe(
      true,
    )
    expect(
      petitionAddressWriteSchema.safeParse({
        ...validAddress,
        longitude: null,
      }).success,
    ).toBe(false)
    expect(
      petitionAddressWriteSchema.safeParse({
        ...validAddress,
        provider: 'legacy-unverified',
      }).success,
    ).toBe(false)
    expect(
      petitionAddressSchema.safeParse({
        ...validAddress,
        provider: 'legacy-unverified',
      }).success,
    ).toBe(true)
  })

  it('derives municipality, actor, source, number, lifecycle, and policy snapshots', () => {
    expect(petitionCreateMineSchema.safeParse(validCreate).success).toBe(true)
    expect(
      petitionCreateMineSchema.safeParse({
        ...validCreate,
        municipalityId: ids.petition,
        actorId: ids.actor,
        source: 'admin',
        number: 999,
        lifecycle: 'answered',
        requiredSignatureCount: 1,
      }).success,
    ).toBe(false)
    expect(
      petitionCreateForMemberSchema.safeParse({
        memberProfileId: ids.actor,
        ...validCreate,
      }).success,
    ).toBe(true)
    expect(
      petitionCreateForMemberSchema.safeParse({
        memberProfileId: ids.actor,
        ...validCreate,
        initialLifecycle: 'collecting',
      }).success,
    ).toBe(false)
  })

  it('enforces unique stored objects, ordered roles, and the submission file cap', () => {
    expect(
      petitionCreateMineSchema.safeParse({
        ...validCreate,
        documents: [{ objectId: ids.object2, title: null, position: 0 }],
      }).success,
    ).toBe(false)
    expect(
      petitionCreateMineSchema.safeParse({
        ...validCreate,
        gallery: [
          { objectId: ids.object2, title: null, position: 0 },
          { objectId: ids.object4, title: null, position: 1 },
          { objectId: ids.object5, title: null, position: 2 },
          { objectId: ids.object6, title: null, position: 3 },
        ],
        documents: [{ objectId: ids.object3, title: null, position: 0 }],
      }).success,
    ).toBe(false)
    expect(
      petitionCreateMineSchema.safeParse({
        ...validCreate,
        gallery: [
          { objectId: ids.object2, title: null, position: 0 },
          { objectId: ids.object4, title: null, position: 0 },
        ],
      }).success,
    ).toBe(false)
  })

  it('uses one authoritative publication/deadline interval', () => {
    expect(petitionSummarySchema.safeParse(validSummary).success).toBe(true)
    expect(
      petitionSummarySchema.safeParse({
        ...validSummary,
        signatureDeadlineAt: publishedAt,
      }).success,
    ).toBe(false)
  })

  it('represents unpublished owner records without weakening public summaries', () => {
    const ownerSummary = {
      ...validSummary,
      lifecycle: 'pending-moderation' as const,
      publishedAt: null,
      signatureDeadlineAt: null,
      publicPath: null,
    }
    expect(petitionMineSummarySchema.safeParse(ownerSummary).success).toBe(true)
    expect(petitionSummarySchema.safeParse(ownerSummary).success).toBe(false)
  })

  it('returns only active public categories', () => {
    expect(petitionActiveCategoryListSchema.safeParse([category]).success).toBe(
      true,
    )
    expect(
      petitionActiveCategoryListSchema.safeParse([
        { ...category, isActive: false },
      ]).success,
    ).toBe(false)
  })

  it('exposes stored object identity only in the admin file projection', () => {
    const file = {
      relationId: ids.event,
      objectId: ids.object1,
      role: 'cover' as const,
      title: null,
      position: 0,
      originalName: 'fictional-cover.png',
      mediaType: 'image/png',
      byteSize: 128,
    }
    expect(petitionAdminStoredFileSchema.safeParse(file).success).toBe(true)
    expect(petitionStoredFileSchema.safeParse(file).success).toBe(false)
  })

  it('defaults bounded filters and rejects duplicates or reversed ranges', () => {
    expect(petitionPublicListInputSchema.parse({})).toMatchObject({
      query: '',
      categoryIds: [],
      responsibleIds: [],
      lifecycles: [],
      page: 1,
      pageSize: 24,
      sort: 'published-desc',
    })
    expect(
      petitionPublicListInputSchema.safeParse({
        categoryIds: [ids.category, ids.category],
      }).success,
    ).toBe(false)
    expect(
      petitionAdminListInputSchema.safeParse({
        signatureCountMin: 10,
        signatureCountMax: 9,
      }).success,
    ).toBe(false)
    expect(
      petitionAdminListInputSchema.safeParse({
        createdFrom: '2026-08-02T12:00:00+03:00',
        createdTo: '2026-08-01T12:00:00+03:00',
      }).success,
    ).toBe(false)
  })

  it('accepts a displayed consent version but never accepts signature authority', () => {
    expect(
      petitionSignInputSchema.safeParse({
        petitionId: ids.petition,
        consentVersion: '2026-08-01',
      }).success,
    ).toBe(true)
    expect(
      petitionSignInputSchema.safeParse({
        petitionId: ids.petition,
        consentVersion: '2026-08-01',
        actorId: ids.actor,
        signedAt: createdAt,
        signatureCount: 999,
        force: true,
      }).success,
    ).toBe(false)
  })

  it('preserves free-text schedules and accepts normalization only as a complete range', () => {
    const schedule = {
      id: ids.schedule1,
      displayDays: 'Понеділок–п’ятниця',
      displayTime: 'з дев’ятої до шістнадцятої',
      normalizedDay: null,
      startsAt: null,
      endsAt: null,
      position: 0,
    }
    expect(
      petitionReceptionScheduleWriteSchema.safeParse(schedule).success,
    ).toBe(true)
    expect(
      petitionReceptionScheduleWriteSchema.safeParse({
        ...schedule,
        normalizedDay: 'monday',
      }).success,
    ).toBe(false)
    expect(
      petitionReceptionPointWriteSchema.safeParse({
        name: 'Вигадана приймальня',
        address: validAddress,
        schedules: [
          schedule,
          {
            ...schedule,
            id: ids.schedule2,
            displayDays: 'Субота',
          },
        ],
        contacts: [],
        position: 0,
      }).success,
    ).toBe(false)
  })

  it('omits author and signer identities from anonymous output by construction', () => {
    expect(
      petitionPublicDetailSchema.safeParse(validPublicDetail).success,
    ).toBe(true)
    expect(
      petitionPublicDetailSchema.safeParse({
        ...validPublicDetail,
        author: {
          actorId: ids.actor,
          displayName: 'Вигаданий автор',
          email: 'author@example.test',
          phone: null,
        },
        signers: [],
      }).success,
    ).toBe(false)
  })

  it('keeps answer timestamps, actors, and lifecycle changes server-owned', () => {
    const answer = {
      id: ids.petition,
      expectedRevision: 3,
      response: emptyDocument,
      responsible: {
        kind: 'community-structure-unit' as const,
        id: ids.responsible,
      },
      responseAttachments: [],
    }
    expect(petitionAnswerInputSchema.safeParse(answer).success).toBe(true)
    expect(
      petitionAnswerInputSchema.safeParse({
        ...answer,
        answeredAt: createdAt,
        actorId: ids.actor,
        lifecycle: 'answered',
      }).success,
    ).toBe(false)
  })

  it('rejects duplicate related-content IDs in settings', () => {
    const settings = {
      requiredSignatureCount: 100,
      signatureDurationDays: 30,
      profileRequirements: {
        addressMode: 'either' as const,
        requireBirthDate: true,
        requirePhone: true,
        requireEmail: true,
        prohibitAuthorSignature: true,
      },
      consent: {
        content: emptyDocument,
        version: '2026-08-01',
        effectiveAt: createdAt,
      },
      relatedNewsIds: [ids.news, ids.news],
      relatedDocumentIds: [ids.document],
      moderationReminderHours: 120,
      responseReminderHours: 120,
    }
    expect(petitionSettingsWriteSchema.safeParse(settings).success).toBe(false)
  })

  it('keeps public, member, and administration procedure trees separate', () => {
    expect(Object.keys(petitionsContract)).toEqual([
      'public',
      'member',
      'admin',
    ])
    expect(Object.keys(petitionsContract.public).sort()).toEqual([
      'activeCategories',
      'download',
      'get',
      'list',
      'overview',
      'rules',
    ])
    expect(Object.keys(petitionsContract.member).sort()).toEqual([
      'createMine',
      'downloadMine',
      'getMine',
      'listMine',
      'listSigned',
      'sign',
      'signatureState',
    ])
    expect(Object.keys(petitionsContract.admin).sort()).toEqual([
      'answer',
      'categories',
      'completeCollection',
      'createForMember',
      'download',
      'get',
      'help',
      'list',
      'notifications',
      'publish',
      'receptionPoints',
      'references',
      'reject',
      'settings',
      'signers',
      'statistics',
      'updateContent',
    ])
  })
})
