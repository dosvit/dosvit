import { describe, expect, it } from 'vitest'

import {
  appealAddressSchema,
  appealAddressWriteSchema,
  appealAdminListInputSchema,
  appealCreateForMemberSchema,
  appealCreateMineSchema,
  appealPublicDetailSchema,
  appealPublicListInputSchema,
  appealSettingsWriteSchema,
  appealStatusUpdateSchema,
  appealStatusWriteSchema,
  appealsContract,
  appealTransitionInputSchema,
  appealTransitionRuleWriteSchema,
  appealTypeSchema,
} from './appeals'

const ids = {
  appeal: '84000000-0000-4000-8000-000000000001',
  topic: '84000000-0000-4000-8000-000000000002',
  status: '84000000-0000-4000-8000-000000000003',
  nextStatus: '84000000-0000-4000-8000-000000000004',
  actor: '84000000-0000-4000-8000-000000000005',
  object1: '84000000-0000-4000-8000-000000000006',
  object2: '84000000-0000-4000-8000-000000000007',
  object3: '84000000-0000-4000-8000-000000000008',
  object4: '84000000-0000-4000-8000-000000000009',
  object5: '84000000-0000-4000-8000-000000000010',
  object6: '84000000-0000-4000-8000-000000000011',
  event: '84000000-0000-4000-8000-000000000012',
  document: '84000000-0000-4000-8000-000000000013',
} as const

const timestamp = '2026-07-31T12:00:00+03:00'

const emptyDocument = {
  type: 'doc' as const,
  content: [{ type: 'paragraph' as const }],
}

const validAddress = {
  displayLabel: 'вул. Вигадана, 1, Тестове',
  provider: 'manual' as const,
  providerPlaceId: null,
  country: 'Україна',
  countryCode: 'UA',
  region: 'Тестова область',
  district: null,
  locality: 'Тестове',
  street: 'вулиця Вигадана',
  building: '1',
  apartment: null,
  postcode: '00001',
  latitude: 49.123,
  longitude: 31.456,
  territorialUnitId: null,
}

const validCreate = {
  type: 'complaint' as const,
  topicId: ids.topic,
  isPublic: true,
  body: emptyDocument,
  address: {
    kind: 'custom' as const,
    address: validAddress,
  },
  coverObjectId: ids.object1,
  gallery: [
    {
      objectId: ids.object2,
      title: 'Вигадане фото',
      position: 0,
    },
  ],
  videos: [],
  documents: [
    {
      objectId: ids.object3,
      title: 'Вигаданий документ',
      position: 0,
    },
  ],
}

const topic = {
  id: ids.topic,
  code: 'public-space',
  label: 'Благоустрій',
  color: '#123abc',
}

const status = {
  id: ids.status,
  code: 'submitted',
  label: 'Подано',
  color: '#456def',
  behavior: 'submitted' as const,
}

const validPublicDetail = {
  id: ids.appeal,
  number: 'З-000001',
  type: 'complaint' as const,
  topic,
  status,
  responsible: null,
  publicAddress: {
    displayLabel: 'Тестове',
    locality: 'Тестове',
    latitude: 49.123,
    longitude: 31.456,
  },
  bodyExcerpt: 'Повністю вигадане звернення.',
  publicPath: `/appeals/list/${ids.appeal}`,
  createdAt: timestamp,
  updatedAt: timestamp,
  bodyHtml: '<p>Повністю вигадане звернення.</p>',
  responseHtml: null,
  media: {
    cover: null,
    gallery: [],
    videos: [],
    documents: [],
  },
  history: [
    {
      id: ids.event,
      fromStatus: null,
      toStatus: status,
      createdAt: timestamp,
    },
  ],
}

describe('Appeals contract schemas', () => {
  it('normalizes the public type vocabulary instead of retaining COMPLIANT', () => {
    expect(appealTypeSchema.parse('complaint')).toBe('complaint')
    expect(appealTypeSchema.safeParse('COMPLIANT').success).toBe(false)
  })

  it('requires coordinate pairs and keeps legacy-unverified provenance read-only', () => {
    expect(appealAddressWriteSchema.safeParse(validAddress).success).toBe(true)
    expect(
      appealAddressWriteSchema.safeParse({
        ...validAddress,
        longitude: null,
      }).success,
    ).toBe(false)
    expect(
      appealAddressWriteSchema.safeParse({
        ...validAddress,
        provider: 'legacy-unverified',
      }).success,
    ).toBe(false)
    expect(
      appealAddressSchema.safeParse({
        ...validAddress,
        provider: 'legacy-unverified',
      }).success,
    ).toBe(true)
  })

  it('derives municipality, citizen, source, number, and initial status', () => {
    expect(appealCreateMineSchema.safeParse(validCreate).success).toBe(true)
    expect(
      appealCreateMineSchema.safeParse({
        ...validCreate,
        municipalityId: ids.appeal,
        actorId: ids.actor,
        source: 'admin',
        number: 'FORGED',
        statusId: ids.status,
      }).success,
    ).toBe(false)
    expect(
      appealCreateForMemberSchema.safeParse({
        memberProfileId: ids.actor,
        ...validCreate,
      }).success,
    ).toBe(true)
    expect(
      appealCreateForMemberSchema.safeParse({
        memberProfileId: ids.actor,
        ...validCreate,
        initialStatusId: ids.nextStatus,
      }).success,
    ).toBe(false)
  })

  it('enforces one attachment identity, ordered roles, and the total file cap', () => {
    expect(
      appealCreateMineSchema.safeParse({
        ...validCreate,
        documents: [
          {
            objectId: ids.object2,
            title: null,
            position: 0,
          },
        ],
      }).success,
    ).toBe(false)
    expect(
      appealCreateMineSchema.safeParse({
        ...validCreate,
        coverObjectId: ids.object1,
        gallery: [
          { objectId: ids.object2, title: null, position: 0 },
          { objectId: ids.object3, title: null, position: 1 },
          { objectId: ids.object4, title: null, position: 2 },
          { objectId: ids.object5, title: null, position: 3 },
          { objectId: ids.object6, title: null, position: 4 },
        ],
        documents: [],
      }).success,
    ).toBe(false)
    expect(
      appealCreateMineSchema.safeParse({
        ...validCreate,
        gallery: [
          { objectId: ids.object2, title: null, position: 0 },
          { objectId: ids.object4, title: null, position: 0 },
        ],
      }).success,
    ).toBe(false)
  })

  it('defaults bounded public filters and rejects ambiguous admin filters', () => {
    expect(appealPublicListInputSchema.parse({})).toMatchObject({
      query: '',
      type: [],
      topicIds: [],
      statusIds: [],
      responsibleIds: [],
      page: 1,
      pageSize: 24,
      sort: 'created-desc',
    })
    expect(
      appealPublicListInputSchema.safeParse({
        topicIds: [ids.topic, ids.topic],
      }).success,
    ).toBe(false)
    expect(
      appealAdminListInputSchema.safeParse({
        createdFrom: '2026-08-02T12:00:00+03:00',
        createdTo: '2026-08-01T12:00:00+03:00',
      }).success,
    ).toBe(false)
    expect(
      appealAdminListInputSchema.safeParse({
        sources: ['admin', 'admin'],
      }).success,
    ).toBe(false)
  })

  it('keeps legacy-only statuses out of new workflow configuration', () => {
    const statusWrite = {
      code: 'legacy-other',
      label: 'Історичний статус',
      color: '#abcdef',
      behavior: 'legacy-other' as const,
      isPublic: false,
      isInitial: false,
      isTerminal: false,
      position: 10,
    }
    expect(appealStatusWriteSchema.safeParse(statusWrite).success).toBe(false)
    expect(
      appealStatusUpdateSchema.safeParse({
        id: ids.status,
        expectedRevision: 2,
        ...statusWrite,
      }).success,
    ).toBe(true)
    expect(
      appealTransitionRuleWriteSchema.safeParse({
        fromStatusId: ids.status,
        toStatusId: ids.status,
        requiresResponse: false,
        requiresResponsible: false,
        isActive: true,
      }).success,
    ).toBe(false)
  })

  it('omits citizen identity and full address from anonymous output by construction', () => {
    expect(appealPublicDetailSchema.safeParse(validPublicDetail).success).toBe(
      true,
    )
    expect(
      appealPublicDetailSchema.safeParse({
        ...validPublicDetail,
        author: {
          actorId: ids.actor,
          displayName: 'Тестова Людина',
          email: 'citizen@example.test',
          phone: '+380000000000',
        },
      }).success,
    ).toBe(false)
    expect(
      appealPublicDetailSchema.safeParse({
        ...validPublicDetail,
        address: validAddress,
      }).success,
    ).toBe(false)
  })

  it('keeps transition authority and current actor out of browser input', () => {
    const validTransition = {
      id: ids.appeal,
      expectedRevision: 3,
      targetStatusId: ids.nextStatus,
      reason: 'Передано відповідальному підрозділу',
      response: null,
      responsible: null,
    }
    expect(appealTransitionInputSchema.safeParse(validTransition).success).toBe(
      true,
    )
    expect(
      appealTransitionInputSchema.safeParse({
        ...validTransition,
        actorId: ids.actor,
        force: true,
      }).success,
    ).toBe(false)
  })

  it('rejects duplicate related-document authority in settings', () => {
    const settings = {
      profileRequirements: {
        addressMode: 'either' as const,
        requireBirthDate: true,
        requirePhone: true,
        requireEmail: true,
        requireSocialStatus: false,
        requirePreferentialCategory: false,
      },
      rules: {
        content: emptyDocument,
        version: '1',
        effectiveAt: timestamp,
      },
      terms: {
        content: emptyDocument,
        version: '1',
        effectiveAt: timestamp,
      },
      relatedDocumentIds: [ids.document, ids.document],
      reminderAfterHours: 120,
    }
    expect(appealSettingsWriteSchema.safeParse(settings).success).toBe(false)
  })

  it('keeps public, member, and administration procedure trees separate', () => {
    expect(Object.keys(appealsContract)).toEqual(['public', 'member', 'admin'])
    expect(Object.keys(appealsContract.public).sort()).toEqual([
      'download',
      'get',
      'list',
      'overview',
      'rules',
      'terms',
      'topics',
    ])
    expect(Object.keys(appealsContract.member).sort()).toEqual([
      'createMine',
      'downloadMine',
      'getMine',
      'listMine',
    ])
    expect(Object.keys(appealsContract.admin).sort()).toEqual([
      'createForMember',
      'download',
      'export',
      'get',
      'list',
      'notifications',
      'references',
      'settings',
      'statistics',
      'statuses',
      'topics',
      'transition',
      'updateContent',
      'workflow',
    ])
  })
})
