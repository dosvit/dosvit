import { describe, expect, it } from 'vitest'

import {
  calculateLandResourceAreas,
  createInMemoryEconomicProfileRepository,
} from './in-memory-repository'
import type { EconomicProfileMutation } from './repository'
import { createEconomicProfileTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const territorialUnitId = '30000000-0000-4000-8000-000000000001'
const fixture = createEconomicProfileTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  { id: territorialUnitId, name: 'місто Вигадане' },
)

const mutation = (
  occurredAt = new Date('2026-02-01T12:00:00.000Z'),
): EconomicProfileMutation => ({
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    municipalityId,
    subject: 'economic-profile-test-admin',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'economic-profile-repository-test',
  occurredAt,
})

describe('in-memory Economic Profile repository', () => {
  it('publishes sanitized content while stripping every dormant field family', async () => {
    const repository = createInMemoryEconomicProfileRepository(fixture)
    const general = await repository.getCategory(
      'general',
      fixture.coreProjection,
    )
    const economy = await repository.getCategory(
      'economy',
      fixture.coreProjection,
    )
    const society = await repository.getCategory(
      'society',
      fixture.coreProjection,
    )
    const infrastructure = await repository.getCategory(
      'infrastructure',
      fixture.coreProjection,
    )

    expect(general?.sections).toHaveLength(3)
    const description = general?.sections.find(
      (section) => section.key === 'description',
    )
    const strategy = general?.sections.find(
      (section) => section.key === 'strategy',
    )
    expect(description?.payload).not.toHaveProperty('brotherCities')
    expect(description?.payload.timeline[0]).not.toHaveProperty('excerpt')
    expect(description?.payload.history).toContain('<p>')
    expect(description?.assets.map((asset) => asset.role)).toEqual([
      'timeline-image',
      'timeline-image',
    ])
    expect(strategy?.payload).not.toHaveProperty('financialSources')
    expect(strategy?.assets.map((asset) => asset.role)).toEqual([
      'strategy-document',
      'local-economic-development-document',
      'service-improvement-document',
    ])

    expect(
      economy?.sections.find((section) => section.key === 'population')
        ?.payload,
    ).not.toHaveProperty('migration')
    expect(
      economy?.sections.find((section) => section.key === 'workforce')?.payload,
    ).not.toHaveProperty('employmentSpheres')
    expect(
      economy?.sections.find((section) => section.key === 'markets')?.payload,
    ).not.toHaveProperty('biggestEmployers')
    expect(
      society?.sections.find((section) => section.key === 'environment')
        ?.payload,
    ).not.toHaveProperty('housingStockYearly')
    expect(
      infrastructure?.sections.find((section) => section.key === 'utilities')
        ?.payload.heat,
    ).not.toHaveProperty('totalNetworkLengthKilometres')
  })

  it('preserves exact square-kilometre values and treats zero as content', async () => {
    const sparseMunicipalityId = '00000000-0000-4000-8000-000000000101'
    const sparse = createEconomicProfileTestFixture(
      sparseMunicipalityId,
      'Вигадана тестова громада Веселка',
      {
        id: '30000000-0000-4000-8000-000000000101',
        name: 'Веселка',
      },
    )
    const repository = createInMemoryEconomicProfileRepository(sparse)
    const category = await repository.getCategory(
      'general',
      sparse.coreProjection,
    )
    const general = category?.sections.find(
      (section) => section.key === 'general',
    )

    expect(general?.hasData).toBe(true)
    expect(general?.payload.legalEntitiesCount).toBe(0)
    expect(general?.payload.areas?.agriculturalSquareKilometres).toBe('0')

    const fullRepository = createInMemoryEconomicProfileRepository(fixture)
    const full = await fullRepository.getCategory(
      'general',
      fixture.coreProjection,
    )
    const fullGeneral = full?.sections.find(
      (section) => section.key === 'general',
    )
    expect(fullGeneral?.payload.areas?.agriculturalSquareKilometres).toBe(
      '123.45',
    )
  })

  it('canonicalizes every repeated collection by position and stable ID', async () => {
    const repository = createInMemoryEconomicProfileRepository(fixture)
    const strategy = await repository.findSection('strategy')
    if (
      strategy?.payload.kind !== 'strategy' ||
      strategy.payload.values.length < 2
    ) {
      throw new Error('Strategy fixture values are missing.')
    }

    await expect(
      repository.saveSection(
        {
          key: 'strategy',
          payloadVersion: 1,
          expectedRevision: strategy.revision,
          payload: {
            ...strategy.payload,
            values: [...strategy.payload.values].reverse(),
          },
        },
        mutation(),
      ),
    ).resolves.toMatchObject({ kind: 'saved' })

    const category = await repository.getCategory(
      'general',
      fixture.coreProjection,
    )
    const publicStrategy = category?.sections.find(
      (section) => section.key === 'strategy',
    )
    expect(
      publicStrategy?.payload.values.map((value) => value.position),
    ).toEqual([0, 1])
  })

  it('uses optimistic revisions and appends audit before replacing state', async () => {
    const repository = createInMemoryEconomicProfileRepository(fixture)
    const original = await repository.findSection('general')
    if (original?.payload.kind !== 'general') {
      throw new Error('General fixture section is missing.')
    }

    await expect(
      repository.saveSection(
        {
          key: 'general',
          payloadVersion: 1,
          expectedRevision: 0,
          payload: original.payload,
        },
        mutation(),
      ),
    ).resolves.toMatchObject({
      kind: 'revision-conflict',
      currentRevision: original.revision,
    })

    const saved = await repository.saveSection(
      {
        key: 'general',
        payloadVersion: 1,
        expectedRevision: original.revision,
        payload: {
          ...original.payload,
          legalEntitiesCount: 0,
          areas: {
            ...original.payload.areas,
            agriculturalSquareKilometres: '123.45',
          },
        },
      },
      mutation(),
    )
    expect(saved).toMatchObject({
      kind: 'saved',
      section: { revision: original.revision + 1 },
    })
    expect(repository.listAuditEvents()).toHaveLength(1)

    const failedAuditRepository = createInMemoryEconomicProfileRepository(
      fixture,
      async () => {
        throw new Error('audit unavailable')
      },
    )
    await expect(
      failedAuditRepository.setSectionVisibility(
        {
          key: 'general',
          isVisible: false,
          expectedRevision: original.revision,
        },
        mutation(),
      ),
    ).rejects.toThrow('audit unavailable')
    await expect(
      failedAuditRepository.findSection('general'),
    ).resolves.toMatchObject({
      isVisible: true,
      revision: original.revision,
    })
  })

  it('never lets write commands alter preserved import-only data', async () => {
    const repository = createInMemoryEconomicProfileRepository(fixture)
    const description = await repository.findSection('description')
    if (description?.payload.kind !== 'description') {
      throw new Error('Description fixture section is missing.')
    }
    const preservedAsset = description.assets.find(
      (asset) => asset.role === 'brother-city-image',
    )
    if (!preservedAsset) {
      throw new Error('Preserved brother-city asset is missing.')
    }

    await expect(
      repository.saveSection(
        {
          key: 'description',
          payloadVersion: 1,
          expectedRevision: description.revision,
          payload: { ...description.payload, brotherCities: [] },
        },
        mutation(),
      ),
    ).resolves.toEqual({ kind: 'invalid-payload' })
    await expect(
      repository.removeAsset(
        {
          sectionKey: 'description',
          id: preservedAsset.id,
          expectedRevision: description.revision,
        },
        mutation(),
      ),
    ).resolves.toEqual({ kind: 'invalid-target' })
    await expect(
      repository.updateAssetMetadata(
        {
          sectionKey: 'description',
          id: preservedAsset.id,
          alt: 'Змінений опис',
          caption: null,
          expectedRevision: description.revision,
        },
        mutation(),
      ),
    ).resolves.toEqual({ kind: 'invalid-target' })
    await expect(repository.findSection('description')).resolves.toEqual(
      description,
    )
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('returns a conflict without audit when the revision range is exhausted', async () => {
    const exhaustedRevision = 2_147_483_647
    const repository = createInMemoryEconomicProfileRepository({
      ...fixture,
      sections: fixture.sections.map((section) => ({
        ...section,
        revision: exhaustedRevision,
      })),
    })
    const general = await repository.findSection('general')
    const description = await repository.findSection('description')
    const timelineAsset = description?.assets.find(
      (asset) => asset.role === 'timeline-image',
    )
    if (
      general?.payload.kind !== 'general' ||
      description?.payload.kind !== 'description' ||
      !timelineAsset
    ) {
      throw new Error('Revision exhaustion fixtures are missing.')
    }
    const conflict = {
      kind: 'revision-conflict',
      currentRevision: exhaustedRevision,
    }

    await expect(
      repository.saveSection(
        {
          key: 'general',
          payloadVersion: 1,
          expectedRevision: exhaustedRevision,
          payload: general.payload,
        },
        mutation(),
      ),
    ).resolves.toEqual(conflict)
    await expect(
      repository.setSectionVisibility(
        {
          key: 'general',
          isVisible: false,
          expectedRevision: exhaustedRevision,
        },
        mutation(),
      ),
    ).resolves.toEqual(conflict)
    await expect(
      repository.removeAsset(
        {
          sectionKey: 'description',
          id: timelineAsset.id,
          expectedRevision: exhaustedRevision,
        },
        mutation(),
      ),
    ).resolves.toEqual(conflict)
    await expect(
      repository.updateAssetMetadata(
        {
          sectionKey: 'description',
          id: timelineAsset.id,
          alt: timelineAsset.alt,
          caption: timelineAsset.caption,
          expectedRevision: exhaustedRevision,
        },
        mutation(),
      ),
    ).resolves.toEqual(conflict)
    expect(repository.listAuditEvents()).toHaveLength(0)
    await expect(repository.findSection('general')).resolves.toEqual(general)
  })

  it('prunes bindings whose owning item is removed in the same section save', async () => {
    const repository = createInMemoryEconomicProfileRepository({
      ...fixture,
      sections: fixture.sections.map((section) =>
        section.payload.kind === 'description'
          ? {
              ...section,
              payload: {
                ...section.payload,
                timeline: section.payload.timeline.map((item) => ({
                  ...item,
                  excerpt: null,
                })),
              },
            }
          : section,
      ),
    })
    const description = await repository.findSection('description')
    if (description?.payload.kind !== 'description') {
      throw new Error('Description fixture section is missing.')
    }

    const result = await repository.saveSection(
      {
        key: 'description',
        payloadVersion: 1,
        expectedRevision: description.revision,
        payload: { ...description.payload, timeline: [] },
      },
      mutation(),
    )
    expect(result).toMatchObject({ kind: 'saved' })
    const saved = await repository.findSection('description')
    expect(saved?.assets.map((asset) => asset.role)).toEqual([
      'brother-city-image',
    ])
  })

  it('does not mistake a plain domain type named doc for a Tiptap document', async () => {
    const repository = createInMemoryEconomicProfileRepository(fixture)
    const environment = await repository.findSection('environment')
    if (environment?.payload.kind !== 'environment') {
      throw new Error('Environment fixture section is missing.')
    }
    const firstRecord = environment.payload.commercialConstruction[0]
    if (!firstRecord) {
      throw new Error('Environment fixture record is missing.')
    }
    await expect(
      repository.saveSection(
        {
          key: 'environment',
          payloadVersion: 1,
          expectedRevision: environment.revision,
          payload: {
            ...environment.payload,
            commercialConstruction: [{ ...firstRecord, type: 'doc' }],
          },
        },
        mutation(),
      ),
    ).resolves.toMatchObject({ kind: 'saved' })
    await expect(
      repository.getCategory('society', fixture.coreProjection),
    ).resolves.toBeTruthy()
  })

  it('omits a visible section whose rich-text fields render to empty HTML', async () => {
    const repository = createInMemoryEconomicProfileRepository({
      ...fixture,
      sections: fixture.sections.map((section) =>
        section.payload.kind === 'description'
          ? {
              ...section,
              payload: {
                ...section.payload,
                timeline: section.payload.timeline.map((item) => ({
                  ...item,
                  excerpt: null,
                })),
                brotherCities: [],
              },
            }
          : section,
      ),
      assets: fixture.assets.filter(
        (asset) => asset.role !== 'brother-city-image',
      ),
    })
    const description = await repository.findSection('description')
    if (description?.payload.kind !== 'description') {
      throw new Error('Description fixture section is missing.')
    }

    await expect(
      repository.saveSection(
        {
          key: 'description',
          payloadVersion: 1,
          expectedRevision: description.revision,
          payload: {
            ...description.payload,
            history: {
              type: 'doc',
              content: [{ type: 'paragraph' }],
            },
            traditions: [],
            location: null,
            regionalSignificance: null,
            timeline: [],
            brotherCities: [],
          },
        },
        mutation(),
      ),
    ).resolves.toMatchObject({ kind: 'saved' })

    const category = await repository.getCategory(
      'general',
      fixture.coreProjection,
    )
    expect(
      category?.sections.some((section) => section.key === 'description'),
    ).toBe(false)
    const summaries = await repository.listSections()
    expect(
      summaries.find((section) => section.key === 'description')?.hasContent,
    ).toBe(false)
  })

  it('rejects foreign territorial-unit references', async () => {
    const repository = createInMemoryEconomicProfileRepository(fixture)
    const workforce = await repository.findSection('workforce')
    if (workforce?.payload.kind !== 'workforce') {
      throw new Error('Workforce fixture section is missing.')
    }
    const salary = workforce.payload.meanSalariesByUnit[0]
    if (!salary) {
      throw new Error('Workforce fixture salary series is missing.')
    }

    await expect(
      repository.saveSection(
        {
          key: 'workforce',
          payloadVersion: 1,
          expectedRevision: workforce.revision,
          payload: {
            ...workforce.payload,
            meanSalariesByUnit: [
              {
                ...salary,
                territorialUnitId: '30000000-0000-4000-8000-000000009999',
              },
            ],
          },
        },
        mutation(),
      ),
    ).resolves.toEqual({ kind: 'invalid-reference' })
  })

  it('creates a missing fixed section only from revision zero', async () => {
    const sparse = createEconomicProfileTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана тестова громада Веселка',
      {
        id: '30000000-0000-4000-8000-000000000101',
        name: 'Веселка',
      },
    )
    const repository = createInMemoryEconomicProfileRepository(sparse)

    const result = await repository.saveSection(
      {
        key: 'strategy',
        payloadVersion: 1,
        expectedRevision: 0,
        payload: {
          kind: 'strategy',
          vision: null,
          values: [],
          economicActivity: null,
          documents: null,
          targets: [],
          financialSources: [],
        },
      },
      mutation(),
    )

    expect(result).toMatchObject({
      kind: 'saved',
      section: {
        key: 'strategy',
        revision: 1,
        isVisible: false,
      },
    })
  })

  it('keeps asset bindings and payload references transactional and ordered', async () => {
    const extraObjectId = '81000000-0000-4000-8000-000000000699'
    const firstObject = fixture.storedObjects[0]
    if (!firstObject) {
      throw new Error('Full fixture must contain a stored object.')
    }
    const repository = createInMemoryEconomicProfileRepository(
      {
        ...fixture,
        assets: fixture.assets.map((asset) =>
          asset.role === 'timeline-image'
            ? { ...asset, position: asset.position === 0 ? 10 : 20 }
            : asset,
        ),
        storedObjects: [
          ...fixture.storedObjects,
          {
            ...firstObject,
            id: extraObjectId,
            objectKey: `originals/${municipalityId}/economic-profile/${extraObjectId}.webp`,
          },
        ],
      },
      undefined,
      () => '81000000-0000-4000-8000-000000000599',
    )
    const description = await repository.findSection('description')
    if (description?.payload.kind !== 'description') {
      throw new Error('Description fixture section is missing.')
    }
    const timelineId = description.payload.timeline[0]?.id
    const initialAssetIds = description.payload.timeline[0]?.imageAssetIds
    const usedAssetId = initialAssetIds?.[0]
    const secondAssetId = initialAssetIds?.[1]
    if (!timelineId || !usedAssetId || !secondAssetId) {
      throw new Error('Description fixture asset references are missing.')
    }

    const attached = await repository.attachAsset(
      {
        sectionKey: 'description',
        itemKey: timelineId,
        role: 'timeline-image',
        objectId: extraObjectId,
        position: 1,
        alt: 'Ще одна тестова світлина',
        caption: null,
        expectedRevision: description.revision,
      },
      mutation(),
    )
    expect(attached).toMatchObject({
      kind: 'saved',
      revision: description.revision + 1,
    })
    if (attached.kind !== 'saved') {
      throw new Error('Timeline asset was not attached.')
    }
    const attachedId = attached.asset.id
    const afterAttach = await repository.findSection('description')
    if (afterAttach?.payload.kind !== 'description') {
      throw new Error('Description disappeared after attachment.')
    }
    expect(afterAttach.payload.timeline[0]?.imageAssetIds).toEqual([
      usedAssetId,
      attachedId,
      secondAssetId,
    ])
    expect(
      afterAttach.assets
        .filter(
          (asset) =>
            asset.itemKey === timelineId && asset.role === 'timeline-image',
        )
        .map((asset) => asset.id),
    ).toEqual(afterAttach.payload.timeline[0]?.imageAssetIds)
    expect(
      afterAttach.assets
        .filter(
          (asset) =>
            asset.itemKey === timelineId && asset.role === 'timeline-image',
        )
        .map((asset) => asset.position),
    ).toEqual([0, 1, 2])

    await expect(
      repository.attachAsset(
        {
          sectionKey: 'description',
          itemKey: timelineId,
          role: 'timeline-image',
          objectId: extraObjectId,
          position: 1_000_000,
          alt: null,
          caption: null,
          expectedRevision: description.revision + 1,
        },
        mutation(),
      ),
    ).resolves.toEqual({ kind: 'invalid-target' })

    await expect(
      repository.reorderAssets(
        {
          sectionKey: 'description',
          itemKey: '81000000-0000-4000-8000-000000000998',
          role: 'timeline-image',
          orderedAssetIds: [],
          expectedRevision: description.revision + 1,
        },
        mutation(),
      ),
    ).resolves.toEqual({ kind: 'invalid-target' })
    expect(repository.listAuditEvents()).toHaveLength(1)

    const reorderedIds = [secondAssetId, attachedId, usedAssetId]
    await expect(
      repository.reorderAssets(
        {
          sectionKey: 'description',
          itemKey: timelineId,
          role: 'timeline-image',
          orderedAssetIds: reorderedIds,
          expectedRevision: description.revision + 1,
        },
        mutation(),
      ),
    ).resolves.toMatchObject({
      kind: 'saved',
      revision: description.revision + 2,
    })
    const afterReorder = await repository.findSection('description')
    if (afterReorder?.payload.kind !== 'description') {
      throw new Error('Description disappeared after reordering.')
    }
    expect(afterReorder.payload.timeline[0]?.imageAssetIds).toEqual(
      reorderedIds,
    )
    expect(
      afterReorder.assets
        .filter(
          (asset) =>
            asset.itemKey === timelineId && asset.role === 'timeline-image',
        )
        .map((asset) => asset.id),
    ).toEqual(reorderedIds)

    await expect(
      repository.removeAsset(
        {
          sectionKey: 'description',
          id: usedAssetId,
          expectedRevision: description.revision + 2,
        },
        mutation(),
      ),
    ).resolves.toMatchObject({
      kind: 'removed',
      revision: description.revision + 3,
    })
    const afterRemove = await repository.findSection('description')
    if (afterRemove?.payload.kind !== 'description') {
      throw new Error('Description disappeared after removal.')
    }
    expect(afterRemove.payload.timeline[0]?.imageAssetIds).not.toContain(
      usedAssetId,
    )
    expect(afterRemove.assets.map((asset) => asset.id)).not.toContain(
      usedAssetId,
    )

    const publicCategory = await repository.getCategory(
      'general',
      fixture.coreProjection,
    )
    const publicDescription = publicCategory?.sections.find(
      (section) => section.key === 'description',
    )
    expect(publicDescription?.payload.timeline[0]?.imageAssetIds).toEqual(
      publicDescription?.assets.map((asset) => asset.id),
    )
    expect(repository.listAuditEvents()).toHaveLength(3)
  })

  it('replaces and removes singleton asset references in the same revision', async () => {
    const extraObjectId = '81000000-0000-4000-8000-000000000698'
    const replacementAssetId = '81000000-0000-4000-8000-000000000598'
    const documentObject = fixture.storedObjects.find(
      (object) => object.mediaType === 'application/pdf',
    )
    if (!documentObject) {
      throw new Error('Full fixture must contain a document object.')
    }
    const repository = createInMemoryEconomicProfileRepository(
      {
        ...fixture,
        storedObjects: [
          ...fixture.storedObjects,
          {
            ...documentObject,
            id: extraObjectId,
            objectKey: `originals/${municipalityId}/economic-profile/${extraObjectId}.pdf`,
          },
        ],
      },
      undefined,
      () => replacementAssetId,
    )
    const strategy = await repository.findSection('strategy')
    if (strategy?.payload.kind !== 'strategy') {
      throw new Error('Strategy fixture section is missing.')
    }
    const previousAssetId = strategy.payload.documents?.strategy
    if (!previousAssetId) {
      throw new Error('Strategy document fixture binding is missing.')
    }

    await expect(
      repository.attachAsset(
        {
          sectionKey: 'strategy',
          itemKey: 'root',
          role: 'strategy-document',
          objectId: extraObjectId,
          position: 0,
          alt: null,
          caption: 'Оновлена стратегія',
          expectedRevision: strategy.revision,
        },
        mutation(),
      ),
    ).resolves.toMatchObject({
      kind: 'saved',
      asset: { id: replacementAssetId, position: 0 },
      revision: strategy.revision + 1,
    })

    const replaced = await repository.findSection('strategy')
    if (replaced?.payload.kind !== 'strategy') {
      throw new Error('Strategy disappeared after document replacement.')
    }
    expect(replaced.payload.documents?.strategy).toBe(replacementAssetId)
    expect(replaced.assets.map((asset) => asset.id)).not.toContain(
      previousAssetId,
    )

    await expect(
      repository.removeAsset(
        {
          sectionKey: 'strategy',
          id: replacementAssetId,
          expectedRevision: strategy.revision + 1,
        },
        mutation(),
      ),
    ).resolves.toMatchObject({
      kind: 'removed',
      revision: strategy.revision + 2,
    })
    const removed = await repository.findSection('strategy')
    if (removed?.payload.kind !== 'strategy') {
      throw new Error('Strategy disappeared after document removal.')
    }
    expect(removed.payload.documents?.strategy).toBeNull()
    expect(
      removed.assets.some((asset) => asset.role === 'strategy-document'),
    ).toBe(false)
    expect(repository.listAuditEvents()).toHaveLength(2)
  })

  it('derives land totals without storing an aggregate or dividing by zero', () => {
    const land = fixture.sections.find(
      (section) => section.payload.kind === 'land-resources',
    )?.payload
    if (land?.kind !== 'land-resources') {
      throw new Error('Land Resources fixture section is missing.')
    }
    const result = calculateLandResourceAreas(land)

    expect(result.totalAreaHectares).toBe(15.25)
    expect(result.categories[0]).toMatchObject({
      effectiveAreaHectares: 15.25,
      percentage: 100,
    })
    expect(result.categories[1]).toMatchObject({
      effectiveAreaHectares: 0,
      percentage: 0,
    })

    const zeroResult = calculateLandResourceAreas({
      ...land,
      categories: land.categories.map((category) => ({
        ...category,
        fallbackAreaHectares: '0',
        groups: [],
      })),
    })
    expect(zeroResult.totalAreaHectares).toBe(0)
    expect(
      zeroResult.categories.every((category) => category.percentage === 0),
    ).toBe(true)

    const firstCategory = land.categories[0]
    const firstGroup = firstCategory?.groups[0]
    const secondGroup = firstCategory?.groups[1]
    if (!firstCategory || !firstGroup || !secondGroup) {
      throw new Error('Land fixture needs two groups for decimal testing.')
    }
    const decimalResult = calculateLandResourceAreas({
      ...land,
      categories: [
        {
          ...firstCategory,
          groups: [
            { ...firstGroup, areaHectares: '0.1' },
            { ...secondGroup, areaHectares: '0.2' },
          ],
        },
      ],
    })
    expect(decimalResult.totalAreaHectares).toBe(0.3)
  })
})
