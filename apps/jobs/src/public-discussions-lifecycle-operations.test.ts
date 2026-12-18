import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { describe, expect, it, vi } from 'vitest'
import type { MunicipalityNotificationAudienceResolver } from './organization-notification-audience'
import {
  createRuntimePublicDiscussionsLifecycleOperations,
  type PublicDiscussionActLifecycleCandidate,
  type PublicDiscussionConsultationLifecycleCandidate,
  type PublicDiscussionsLifecycleIntentSource,
  selectPublicDiscussionsLifecycleRecipientActorIds,
} from './public-discussions-lifecycle-operations'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const actId = '20000000-0000-4000-8000-000000000001'
const consultationId = '30000000-0000-4000-8000-000000000001'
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

const municipality = (enabled: boolean): ReadyMunicipality => ({
  id: municipalityId,
  key: 'private-municipality-key',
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
          key: 'public-discussions',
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

const createRuntime = (enabled: () => boolean = () => true) =>
  ({
    listReadyMunicipalities: vi.fn(async () => [municipality(true)]),
    resolveReadyMunicipalityById: vi.fn(async () => municipality(enabled())),
    withTenantDatabase: vi.fn(async (_municipality, operation) =>
      operation({} as never),
    ),
  }) as unknown as MunicipalityDatabaseRuntime

const actKey = (candidate: PublicDiscussionActLifecycleCandidate): string =>
  `${candidate.actId}:${candidate.boundary}:${candidate.dueAt.toISOString()}:${candidate.revision}`
const consultationKey = (
  candidate: PublicDiscussionConsultationLifecycleCandidate,
): string =>
  `${candidate.consultationId}:${candidate.dueAt.toISOString()}:${candidate.revision}`

const createSource = (input: {
  readonly acts?: readonly PublicDiscussionActLifecycleCandidate[]
  readonly consultations?: readonly PublicDiscussionConsultationLifecycleCandidate[]
}) => {
  let acts = [...(input.acts ?? [])]
  let consultations = [...(input.consultations ?? [])]
  const processedActs = new Set<string>()
  const processedConsultations = new Set<string>()
  const source = {
    listDueActs: vi.fn<PublicDiscussionsLifecycleIntentSource['listDueActs']>(
      async ({ now }) => ({
        candidates: acts
          .filter(
            (candidate) =>
              candidate.dueAt.getTime() <= now.getTime() &&
              !processedActs.has(actKey(candidate)),
          )
          .sort(
            (left, right) =>
              left.dueAt.getTime() - right.dueAt.getTime() ||
              left.actId.localeCompare(right.actId) ||
              left.boundary.localeCompare(right.boundary) ||
              left.revision - right.revision,
          ),
        nextCursor: null,
      }),
    ),
    listDueConsultations: vi.fn<
      PublicDiscussionsLifecycleIntentSource['listDueConsultations']
    >(async ({ now }) => ({
      candidates: consultations
        .filter(
          (candidate) =>
            candidate.dueAt.getTime() <= now.getTime() &&
            !processedConsultations.has(consultationKey(candidate)),
        )
        .sort(
          (left, right) =>
            left.dueAt.getTime() - right.dueAt.getTime() ||
            left.consultationId.localeCompare(right.consultationId) ||
            left.revision - right.revision,
        ),
      nextCursor: null,
    })),
    materializeNotifications: vi.fn<
      PublicDiscussionsLifecycleIntentSource['materializeNotifications']
    >(async ({ acts: dueActs, consultations: dueConsultations }) => ({
      createdNotificationIntents: dueActs.length,
      unsupportedRecipientPolicies: dueConsultations.length,
    })),
    markActsProcessed: vi.fn<
      PublicDiscussionsLifecycleIntentSource['markActsProcessed']
    >(async ({ candidates }) => {
      let marked = 0
      for (const requested of candidates) {
        const current = acts.find(
          (candidate) =>
            candidate.actId === requested.actId &&
            candidate.boundary === requested.boundary,
        )
        if (
          current &&
          current.dueAt.getTime() === requested.dueAt.getTime() &&
          current.revision === requested.revision &&
          !processedActs.has(actKey(current))
        ) {
          processedActs.add(actKey(current))
          marked += 1
        }
      }
      return marked
    }),
    markConsultationsProcessed: vi.fn<
      PublicDiscussionsLifecycleIntentSource['markConsultationsProcessed']
    >(async ({ candidates }) => {
      let marked = 0
      for (const requested of candidates) {
        const current = consultations.find(
          (candidate) => candidate.consultationId === requested.consultationId,
        )
        if (
          current &&
          current.dueAt.getTime() === requested.dueAt.getTime() &&
          current.revision === requested.revision &&
          !processedConsultations.has(consultationKey(current))
        ) {
          processedConsultations.add(consultationKey(current))
          marked += 1
        }
      }
      return marked
    }),
  } satisfies PublicDiscussionsLifecycleIntentSource

  return {
    processedActs,
    processedConsultations,
    replaceActs: (next: readonly PublicDiscussionActLifecycleCandidate[]) => {
      acts = [...next]
    },
    replaceConsultations: (
      next: readonly PublicDiscussionConsultationLifecycleCandidate[],
    ) => {
      consultations = [...next]
    },
    source,
  }
}

describe('runtime Public Discussions lifecycle reconciliation', () => {
  it('fans opening out to active members and close to deduplicated participants plus moderators', () => {
    expect(
      selectPublicDiscussionsLifecycleRecipientActorIds({
        boundary: 'open',
        participantActorIds: ['participant_ignored'],
        audience: notificationAudience,
      }),
    ).toEqual(notificationAudience.activeMemberActorIds)
    expect(
      selectPublicDiscussionsLifecycleRecipientActorIds({
        boundary: 'close',
        participantActorIds: [moderatorActorId, 'participant_actor'],
        audience: notificationAudience,
      }),
    ).toEqual([moderatorActorId, 'participant_actor'])
  })

  it('leaves due Act lifecycle work pending when the authoritative audience is not configured', async () => {
    const fixture = createSource({
      acts: [{ actId, boundary: 'open', dueAt: boundaryAt, revision: 1 }],
    })
    const operations = createRuntimePublicDiscussionsLifecycleOperations({
      runtime: createRuntime(),
      source: fixture.source,
    })

    await expect(
      operations.reconcileMunicipality({ municipalityId, now: boundaryAt }),
    ).rejects.toThrow('Logto organization audience resolver')
    expect(fixture.source.materializeNotifications).not.toHaveBeenCalled()
    expect(fixture.processedActs).toEqual(new Set())
  })

  it('keeps consultation lifecycle search-only while its optional reminder policy is undefined', async () => {
    const fixture = createSource({
      consultations: [{ consultationId, dueAt: boundaryAt, revision: 1 }],
    })
    const operations = createRuntimePublicDiscussionsLifecycleOperations({
      runtime: createRuntime(),
      source: fixture.source,
    })

    await expect(
      operations.reconcileMunicipality({ municipalityId, now: boundaryAt }),
    ).resolves.toMatchObject({
      inspectedIntents: 1,
      createdNotificationIntents: 0,
      unsupportedRecipientPolicies: 1,
    })
    expect(fixture.source.materializeNotifications).toHaveBeenCalledWith(
      expect.objectContaining({
        audience: { activeMemberActorIds: [], moderatorActorIds: [] },
      }),
    )
  })

  it('includes exact Act and Consultation boundaries and excludes future work', async () => {
    const fixture = createSource({
      acts: [
        { actId, boundary: 'open', dueAt: boundaryAt, revision: 1 },
        {
          actId,
          boundary: 'close',
          dueAt: new Date(boundaryAt.getTime() + 1),
          revision: 2,
        },
      ],
      consultations: [{ consultationId, dueAt: boundaryAt, revision: 4 }],
    })
    const audienceResolver = createAudienceResolver()
    const operations = createRuntimePublicDiscussionsLifecycleOperations({
      runtime: createRuntime(),
      source: fixture.source,
      audienceResolver,
    })

    const result = await operations.reconcileMunicipality({
      municipalityId,
      now: boundaryAt,
    })

    expect(result).toEqual({
      kind: 'reconciled',
      municipalityId,
      inspectedIntents: 2,
      createdNotificationIntents: 1,
      unsupportedRecipientPolicies: 1,
      targets: [
        {
          municipalityId,
          kind: 'act',
          recordId: actId,
          boundary: 'open',
          dueAt: boundaryAt.toISOString(),
          revision: 1,
        },
        {
          municipalityId,
          kind: 'consultation',
          recordId: consultationId,
          boundary: 'start',
          dueAt: boundaryAt.toISOString(),
          revision: 4,
        },
      ],
    })
    expect(JSON.stringify(result)).not.toContain('Private')
    expect(JSON.stringify(result)).not.toContain('organization')
    expect(fixture.source.materializeNotifications).toHaveBeenCalledWith(
      expect.objectContaining({
        acts: [{ actId, boundary: 'open', dueAt: boundaryAt, revision: 1 }],
        consultations: [{ consultationId, dueAt: boundaryAt, revision: 4 }],
        audience: notificationAudience,
      }),
    )
    expect(audienceResolver.resolve).toHaveBeenCalledWith(
      expect.objectContaining({
        municipality: expect.objectContaining({ id: municipalityId }),
        observedAt: boundaryAt,
      }),
    )
  })

  it('re-resolves feature access before scanning and before acknowledging', async () => {
    let enabled = false
    const runtime = createRuntime(() => enabled)
    const fixture = createSource({
      acts: [{ actId, boundary: 'open', dueAt: boundaryAt, revision: 1 }],
    })
    const operations = createRuntimePublicDiscussionsLifecycleOperations({
      runtime,
      source: fixture.source,
      audienceResolver: createAudienceResolver(),
    })

    await expect(
      operations.reconcileFleet({ now: boundaryAt }),
    ).resolves.toMatchObject({
      enabledMunicipalities: 0,
      disabledMunicipalities: 1,
      targets: [],
    })
    expect(runtime.withTenantDatabase).not.toHaveBeenCalled()

    enabled = true
    const scan = await operations.reconcileMunicipality({
      municipalityId,
      now: boundaryAt,
    })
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
    expect(fixture.source.markActsProcessed).not.toHaveBeenCalled()
  })

  it('CAS-acknowledges each intent kind and does not consume rescheduled work', async () => {
    const fixture = createSource({
      acts: [{ actId, boundary: 'close', dueAt: boundaryAt, revision: 1 }],
      consultations: [{ consultationId, dueAt: boundaryAt, revision: 1 }],
    })
    const operations = createRuntimePublicDiscussionsLifecycleOperations({
      runtime: createRuntime(),
      source: fixture.source,
      audienceResolver: createAudienceResolver(),
    })
    const scan = await operations.reconcileMunicipality({
      municipalityId,
      now: boundaryAt,
    })
    fixture.replaceConsultations([
      {
        consultationId,
        dueAt: boundaryAt,
        revision: 2,
      },
    ])

    await expect(
      operations.acknowledge({
        targets: scan.targets,
        processedAt: boundaryAt,
      }),
    ).resolves.toEqual({
      requestedIntents: 2,
      acknowledgedIntents: 1,
      skippedIntents: 0,
      skippedMunicipalities: 0,
      staleIntents: 1,
    })
    expect(fixture.processedActs.size).toBe(1)
    expect(fixture.processedConsultations.size).toBe(0)

    await expect(
      operations.acknowledge({
        targets: scan.targets,
        processedAt: boundaryAt,
      }),
    ).resolves.toMatchObject({ acknowledgedIntents: 0, staleIntents: 2 })
  })
})
