import { describe, expect, it } from 'vitest'

import {
  publicDiscussionActCardSchema,
  publicDiscussionActCreateSchema,
  publicDiscussionActListInputSchema,
  publicDiscussionAddressSchema,
  publicDiscussionCommentCreateSchema,
  publicDiscussionCommentSchema,
  publicDiscussionConsultationWriteSchema,
  publicDiscussionModerationListInputSchema,
  publicDiscussionModerationListSchema,
  publicDiscussionPublicIdentifierInputSchema,
  publicDiscussionSettingsWriteSchema,
} from './public-discussions'

const ids = {
  act: '82000000-0000-4000-8000-000000000001',
  section: '82000000-0000-4000-8000-000000000002',
  category: '82000000-0000-4000-8000-000000000003',
  type: '82000000-0000-4000-8000-000000000004',
  tag: '82000000-0000-4000-8000-000000000005',
  unit: '82000000-0000-4000-8000-000000000006',
  document: '82000000-0000-4000-8000-000000000007',
  consultation: '82000000-0000-4000-8000-000000000008',
  comment: '82000000-0000-4000-8000-000000000009',
  reply: '82000000-0000-4000-8000-000000000010',
  actor: '82000000-0000-4000-8000-000000000011',
} as const

const emptyDocument = {
  type: 'doc' as const,
  content: [{ type: 'paragraph' as const }],
}

const validActWrite = {
  title: 'Обговорення вигаданого молодіжного простору',
  intro: emptyDocument,
  categoryId: ids.category,
  typeId: ids.type,
  tagIds: [ids.tag],
  author: {
    kind: 'community-structure-unit' as const,
    id: ids.unit,
  },
  initiator: {
    kind: 'community-structure-unit' as const,
    id: ids.unit,
  },
  opensAt: '2026-08-01T09:00:00+03:00',
  closesAt: '2026-08-31T18:00:00+03:00',
  sections: [
    {
      id: ids.section,
      anchorKey: 'main-proposal',
      title: 'Основна пропозиція',
      content: emptyDocument,
      position: 0,
    },
  ],
  relatedDocumentIds: [ids.document],
}

const validAddress = {
  displayLabel: 'вул. Вигадана, 1, Тестове',
  country: 'Україна',
  countryCode: 'UA',
  region: 'Тестова область',
  district: null,
  locality: 'Тестове',
  street: 'вулиця Вигадана',
  building: '1',
  apartment: null,
  postcode: '00001',
  provider: 'manual' as const,
  providerPlaceId: null,
  latitude: 49.123,
  longitude: 31.456,
}

const dictionary = {
  id: ids.category,
  name: 'Міський простір',
  color: '#336699',
  isActive: true,
  revision: 0,
  createdAt: '2026-07-31T10:00:00+03:00',
  updatedAt: '2026-07-31T10:00:00+03:00',
}

const actor = {
  id: ids.actor,
  displayName: 'Тестова учасниця',
}

const commentBase = {
  target: { kind: 'act' as const, id: ids.act },
  actor,
  message: 'Синтетичний коментар для перевірки.',
  moderation: 'visible' as const,
  likesCount: 0,
  dislikesCount: 0,
  reaction: 'none' as const,
  createdAt: '2026-08-02T10:00:00+03:00',
  updatedAt: '2026-08-02T10:00:00+03:00',
}

describe('Public Discussions contract schemas', () => {
  it('normalizes a bounded moderation queue and rejects duplicate filters', () => {
    expect(publicDiscussionModerationListInputSchema.parse({})).toEqual({
      query: '',
      moderation: [],
      targetKinds: [],
      page: 1,
      pageSize: 50,
    })
    expect(
      publicDiscussionModerationListInputSchema.safeParse({
        moderation: ['hidden', 'hidden'],
      }).success,
    ).toBe(false)
    expect(
      publicDiscussionModerationListSchema.parse({
        items: [
          {
            id: ids.comment,
            target: { kind: 'act', id: ids.act },
            actId: ids.act,
            targetLabel: 'Вигаданий матеріал',
            parentId: null,
            actor,
            message: commentBase.message,
            moderation: 'visible',
            createdAt: commentBase.createdAt,
            updatedAt: commentBase.updatedAt,
          },
        ],
        page: 1,
        pageSize: 50,
        total: 1,
      }).items[0],
    ).toMatchObject({ actId: ids.act, actor })
  })

  it('accepts an ordered participation window and rejects equal or reversed bounds', () => {
    expect(publicDiscussionActCreateSchema.parse(validActWrite)).toMatchObject({
      title: validActWrite.title,
    })
    expect(
      publicDiscussionActCreateSchema.safeParse({
        ...validActWrite,
        closesAt: validActWrite.opensAt,
      }).success,
    ).toBe(false)
    expect(
      publicDiscussionActCreateSchema.safeParse({
        ...validActWrite,
        closesAt: '2026-07-31T18:00:00+03:00',
      }).success,
    ).toBe(false)
  })

  it('rejects duplicate tags, documents, section identities, anchors, and positions', () => {
    for (const write of [
      { ...validActWrite, tagIds: [ids.tag, ids.tag] },
      {
        ...validActWrite,
        relatedDocumentIds: [ids.document, ids.document],
      },
      {
        ...validActWrite,
        sections: [
          validActWrite.sections[0],
          {
            ...validActWrite.sections[0],
            anchorKey: 'alternative',
            position: 1,
          },
        ],
      },
      {
        ...validActWrite,
        sections: [
          validActWrite.sections[0],
          {
            ...validActWrite.sections[0],
            id: undefined,
            position: 1,
          },
        ],
      },
      {
        ...validActWrite,
        sections: [
          validActWrite.sections[0],
          {
            ...validActWrite.sections[0],
            id: undefined,
            anchorKey: 'alternative',
          },
        ],
      },
    ]) {
      expect(publicDiscussionActCreateSchema.safeParse(write).success).toBe(
        false,
      )
    }
  })

  it('derives municipality and actor context instead of accepting browser claims', () => {
    expect(
      publicDiscussionActCreateSchema.safeParse({
        ...validActWrite,
        municipalityId: ids.consultation,
      }).success,
    ).toBe(false)
    expect(
      publicDiscussionCommentCreateSchema.safeParse({
        target: { kind: 'act', id: ids.act },
        parentId: null,
        message: 'Тест',
        actorId: ids.actor,
      }).success,
    ).toBe(false)
    expect(
      publicDiscussionActListInputSchema.safeParse({
        municipalityId: ids.consultation,
        rawWhere: 'lifecycle = draft',
      }).success,
    ).toBe(false)
  })

  it('requires a complete coordinate pair and preserves valid zero coordinates', () => {
    expect(
      publicDiscussionAddressSchema.safeParse({
        ...validAddress,
        latitude: 0,
        longitude: 0,
      }).success,
    ).toBe(true)
    expect(
      publicDiscussionAddressSchema.safeParse({
        ...validAddress,
        longitude: null,
      }).success,
    ).toBe(false)
  })

  it('rejects duplicate consultation relations', () => {
    expect(
      publicDiscussionConsultationWriteSchema.safeParse({
        title: 'Вигадана очна консультація',
        description: emptyDocument,
        startsAt: '2026-08-15T12:00:00+03:00',
        visibility: 'public',
        initiator: null,
        address: validAddress,
        addressNote: null,
        actIds: [ids.act, ids.act],
      }).success,
    ).toBe(false)
  })

  it('defaults and bounds list pagination', () => {
    expect(publicDiscussionActListInputSchema.parse({})).toMatchObject({
      page: 1,
      pageSize: 24,
      lifecycle: [],
      typeIds: [],
      tagIds: [],
    })
    expect(
      publicDiscussionActListInputSchema.safeParse({ pageSize: 51 }).success,
    ).toBe(false)
  })

  it('returns exactly one reply level', () => {
    const reply = {
      ...commentBase,
      id: ids.reply,
      parentId: ids.comment,
    }
    const comment = {
      ...commentBase,
      id: ids.comment,
      parentId: null,
      replies: [reply],
    }

    expect(publicDiscussionCommentSchema.parse(comment).replies).toHaveLength(1)
    expect(
      publicDiscussionCommentSchema.safeParse({
        ...comment,
        replies: [{ ...reply, replies: [] }],
      }).success,
    ).toBe(false)
  })

  it('accepts only the fixed public route shape', () => {
    const card = {
      id: ids.act,
      legacyId: null,
      title: validActWrite.title,
      lifecycle: 'open',
      visibility: 'public',
      category: dictionary,
      type: { ...dictionary, id: ids.type },
      tags: [{ ...dictionary, id: ids.tag }],
      opensAt: validActWrite.opensAt,
      closesAt: validActWrite.closesAt,
      commentsCount: 0,
      likesCount: 0,
      dislikesCount: 0,
      publicPath: `/public-discussions/show/${ids.act}`,
    }

    expect(publicDiscussionActCardSchema.safeParse(card).success).toBe(true)
    expect(
      publicDiscussionActCardSchema.safeParse({
        ...card,
        publicPath: `/admin/public-discussions/${ids.act}`,
      }).success,
    ).toBe(false)
  })

  it('accepts UUIDs and path-safe legacy public identifiers only', () => {
    for (const id of [
      ids.act,
      'legacy-council_act-2026',
      'clx8zzzz00000fakefixture',
    ]) {
      expect(
        publicDiscussionPublicIdentifierInputSchema.safeParse({ id }).success,
      ).toBe(true)
    }

    for (const id of [
      '',
      'legacy id',
      'legacy/id',
      'legacy?id',
      'legacy#id',
      'legacy%2Fid',
      `legacy-${'x'.repeat(200)}`,
    ]) {
      expect(
        publicDiscussionPublicIdentifierInputSchema.safeParse({ id }).success,
      ).toBe(false)
    }
    expect(
      publicDiscussionPublicIdentifierInputSchema.parse({
        id: ' legacy-trimmed ',
      }).id,
    ).toBe('legacy-trimmed')
  })

  it('accepts managed images and tables in Public Discussions documents', () => {
    const objectId = '82000000-0000-4000-8000-000000000012'
    const about = {
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  attrs: { colspan: 1, rowspan: 1, colwidth: null },
                  content: [
                    {
                      type: 'managedImage',
                      attrs: { objectId, alt: 'Тестова схема' },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }

    expect(
      publicDiscussionSettingsWriteSchema.safeParse({ about }).success,
    ).toBe(true)
  })
})
