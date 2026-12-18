import { describe, expect, it } from 'vitest'

import {
  economicProfileAssetAttachInputSchema,
  economicProfileDescriptionPayloadSchema,
  economicProfileGeneralPayloadSchema,
  economicProfileLandResourcesPayloadSchema,
  economicProfilePublicAssetSchema,
  economicProfilePublicDescriptionPayloadSchema,
  economicProfilePublicLandResourcesPayloadSchema,
  economicProfileSaveSectionInputSchema,
  economicProfileSectionKeys,
  economicProfileSectionPayloadSchema,
} from './economic-profile'

const categoryId = '81000000-0000-4000-8000-000000000001'
const groupId = '81000000-0000-4000-8000-000000000002'
const parcelId = '81000000-0000-4000-8000-000000000003'
const timelineId = '81000000-0000-4000-8000-000000000004'
const objectId = '81000000-0000-4000-8000-000000000005'

const emptyDocument = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
} as const

const landResourcesPayload = {
  kind: 'land-resources',
  categories: [
    {
      id: categoryId,
      position: 0,
      title: 'Землі тестового призначення',
      fallbackAreaHectares: '12.50',
      groups: [
        {
          id: groupId,
          position: 0,
          title: 'Вигадана група',
          areaHectares: '3.25',
        },
      ],
    },
  ],
  freeLandDocumentAssetId: null,
  commercialParcels: [
    {
      id: parcelId,
      position: 0,
      title: 'Вигадана ділянка',
      areaHectares: '0',
    },
  ],
} as const

describe('Economic Profile contract schemas', () => {
  it('accepts exactly the twelve fixed section discriminants', () => {
    expect(economicProfileSectionKeys).toEqual([
      'general',
      'description',
      'strategy',
      'land-resources',
      'population',
      'workforce',
      'markets',
      'economic-base',
      'environment',
      'quality-of-life',
      'transport',
      'utilities',
    ])
    expect(
      economicProfileSectionPayloadSchema.parse({ kind: 'general' }),
    ).toEqual({ kind: 'general' })
    expect(
      economicProfileSectionPayloadSchema.safeParse({ kind: 'resources' })
        .success,
    ).toBe(false)
  })

  it('keeps square-kilometre decimal values unchanged and distinguishes zero, null, and absence', () => {
    const parsed = economicProfileGeneralPayloadSchema.parse({
      kind: 'general',
      legalEntitiesCount: 0,
      areas: {
        agriculturalSquareKilometres: '0',
        residentialSquareKilometres: null,
        recreationalSquareKilometres: '12.50',
      },
    })

    expect(parsed.areas).toEqual({
      agriculturalSquareKilometres: '0',
      residentialSquareKilometres: null,
      recreationalSquareKilometres: '12.50',
    })
    expect(parsed.legalEntitiesCount).toBe(0)
    expect(parsed).not.toHaveProperty('entrepreneursCount')
    expect(
      economicProfileGeneralPayloadSchema.safeParse({
        kind: 'general',
        areas: { agriculturalSquareKilometres: 12.5 },
      }).success,
    ).toBe(false)
    expect(
      economicProfileGeneralPayloadSchema.safeParse({
        kind: 'general',
        areas: { agriculturalAreaHectares: '12.5' },
      }).success,
    ).toBe(false)
  })

  it('retains dormant data in admin payloads and rejects it from public payloads', () => {
    expect(
      economicProfileLandResourcesPayloadSchema.parse(landResourcesPayload)
        .commercialParcels,
    ).toHaveLength(1)
    expect(
      economicProfilePublicLandResourcesPayloadSchema.safeParse(
        landResourcesPayload,
      ).success,
    ).toBe(false)

    const adminDescription = {
      kind: 'description',
      traditions: [],
      timeline: [
        {
          id: timelineId,
          position: 0,
          dateText: '2026',
          excerpt: emptyDocument,
          body: emptyDocument,
          imageAssetIds: [],
        },
      ],
      brotherCities: [],
    } as const
    expect(
      economicProfileDescriptionPayloadSchema.parse(adminDescription)
        .timeline[0]?.excerpt,
    ).toEqual(emptyDocument)
    expect(
      economicProfilePublicDescriptionPayloadSchema.safeParse({
        ...adminDescription,
        timeline: [
          {
            id: timelineId,
            position: 0,
            dateText: '2026',
            excerpt: '<p>Прихований уривок</p>',
            body: '<p>Публічний текст</p>',
            imageAssetIds: [],
          },
        ],
      }).success,
    ).toBe(false)
    expect(
      economicProfilePublicDescriptionPayloadSchema.parse({
        kind: 'description',
        history: '<p>Безпечна публічна історія</p>',
        traditions: [],
        timeline: [
          {
            id: timelineId,
            position: 0,
            dateText: '2026',
            body: '<p>Публічний текст</p>',
            imageAssetIds: [],
          },
        ],
      }).timeline[0]?.body,
    ).toBe('<p>Публічний текст</p>')
  })

  it('rejects duplicate stable IDs within top-level and nested ordered lists', () => {
    const duplicateTraditions =
      economicProfileDescriptionPayloadSchema.safeParse({
        kind: 'description',
        traditions: [
          { id: timelineId, position: 0, value: 'Перше значення' },
          { id: timelineId, position: 1, value: 'Друге значення' },
        ],
        timeline: [],
        brotherCities: [],
      })
    expect(duplicateTraditions.success).toBe(false)
    if (!duplicateTraditions.success) {
      expect(duplicateTraditions.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ path: ['traditions', 1, 'id'] }),
        ]),
      )
    }

    const duplicateNestedGroups =
      economicProfileLandResourcesPayloadSchema.safeParse({
        ...landResourcesPayload,
        categories: [
          {
            ...landResourcesPayload.categories[0],
            groups: [
              landResourcesPayload.categories[0].groups[0],
              {
                ...landResourcesPayload.categories[0].groups[0],
                position: 1,
              },
            ],
          },
        ],
      })
    expect(duplicateNestedGroups.success).toBe(false)
    if (!duplicateNestedGroups.success) {
      expect(duplicateNestedGroups.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ['categories', 0, 'groups', 1, 'id'],
          }),
        ]),
      )
    }
  })

  it('binds every save key to its matching payload and permits revision zero for first save', () => {
    expect(
      economicProfileSaveSectionInputSchema.parse({
        key: 'general',
        payloadVersion: 1,
        expectedRevision: 0,
        payload: { kind: 'general' },
      }).expectedRevision,
    ).toBe(0)

    expect(
      economicProfileSaveSectionInputSchema.safeParse({
        key: 'general',
        payloadVersion: 1,
        expectedRevision: 0,
        payload: {
          kind: 'description',
          traditions: [],
          timeline: [],
          brotherCities: [],
        },
      }).success,
    ).toBe(false)
    expect(
      economicProfileSaveSectionInputSchema.safeParse({
        key: 'general',
        payloadVersion: 2,
        expectedRevision: 0,
        payload: { kind: 'general' },
      }).success,
    ).toBe(true)
  })

  it('stores only land source values and rejects derived or negative areas', () => {
    const parsed =
      economicProfileLandResourcesPayloadSchema.parse(landResourcesPayload)
    expect(parsed.categories[0]?.fallbackAreaHectares).toBe('12.50')
    expect(parsed.categories[0]?.groups[0]?.areaHectares).toBe('3.25')

    expect(
      economicProfileLandResourcesPayloadSchema.safeParse({
        ...landResourcesPayload,
        totalAreaHectares: '15.75',
      }).success,
    ).toBe(false)
    expect(
      economicProfileLandResourcesPayloadSchema.safeParse({
        ...landResourcesPayload,
        categories: [
          {
            ...landResourcesPayload.categories[0],
            fallbackAreaHectares: '-1',
          },
        ],
      }).success,
    ).toBe(false)
  })

  it('constrains asset roles to their owning section and item shape', () => {
    const base = {
      sectionKey: 'description',
      itemKey: timelineId,
      role: 'timeline-image',
      objectId,
      position: 0,
      alt: null,
      caption: null,
      expectedRevision: 0,
    } as const

    expect(economicProfileAssetAttachInputSchema.parse(base)).toEqual(base)
    expect(
      economicProfileAssetAttachInputSchema.safeParse({
        ...base,
        sectionKey: 'utilities',
      }).success,
    ).toBe(false)

    const hiddenAsset = {
      id: '81000000-0000-4000-8000-000000000006',
      sectionKey: 'description',
      itemKey: timelineId,
      role: 'brother-city-image',
      position: 0,
      alt: null,
      caption: null,
      object: {
        id: objectId,
        originalName: 'hidden.png',
        mediaType: 'image/png',
        sizeBytes: 1,
        downloadUrl: null,
        imageUrl: null,
      },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as const
    expect(
      economicProfilePublicAssetSchema.safeParse(hiddenAsset).success,
    ).toBe(false)
  })
})
