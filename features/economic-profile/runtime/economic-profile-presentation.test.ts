import {
  type EconomicProfileCoreProjection,
  type EconomicProfilePublicSection,
  economicProfileCoreProjectionSchema,
  economicProfilePublicSectionSchema,
} from '@dosvit/contracts/economic-profile'
import { describe, expect, it } from 'vitest'

import {
  createEconomicProfileSectionPresentation,
  type EconomicProfilePresentationBlock,
} from './economic-profile-presentation'

const core: EconomicProfileCoreProjection =
  economicProfileCoreProjectionSchema.parse({
    municipality: {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Вигадана тестова громада',
      headName: null,
      hotline: null,
      email: null,
      postalAddress: null,
      administrativeCentre: null,
      regionName: null,
      edrpou: null,
      totalAreaSquareKilometres: '0',
      latestPopulation: 0,
    },
    territorialUnits: [],
  })

function block(
  blocks: readonly EconomicProfilePresentationBlock[],
  id: string,
): EconomicProfilePresentationBlock | undefined {
  return blocks.find((candidate) => candidate.id === id)
}

describe('Economic Profile public presentation', () => {
  it('keeps zero visible and labels evidenced area values as square kilometres', () => {
    const section = economicProfilePublicSectionSchema.parse({
      key: 'general',
      category: 'general',
      anchor: 'economic-profile-general',
      payloadVersion: 1,
      hasData: true,
      assets: [],
      payload: {
        kind: 'general',
        foundationYear: null,
        legalEntitiesCount: 0,
        areas: {
          agriculturalSquareKilometres: '0',
          residentialSquareKilometres: null,
          recreationalSquareKilometres: null,
          forestSquareKilometres: null,
          waterSquareKilometres: null,
        },
        distanceToRegionalCentreKilometres: null,
        institutionCounts: null,
        entrepreneursCount: 0,
      },
    })

    const presentation = createEconomicProfileSectionPresentation(section, core)
    const profile = block(presentation.blocks, 'general-profile')
    const coreMetrics = block(presentation.blocks, 'general-core')

    expect(profile?.kind).toBe('metrics')
    expect(profile).toMatchObject({
      metrics: expect.arrayContaining([
        { label: 'Юридичні особи', value: '0' },
        { label: 'Сільськогосподарські угіддя', value: '0 км²' },
        { label: 'Підприємці', value: '0' },
      ]),
    })
    expect(coreMetrics).toMatchObject({
      metrics: expect.arrayContaining([
        { label: 'Загальна площа', value: '0 км²' },
        { label: 'Населення', value: '0 осіб' },
      ]),
    })
    expect(JSON.stringify(presentation)).not.toMatch(/NaN|Infinity/u)
  })

  it('renders ordered text and sanitized rich-text output from the public DTO', () => {
    const section = economicProfilePublicSectionSchema.parse({
      key: 'description',
      category: 'general',
      anchor: 'economic-profile-description',
      payloadVersion: 1,
      hasData: true,
      assets: [],
      payload: {
        kind: 'description',
        history: '<p>Історія громади</p>',
        traditions: [
          {
            id: '10000000-0000-4000-8000-000000000001',
            position: 0,
            value: 'Щорічний ярмарок',
          },
        ],
        location: null,
        regionalSignificance: null,
        timeline: [],
      },
    })

    const presentation = createEconomicProfileSectionPresentation(section, core)

    expect(block(presentation.blocks, 'description-history')).toMatchObject({
      kind: 'rich',
      html: '<p>Історія громади</p>',
    })
    expect(block(presentation.blocks, 'description-traditions')).toMatchObject({
      kind: 'list',
      items: [{ title: 'Щорічний ярмарок' }],
    })
  })

  it('uses grouped land values over a fallback without non-finite output', () => {
    const section = economicProfilePublicSectionSchema.parse({
      key: 'land-resources',
      category: 'economy',
      anchor: 'economic-profile-land-resources',
      payloadVersion: 1,
      hasData: true,
      assets: [],
      payload: {
        kind: 'land-resources',
        categories: [
          {
            id: '20000000-0000-4000-8000-000000000001',
            position: 0,
            title: 'Сільськогосподарські землі',
            fallbackAreaHectares: '99',
            groups: [
              {
                id: '21000000-0000-4000-8000-000000000001',
                position: 0,
                title: 'Рілля',
                areaHectares: '4',
              },
              {
                id: '21000000-0000-4000-8000-000000000002',
                position: 1,
                title: 'Пасовища',
                areaHectares: '6',
              },
            ],
          },
        ],
        freeLandDocumentAssetId: null,
      },
    })

    const presentation = createEconomicProfileSectionPresentation(section, core)
    expect(
      block(presentation.blocks, 'land-resources-structure'),
    ).toMatchObject({
      kind: 'bars',
      title: expect.stringContaining('10 га'),
      items: [{ value: 10 }],
    })
    expect(JSON.stringify(presentation)).not.toMatch(/NaN|Infinity/u)
  })

  it('does not surface dormant admin-only market data even if an invalid caller injects it', () => {
    const publicSection = economicProfilePublicSectionSchema.parse({
      key: 'markets',
      category: 'economy',
      anchor: 'economic-profile-markets',
      payloadVersion: 1,
      hasData: true,
      assets: [],
      payload: {
        kind: 'markets',
        tradingArea: null,
        tradingCompanies: 1,
        localEconomicSupport: null,
        registeredMarkets: null,
        registeredMarketsArea: null,
        groceryStores: null,
        otherStores: null,
        entertainmentCentres: null,
        supermarkets: null,
        cateringEstablishments: null,
      },
    })
    const injected = {
      ...publicSection,
      payload: {
        ...publicSection.payload,
        biggestEmployers: [{ title: 'Не публікувати' }],
      },
    } as unknown as EconomicProfilePublicSection

    const presentation = createEconomicProfileSectionPresentation(
      injected,
      core,
    )
    expect(JSON.stringify(presentation)).not.toContain('Не публікувати')
  })
})
