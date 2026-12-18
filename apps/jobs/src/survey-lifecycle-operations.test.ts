import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { describe, expect, it, vi } from 'vitest'
import type { MunicipalityNotificationAudienceResolver } from './organization-notification-audience'
import {
  createRuntimeSurveyLifecycleOperations,
  type SurveyLifecycleCandidate,
  type SurveyLifecycleIntentSource,
  selectSurveyLifecycleRecipientActorIds,
} from './survey-lifecycle-operations'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000002'
const surveyId = '20000000-0000-4000-8000-000000000001'
const secondSurveyId = '20000000-0000-4000-8000-000000000002'
const boundaryAt = new Date('2026-08-01T10:00:00.000Z')
const moderatorActorId = '40000000-0000-4000-8000-000000000002'
const notificationAudience = {
  activeMemberActorIds: ['40000000-0000-4000-8000-000000000001'],
  moderatorActorIds: [moderatorActorId],
}

const createAudienceResolver = () =>
  ({
    resolve: vi.fn(async () => notificationAudience),
  }) satisfies MunicipalityNotificationAudienceResolver

const municipality = (id: string, enabled: boolean): ReadyMunicipality => ({
  id,
  key: `municipality-${id.at(-1)}`,
  name: 'Private municipality name',
  shortName: 'Private short name',
  regionName: 'Private region',
  timezone: 'Europe/Kyiv',
  theme: 'default',
  defaultFeatureKey: 'landing',
  logtoOrganizationId: 'private-organization-id',
  menuEnabled: true,
  hostname: 'private.example.test',
  branding: {
    metaTitle: null,
    metaDescription: null,
    logoObjectId: null,
    shareImageObjectId: null,
  },
  enabledFeatures: enabled
    ? [
        {
          key: 'survey',
          navigationEnabled: true,
          navigationOrder: 1,
          adminNavigationEnabled: true,
          extendedNavigationEnabled: false,
          extendedNavigationOrder: null,
        },
      ]
    : [],
  databaseRoute: {
    municipalityId: id,
    clusterKey: 'test',
    databaseName: 'test',
    databaseRole: 'test',
  },
})

const createRuntime = (input?: {
  readonly listed?: readonly ReadyMunicipality[]
  readonly resolve?: (id: string) => ReadyMunicipality | null
}) =>
  ({
    listReadyMunicipalities: vi.fn(
      async () => input?.listed ?? [municipality(municipalityId, true)],
    ),
    resolveReadyMunicipalityById: vi.fn(async (id: string) =>
      input?.resolve
        ? input.resolve(id)
        : id === municipalityId
          ? municipality(id, true)
          : null,
    ),
    withTenantDatabase: vi.fn(async (_municipality, operation) =>
      operation({} as never),
    ),
  }) as unknown as MunicipalityDatabaseRuntime

const candidateKey = (candidate: SurveyLifecycleCandidate): string =>
  `${candidate.surveyId}:${candidate.boundary}:${candidate.dueAt.toISOString()}:${candidate.revision}`

const createSource = (initial: readonly SurveyLifecycleCandidate[]) => {
  let candidates = [...initial]
  const processed = new Set<string>()
  const source = {
    listDue: vi.fn<SurveyLifecycleIntentSource['listDue']>(async (input) => {
      const due = candidates
        .filter(
          (candidate) =>
            candidate.dueAt.getTime() <= input.now.getTime() &&
            !processed.has(candidateKey(candidate)),
        )
        .sort(
          (left, right) =>
            left.dueAt.getTime() - right.dueAt.getTime() ||
            left.surveyId.localeCompare(right.surveyId) ||
            left.boundary.localeCompare(right.boundary) ||
            left.revision - right.revision,
        )
      return { candidates: due, nextCursor: null }
    }),
    materializeNotifications: vi.fn<
      SurveyLifecycleIntentSource['materializeNotifications']
    >(async ({ candidates: due }) => ({
      createdNotificationIntents: due.length,
      unsupportedRecipientPolicies: 0,
    })),
    markProcessed: vi.fn<SurveyLifecycleIntentSource['markProcessed']>(
      async (input) => {
        let marked = 0
        for (const requested of input.candidates) {
          const current = candidates.find(
            (candidate) =>
              candidate.surveyId === requested.surveyId &&
              candidate.boundary === requested.boundary,
          )
          if (
            current &&
            current.dueAt.getTime() === requested.dueAt.getTime() &&
            current.revision === requested.revision &&
            !processed.has(candidateKey(current))
          ) {
            processed.add(candidateKey(current))
            marked += 1
          }
        }
        return marked
      },
    ),
  } satisfies SurveyLifecycleIntentSource
  return {
    processed,
    replace: (next: readonly SurveyLifecycleCandidate[]) => {
      candidates = [...next]
    },
    source,
  }
}

describe('runtime Survey lifecycle reconciliation', () => {
  it('fans opening out to active members and finish to deduplicated participants plus moderators', () => {
    expect(
      selectSurveyLifecycleRecipientActorIds({
        boundary: 'start',
        participantActorIds: ['participant_ignored'],
        audience: notificationAudience,
      }),
    ).toEqual(notificationAudience.activeMemberActorIds)
    expect(
      selectSurveyLifecycleRecipientActorIds({
        boundary: 'finish',
        participantActorIds: [moderatorActorId, 'participant_actor'],
        audience: notificationAudience,
      }),
    ).toEqual([moderatorActorId, 'participant_actor'])
  })

  it('leaves due lifecycle work pending when the authoritative audience is not configured', async () => {
    const fixture = createSource([
      { surveyId, boundary: 'start', dueAt: boundaryAt, revision: 1 },
    ])
    const operations = createRuntimeSurveyLifecycleOperations({
      runtime: createRuntime(),
      source: fixture.source,
    })

    await expect(
      operations.reconcileMunicipality({ municipalityId, now: boundaryAt }),
    ).rejects.toThrow('Logto organization audience resolver')
    expect(fixture.source.materializeNotifications).not.toHaveBeenCalled()
    expect(fixture.processed).toEqual(new Set())
  })

  it('includes the exact boundary, excludes future work, and emits privacy-safe targets', async () => {
    const { source } = createSource([
      {
        surveyId: secondSurveyId,
        boundary: 'finish',
        dueAt: boundaryAt,
        revision: 3,
      },
      {
        surveyId,
        boundary: 'start',
        dueAt: new Date(boundaryAt.getTime() + 1),
        revision: 1,
      },
    ])
    const audienceResolver = createAudienceResolver()
    const operations = createRuntimeSurveyLifecycleOperations({
      runtime: createRuntime(),
      source,
      audienceResolver,
    })

    const result = await operations.reconcileMunicipality({
      municipalityId,
      now: boundaryAt,
    })

    expect(result).toEqual({
      kind: 'reconciled',
      municipalityId,
      inspectedIntents: 1,
      createdNotificationIntents: 1,
      unsupportedRecipientPolicies: 0,
      targets: [
        {
          municipalityId,
          recordId: secondSurveyId,
          boundary: 'finish',
          dueAt: boundaryAt.toISOString(),
          revision: 3,
        },
      ],
    })
    expect(source.listDue).toHaveBeenCalledWith(
      expect.objectContaining({ now: boundaryAt, limit: 200 }),
    )
    expect(source.materializeNotifications).toHaveBeenCalledWith(
      expect.objectContaining({
        candidates: [
          {
            surveyId: secondSurveyId,
            boundary: 'finish',
            dueAt: boundaryAt,
            revision: 3,
          },
        ],
        audience: notificationAudience,
      }),
    )
    expect(audienceResolver.resolve).toHaveBeenCalledWith(
      expect.objectContaining({
        municipality: expect.objectContaining({ id: municipalityId }),
        observedAt: boundaryAt,
      }),
    )
    expect(JSON.stringify(result)).not.toContain('Private')
    expect(JSON.stringify(result)).not.toContain('organization')
    expect(JSON.stringify(result)).not.toContain('hostname')
  })

  it('sorts the fleet snapshot and re-resolves feature access before tenant reads', async () => {
    const listed = [
      municipality(secondMunicipalityId, true),
      municipality(municipalityId, true),
    ]
    const runtime = createRuntime({
      listed,
      resolve: (id) =>
        id === municipalityId
          ? municipality(id, true)
          : municipality(id, false),
    })
    const { source } = createSource([])
    const operations = createRuntimeSurveyLifecycleOperations({
      runtime,
      source,
      audienceResolver: createAudienceResolver(),
    })

    await expect(
      operations.reconcileFleet({ now: boundaryAt }),
    ).resolves.toEqual({
      municipalitiesInspected: 2,
      enabledMunicipalities: 1,
      disabledMunicipalities: 1,
      missingMunicipalities: 0,
      inspectedIntents: 0,
      createdNotificationIntents: 0,
      unsupportedRecipientPolicies: 0,
      targets: [],
    })
    expect(runtime.resolveReadyMunicipalityById).toHaveBeenNthCalledWith(
      1,
      municipalityId,
    )
    expect(runtime.resolveReadyMunicipalityById).toHaveBeenNthCalledWith(
      2,
      secondMunicipalityId,
    )
    expect(runtime.withTenantDatabase).toHaveBeenCalledTimes(1)
    expect(source.listDue).toHaveBeenCalledTimes(1)
    expect(source.materializeNotifications).toHaveBeenCalledTimes(1)
  })

  it('CAS-acknowledges the same due timestamp and reports stale or disabled work', async () => {
    let enabled = true
    const runtime = createRuntime({
      resolve: (id) =>
        id === municipalityId ? municipality(id, enabled) : null,
    })
    const initial = {
      surveyId,
      boundary: 'start' as const,
      dueAt: boundaryAt,
      revision: 1,
    }
    const fixture = createSource([initial])
    const operations = createRuntimeSurveyLifecycleOperations({
      runtime,
      source: fixture.source,
      audienceResolver: createAudienceResolver(),
    })
    const scan = await operations.reconcileMunicipality({
      municipalityId,
      now: boundaryAt,
    })

    fixture.replace([{ ...initial, revision: 2 }])
    await expect(
      operations.acknowledge({
        targets: scan.targets,
        processedAt: boundaryAt,
      }),
    ).resolves.toEqual({
      requestedIntents: 1,
      acknowledgedIntents: 0,
      skippedIntents: 0,
      skippedMunicipalities: 0,
      staleIntents: 1,
    })

    fixture.replace([initial])
    enabled = false
    await expect(
      operations.acknowledge({
        targets: scan.targets,
        processedAt: boundaryAt,
      }),
    ).resolves.toEqual({
      requestedIntents: 1,
      acknowledgedIntents: 0,
      skippedIntents: 1,
      skippedMunicipalities: 1,
      staleIntents: 0,
    })
    expect(fixture.processed).toEqual(new Set())
  })

  it('makes replay acknowledgement idempotent', async () => {
    const fixture = createSource([
      { surveyId, boundary: 'finish', dueAt: boundaryAt, revision: 1 },
    ])
    const operations = createRuntimeSurveyLifecycleOperations({
      runtime: createRuntime(),
      source: fixture.source,
      audienceResolver: createAudienceResolver(),
    })
    const scan = await operations.reconcileMunicipality({
      municipalityId,
      now: boundaryAt,
    })

    const first = await operations.acknowledge({
      targets: scan.targets,
      processedAt: boundaryAt,
    })
    const replay = await operations.acknowledge({
      targets: scan.targets,
      processedAt: boundaryAt,
    })

    expect(first.acknowledgedIntents).toBe(1)
    expect(replay).toMatchObject({ acknowledgedIntents: 0, staleIntents: 1 })
  })
})
