import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import {
  createInMemoryPetitionsRepository,
  createPetitionsTestFixture,
  type PetitionsRepository,
} from '@dosvit/petitions/server'
import { describe, expect, it, vi } from 'vitest'

import {
  createRuntimePetitionDeadlineOperations,
  type PetitionDeadlineCandidate,
  type PetitionDeadlineIntentSource,
} from './petition-deadline-operations'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const intentId = '20000000-0000-4000-8000-000000000001'
const now = new Date('2026-08-31T09:00:00.000Z')

const municipality = (enabled: boolean) => ({
  id: municipalityId,
  key: 'test-hromada',
  name: 'Вигадана тестова громада',
  shortName: 'Тестова громада',
  regionName: 'Тестова область',
  timezone: 'Europe/Kyiv',
  theme: 'default',
  defaultFeatureKey: 'landing',
  logtoOrganizationId: 'org_test_hromada',
  menuEnabled: true,
  hostname: 'test-hromada.example.test',
  enabledFeatures: enabled
    ? [
        {
          key: 'petitions',
          navigationEnabled: true,
          navigationOrder: 1,
          adminNavigationEnabled: true,
          extendedNavigationEnabled: false,
          extendedNavigationOrder: null,
        },
      ]
    : [],
  databaseRoute: {
    municipalityId,
    clusterKey: 'test',
    databaseName: 'test',
    databaseRole: 'test',
  },
})

const createRuntime = (enabled: boolean) =>
  ({
    resolveReadyMunicipalityById: vi.fn(async () => municipality(enabled)),
    listReadyMunicipalities: vi.fn(async () => [municipality(enabled)]),
    withTenantDatabase: vi.fn(async (_municipality, operation) =>
      operation({} as never),
    ),
  }) as unknown as MunicipalityDatabaseRuntime

const createSource = (candidates: readonly PetitionDeadlineCandidate[]) => {
  const processed = new Set<string>()
  const source = {
    listDue: vi.fn<PetitionDeadlineIntentSource['listDue']>(async (input) => ({
      candidates: candidates.filter(
        (candidate) =>
          !processed.has(candidate.intentId) &&
          candidate.availableAt.getTime() <= input.now.getTime(),
      ),
      nextCursor: null,
    })),
    markProcessed: vi.fn<PetitionDeadlineIntentSource['markProcessed']>(
      async (input) => {
        let marked = 0
        for (const candidateIntentId of input.intentIds) {
          if (!processed.has(candidateIntentId)) {
            processed.add(candidateIntentId)
            marked += 1
          }
        }
        return marked
      },
    ),
  } satisfies PetitionDeadlineIntentSource
  return { processed, source }
}

describe('runtime Petitions deadline reconciliation', () => {
  it('completes a due collection through existing lifecycle, audit, and notification rules', async () => {
    const fixture = createPetitionsTestFixture(municipalityId)
    const repository = createInMemoryPetitionsRepository(fixture)
    const petition = await repository.findAdmin(fixture.ids.boundaryPetition)
    if (!petition) throw new Error('Boundary Petition fixture is missing.')
    const { source } = createSource([
      {
        intentId,
        petitionId: petition.id,
        expectedRevision: petition.revision,
        lifecycle: petition.lifecycle,
        availableAt: fixture.clock,
      },
    ])
    const operations = createRuntimePetitionDeadlineOperations({
      runtime: createRuntime(true),
      source,
      createRepository: () => repository,
    })

    const result = await operations.reconcileMunicipality({
      municipalityId,
      now: fixture.clock,
    })

    expect(result).toEqual({
      kind: 'reconciled',
      municipalityId,
      inspectedIntents: 1,
      transitionedPetitions: 1,
      alreadySettledPetitions: 0,
      targets: [
        {
          intentId,
          municipalityId,
          petitionId: fixture.ids.boundaryPetition,
        },
      ],
    })
    await expect(
      repository.findAdmin(fixture.ids.boundaryPetition),
    ).resolves.toMatchObject({ lifecycle: 'awaiting-response', revision: 2 })
    expect(repository.listAuditEvents()).toContainEqual(
      expect.objectContaining({
        action: 'petitions.collection-completed',
        requestId: `petition-deadline:${intentId}`,
      }),
    )
    expect(repository.listOutboxIntents().at(-1)).toMatchObject({
      kind: 'notification',
      petitionId: fixture.ids.boundaryPetition,
      templateKey: 'petition-awaiting-response',
    })
    expect(repository.snapshot().notifications.at(-1)).toMatchObject({
      petitionId: fixture.ids.boundaryPetition,
      state: 'pending',
      templateKey: 'petition-awaiting-response',
    })
    expect(JSON.stringify(result)).not.toContain('Вигадана')
    expect(JSON.stringify(result)).not.toContain('@')
  })

  it('leaves future intents and their Petitions untouched', async () => {
    const repository = {
      completeCollection: vi.fn<PetitionsRepository['completeCollection']>(),
      findAdmin: vi.fn<PetitionsRepository['findAdmin']>(),
    }
    const { source } = createSource([
      {
        intentId,
        petitionId: '30000000-0000-4000-8000-000000000001',
        expectedRevision: 1,
        lifecycle: 'collecting',
        availableAt: new Date(now.getTime() + 1),
      },
    ])
    const operations = createRuntimePetitionDeadlineOperations({
      runtime: createRuntime(true),
      source,
      createRepository: () => repository,
    })

    await expect(
      operations.reconcileMunicipality({ municipalityId, now }),
    ).resolves.toMatchObject({
      kind: 'reconciled',
      inspectedIntents: 0,
      transitionedPetitions: 0,
      targets: [],
    })
    expect(repository.completeCollection).not.toHaveBeenCalled()
  })

  it('rechecks feature enablement before opening the municipality database', async () => {
    const runtime = createRuntime(false)
    vi.spyOn(runtime, 'listReadyMunicipalities').mockResolvedValue([
      municipality(true),
    ] as never)
    const { source } = createSource([])
    const createRepository = vi.fn()
    const operations = createRuntimePetitionDeadlineOperations({
      runtime,
      source,
      createRepository,
    })

    await expect(operations.reconcileFleet({ now })).resolves.toEqual({
      municipalitiesInspected: 1,
      enabledMunicipalities: 0,
      disabledMunicipalities: 1,
      missingMunicipalities: 0,
      inspectedIntents: 0,
      transitionedPetitions: 0,
      alreadySettledPetitions: 0,
      targets: [],
    })
    expect(runtime.resolveReadyMunicipalityById).toHaveBeenCalledWith(
      municipalityId,
    )
    expect(runtime.withTenantDatabase).not.toHaveBeenCalled()
    expect(source.listDue).not.toHaveBeenCalled()
    expect(createRepository).not.toHaveBeenCalled()
  })

  it('repairs an unacknowledged settled intent without repeating side effects', async () => {
    const fixture = createPetitionsTestFixture(municipalityId)
    const repository = createInMemoryPetitionsRepository(fixture)
    const petition = await repository.findAdmin(fixture.ids.boundaryPetition)
    if (!petition) throw new Error('Boundary Petition fixture is missing.')
    const { processed, source } = createSource([
      {
        intentId,
        petitionId: petition.id,
        expectedRevision: petition.revision,
        lifecycle: petition.lifecycle,
        availableAt: fixture.clock,
      },
    ])
    const operations = createRuntimePetitionDeadlineOperations({
      runtime: createRuntime(true),
      source,
      createRepository: () => repository,
    })

    const first = await operations.reconcileMunicipality({
      municipalityId,
      now: fixture.clock,
    })
    const repair = await operations.reconcileMunicipality({
      municipalityId,
      now: fixture.clock,
    })
    const notificationCount = repository
      .listOutboxIntents()
      .filter(
        ({ petitionId, kind }) =>
          petitionId === fixture.ids.boundaryPetition &&
          kind === 'notification',
      ).length
    await expect(
      operations.markProcessed({
        targets: [...first.targets, ...repair.targets],
        processedAt: fixture.clock,
      }),
    ).resolves.toBe(1)
    const afterAcknowledgement = await operations.reconcileMunicipality({
      municipalityId,
      now: fixture.clock,
    })

    expect(first.transitionedPetitions).toBe(1)
    expect(repair).toMatchObject({
      transitionedPetitions: 0,
      alreadySettledPetitions: 1,
      targets: first.targets,
    })
    expect(notificationCount).toBe(1)
    expect(processed).toEqual(new Set([intentId]))
    expect(afterAcknowledgement.inspectedIntents).toBe(0)
  })

  it('allows concurrent repair scans to produce only one transition', async () => {
    const petitionId = '30000000-0000-4000-8000-000000000002'
    let lifecycle: 'collecting' | 'insufficient-support' = 'collecting'
    let revision = 1
    let transitionCount = 0
    const repository = {
      completeCollection: vi.fn<PetitionsRepository['completeCollection']>(
        async (_petitionId, expectedRevision) => {
          await Promise.resolve()
          if (lifecycle !== 'collecting' || expectedRevision !== revision) {
            return { kind: 'revision-conflict' }
          }
          lifecycle = 'insufficient-support'
          revision += 1
          transitionCount += 1
          return { kind: 'ok', value: {} as never }
        },
      ),
      findAdmin: vi.fn<PetitionsRepository['findAdmin']>(
        async () => ({ lifecycle, revision }) as never,
      ),
    }
    const { source } = createSource([
      {
        intentId,
        petitionId,
        expectedRevision: 1,
        lifecycle: 'collecting',
        availableAt: now,
      },
    ])
    const operations = createRuntimePetitionDeadlineOperations({
      runtime: createRuntime(true),
      source,
      createRepository: () => repository,
    })

    const results = await Promise.all([
      operations.reconcileMunicipality({ municipalityId, now }),
      operations.reconcileMunicipality({ municipalityId, now }),
    ])

    expect(transitionCount).toBe(1)
    expect(
      results.map(({ transitionedPetitions }) => transitionedPetitions),
    ).toEqual(expect.arrayContaining([0, 1]))
    expect(
      results.map(({ alreadySettledPetitions }) => alreadySettledPetitions),
    ).toEqual(expect.arrayContaining([0, 1]))
    expect(repository.completeCollection).toHaveBeenCalledTimes(2)
  })
})
