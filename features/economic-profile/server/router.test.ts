import { call } from '@orpc/server'
import { describe, expect, it } from 'vitest'

import { economicProfileFeatureDefinition } from '../definition'
import type { EconomicProfileServerContext } from './context'
import { createInMemoryEconomicProfileRepository } from './in-memory-repository'
import { economicProfileRouter } from './router'
import { createEconomicProfileTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createEconomicProfileTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  {
    id: '30000000-0000-4000-8000-000000000001',
    name: 'місто Вигадане',
  },
)

const createContext = (
  scopes: readonly string[] | null,
  enabledFeatureKeys: readonly string[] = [
    economicProfileFeatureDefinition.key,
  ],
): EconomicProfileServerContext => ({
  actor: scopes
    ? {
        actorId: '00000000-0000-4000-8000-000000000003',
        displayName: 'Вигадана адміністраторка',
        subject: 'economic-profile-router-test',
        organizationId: 'org_test_hromada',
        scopes,
      }
    : null,
  municipality: {
    id: municipalityId,
    organizationId: 'org_test_hromada',
    enabledFeatureKeys,
  },
  coreProjection: fixture.coreProjection,
  requestId: 'economic-profile-router-test',
  now: new Date('2026-02-01T12:00:00.000Z'),
  economicProfileRepository: createInMemoryEconomicProfileRepository(fixture),
})

describe('Economic Profile router', () => {
  it('returns one coherent public category with Core projection', async () => {
    const result = await call(
      economicProfileRouter.getCategory,
      { category: 'general' },
      { context: createContext(null) },
    )

    expect(result.path).toBe('/economic-profile/general')
    expect(result.core.municipality.id).toBe(municipalityId)
    expect(result.sections.map((section) => section.key)).toEqual([
      'general',
      'description',
      'strategy',
    ])
    expect(
      result.sections.find((section) => section.key === 'description')?.payload,
    ).not.toHaveProperty('brotherCities')
  })

  it('enforces read, write, and publish as separate admin scopes', async () => {
    const readContext = createContext([
      economicProfileFeatureDefinition.permissions.read,
    ])
    await expect(
      call(
        economicProfileRouter.admin.listSections,
        {},
        {
          context: readContext,
        },
      ),
    ).resolves.toHaveLength(12)

    const writeContext = createContext([
      economicProfileFeatureDefinition.permissions.write,
    ])
    const general =
      await writeContext.economicProfileRepository.findSection('general')
    if (general?.payload.kind !== 'general') {
      throw new Error('General fixture section is missing.')
    }
    await expect(
      call(
        economicProfileRouter.admin.saveSection,
        {
          key: 'general',
          payloadVersion: 1,
          expectedRevision: general.revision,
          payload: { ...general.payload, legalEntitiesCount: 0 },
        },
        { context: writeContext },
      ),
    ).resolves.toMatchObject({ revision: general.revision + 1 })
    await expect(
      call(
        economicProfileRouter.admin.setSectionVisibility,
        {
          key: 'general',
          isVisible: false,
          expectedRevision: general.revision + 1,
        },
        { context: writeContext },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const publishContext = createContext([
      economicProfileFeatureDefinition.permissions.publish,
    ])
    await expect(
      call(
        economicProfileRouter.admin.setSectionVisibility,
        {
          key: 'general',
          isVisible: false,
          expectedRevision: general.revision,
        },
        { context: publishContext },
      ),
    ).resolves.toMatchObject({ isVisible: false })
  })

  it('maps stale revisions to the standard conflict error', async () => {
    const context = createContext([
      economicProfileFeatureDefinition.permissions.write,
    ])
    const general =
      await context.economicProfileRepository.findSection('general')
    if (general?.payload.kind !== 'general') {
      throw new Error('General fixture section is missing.')
    }

    await expect(
      call(
        economicProfileRouter.admin.saveSection,
        {
          key: 'general',
          payloadVersion: 1,
          expectedRevision: 0,
          payload: general.payload,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('preserves typed version and reference errors at the API boundary', async () => {
    const context = createContext([
      economicProfileFeatureDefinition.permissions.write,
    ])
    const general =
      await context.economicProfileRepository.findSection('general')
    const workforce =
      await context.economicProfileRepository.findSection('workforce')
    if (
      general?.payload.kind !== 'general' ||
      workforce?.payload.kind !== 'workforce' ||
      !workforce.payload.meanSalariesByUnit[0]
    ) {
      throw new Error('Typed-error fixture sections are missing.')
    }

    await expect(
      call(
        economicProfileRouter.admin.saveSection,
        {
          key: 'general',
          payloadVersion: 2,
          expectedRevision: general.revision,
          payload: general.payload,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_VERSION' })

    await expect(
      call(
        economicProfileRouter.admin.saveSection,
        {
          key: 'workforce',
          payloadVersion: 1,
          expectedRevision: workforce.revision,
          payload: {
            ...workforce.payload,
            meanSalariesByUnit: [
              {
                ...workforce.payload.meanSalariesByUnit[0],
                territorialUnitId: '30000000-0000-4000-8000-000000009999',
              },
            ],
          },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_REFERENCE' })
  })

  it('requires authentication and a matching municipality organization', async () => {
    await expect(
      call(
        economicProfileRouter.admin.listSections,
        {},
        {
          context: createContext(null),
        },
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    const context = createContext([
      economicProfileFeatureDefinition.permissions.read,
    ])
    if (!context.actor) {
      throw new Error('Scoped Economic Profile context must include an actor.')
    }
    const mismatched: EconomicProfileServerContext = {
      ...context,
      actor: { ...context.actor, organizationId: 'org_other_hromada' },
    }
    await expect(
      call(
        economicProfileRouter.admin.listSections,
        {},
        {
          context: mismatched,
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('hides public and admin procedures while feature data is disabled', async () => {
    await expect(
      call(
        economicProfileRouter.getCategory,
        { category: 'general' },
        { context: createContext(null, []) },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(
        economicProfileRouter.admin.listSections,
        {},
        {
          context: createContext(
            [economicProfileFeatureDefinition.permissions.read],
            [],
          ),
        },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})
