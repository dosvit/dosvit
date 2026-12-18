import type { BroadcastVideoCreateInput } from '@dosvit/contracts/broadcasts'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { broadcastsFeatureDefinition } from '../definition'
import type {
  BroadcastsSearchPublisher,
  BroadcastsServerContext,
} from './context'
import { createInMemoryBroadcastsRepository } from './in-memory-repository'
import type { InMemoryBroadcastsRepository } from './repository'
import { broadcastsRouter } from './router'
import { createBroadcastsTestFixture } from './test-fixture'

const now = new Date('2026-01-20T12:00:00.000Z')
const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createBroadcastsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const pairedSession = fixture.references.sessions.find(
  (session) => session.convocation,
)
const pairedConvocation = pairedSession?.convocation

if (!pairedSession || !pairedConvocation) {
  throw new Error('Paired governance fixture is missing.')
}

const draft: BroadcastVideoCreateInput = {
  kind: 'board_meeting',
  title: 'Нова тестова трансляція',
  description: 'Вигаданий запис для адміністративного сценарію.',
  durationLabel: '25 хв',
  youtubeSource: 'https://youtu.be/NewBoard01A?t=30',
  eventAt: '2026-02-01T09:00:00.000Z',
  sessionId: pairedSession.id,
  convocationId: pairedConvocation.id,
}

const actorWith = (scopes: readonly string[]) => ({
  actorId: '00000000-0000-4000-8000-000000000003',
  displayName: 'Вигадана адміністраторка',
  subject: 'user_test_hromada',
  organizationId,
  scopes,
})

let context: BroadcastsServerContext
let repository: InMemoryBroadcastsRepository

beforeEach(() => {
  repository = createInMemoryBroadcastsRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [broadcastsFeatureDefinition.key],
    },
    requestId: 'request_broadcasts_test',
    now,
    broadcastsRepository: repository,
  }
})

describe('Broadcasts router', () => {
  it('uses published state as the complete public predicate', async () => {
    const result = await call(
      broadcastsRouter.list,
      {
        kind: 'board_meeting',
        page: 1,
        pageSize: 20,
        sessionIds: [],
        convocationIds: [],
      },
      { context },
    )

    expect(result.total).toBe(2)
    expect(result.items.map((video) => video.eventAt)).toEqual([
      '2099-01-15T11:00:00.000Z',
      '2025-12-18T09:00:00.000Z',
    ])
    await expect(
      call(
        broadcastsRouter.get,
        { id: result.items[0]?.id ?? '' },
        { context },
      ),
    ).resolves.toMatchObject({ eventAt: '2099-01-15T11:00:00.000Z' })

    for (const hidden of fixture.videos.filter(
      (video) => video.state !== 'published',
    )) {
      await expect(
        call(broadcastsRouter.get, { id: hidden.id }, { context }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
    }
  })

  it('derives public facets only from published board meetings', async () => {
    const boardFacets = await call(
      broadcastsRouter.facets,
      { kind: 'board_meeting' },
      { context },
    )
    expect(boardFacets.sessions.map((session) => session.id)).toEqual([
      '61000000-0000-4000-8000-000000000061',
      '61000000-0000-4000-8000-000000000062',
    ])

    await expect(
      call(broadcastsRouter.facets, { kind: 'surveillance' }, { context }),
    ).resolves.toEqual({ convocations: [], sessions: [] })
  })

  it('keeps text search separate from stable governance filters', async () => {
    const textResult = await call(
      broadcastsRouter.list,
      {
        kind: 'board_meeting',
        page: 1,
        pageSize: 20,
        search: 'I тестове скликання',
        sessionIds: [],
        convocationIds: [],
      },
      { context },
    )
    expect(textResult.total).toBe(0)

    const filtered = await call(
      broadcastsRouter.list,
      {
        kind: 'board_meeting',
        page: 1,
        pageSize: 20,
        sessionIds: [pairedSession.id],
        convocationIds: [pairedConvocation.id],
      },
      { context },
    )
    expect(filtered.items).toHaveLength(1)
    expect(filtered.items[0]?.session?.id).toBe(pairedSession.id)
  })

  it('normalizes a YouTube URL, creates a private draft, and audits it', async () => {
    context = {
      ...context,
      actor: actorWith([broadcastsFeatureDefinition.permissions.write]),
    }
    const created = await call(broadcastsRouter.admin.create, draft, {
      context,
    })

    expect(created).toMatchObject({
      state: 'draft',
      youtubeVideoId: 'NewBoard01A',
      youtubeWatchUrl: 'https://www.youtube.com/watch?v=NewBoard01A',
    })
    await expect(
      call(broadcastsRouter.get, { id: created.id }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(repository.listAuditEvents()).toMatchObject([
      {
        actor: {
          municipalityId,
          organizationId,
        },
        requestId: context.requestId,
        action: 'broadcasts.video.created',
        target: { id: created.id },
      },
    ])
  })

  it('allows an explicitly published record to be edited in place', async () => {
    const published = fixture.videos.find(
      (video) => video.kind === 'board_meeting' && video.state === 'published',
    )
    if (!published) {
      throw new Error('Published board fixture is missing.')
    }
    context = {
      ...context,
      actor: actorWith([broadcastsFeatureDefinition.permissions.write]),
    }

    const updated = await call(
      broadcastsRouter.admin.update,
      {
        id: published.id,
        kind: published.kind,
        title: 'Відредагований опублікований запис',
        description: published.description,
        durationLabel: published.durationLabel,
        youtubeSource: published.youtubeVideoId,
        eventAt: published.eventAt,
        sessionId: published.session?.id ?? null,
        convocationId: published.convocation?.id ?? null,
        coverObjectId: published.cover?.id ?? null,
        expectedUpdatedAt: published.updatedAt,
      },
      { context },
    )

    expect(updated).toMatchObject({
      state: 'published',
      title: 'Відредагований опублікований запис',
    })
    await expect(
      call(broadcastsRouter.get, { id: published.id }, { context }),
    ).resolves.toMatchObject({
      title: 'Відредагований опублікований запис',
    })
  })

  it('reports a stale admin edit as a conflict without auditing it', async () => {
    const published = fixture.videos.find(
      (video) => video.kind === 'board_meeting' && video.state === 'published',
    )
    if (!published) {
      throw new Error('Published board fixture is missing.')
    }
    context = {
      ...context,
      actor: actorWith([broadcastsFeatureDefinition.permissions.write]),
    }

    await expect(
      call(
        broadcastsRouter.admin.update,
        {
          id: published.id,
          kind: published.kind,
          title: published.title,
          description: published.description,
          durationLabel: published.durationLabel,
          youtubeSource: published.youtubeVideoId,
          eventAt: published.eventAt,
          sessionId: published.session?.id ?? null,
          convocationId: published.convocation?.id ?? null,
          coverObjectId: published.cover?.id ?? null,
          expectedUpdatedAt: '2025-01-01T00:00:00.000Z',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('rejects a mismatched governance selection before audit', async () => {
    context = {
      ...context,
      actor: actorWith([broadcastsFeatureDefinition.permissions.write]),
    }
    await expect(
      call(
        broadcastsRouter.admin.create,
        { ...draft, convocationId: null },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('rejects an unavailable cover before audit', async () => {
    context = {
      ...context,
      actor: actorWith([broadcastsFeatureDefinition.permissions.write]),
    }

    await expect(
      call(
        broadcastsRouter.admin.create,
        {
          ...draft,
          coverObjectId: '81000000-0000-4000-8000-000000000099',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('enforces explicit lifecycle transitions and archived-only removal', async () => {
    context = {
      ...context,
      actor: actorWith([
        broadcastsFeatureDefinition.permissions.write,
        broadcastsFeatureDefinition.permissions.publish,
      ]),
    }
    const created = await call(broadcastsRouter.admin.create, draft, {
      context,
    })
    const published = await call(
      broadcastsRouter.admin.publish,
      { id: created.id },
      { context },
    )
    expect(published.state).toBe('published')

    await expect(
      call(broadcastsRouter.admin.remove, { id: created.id }, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })

    const archived = await call(
      broadcastsRouter.admin.archive,
      { id: created.id },
      { context },
    )
    expect(archived).toMatchObject({
      state: 'archived',
      archivedAt: now.toISOString(),
    })
    await expect(
      call(broadcastsRouter.admin.remove, { id: created.id }, { context }),
    ).resolves.toEqual({ id: created.id })
  })

  it('requests search repair only after successful video mutations', async () => {
    const requestVideoProjection = vi.fn<
      BroadcastsSearchPublisher['requestVideoProjection']
    >(async () => undefined)
    context = {
      ...context,
      actor: actorWith([
        broadcastsFeatureDefinition.permissions.write,
        broadcastsFeatureDefinition.permissions.publish,
      ]),
      broadcastsSearchPublisher: { requestVideoProjection },
    }

    const created = await call(broadcastsRouter.admin.create, draft, {
      context,
    })
    await call(broadcastsRouter.admin.publish, { id: created.id }, { context })
    await expect(
      call(broadcastsRouter.admin.publish, { id: created.id }, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await call(broadcastsRouter.admin.archive, { id: created.id }, { context })
    await call(broadcastsRouter.admin.remove, { id: created.id }, { context })

    expect(requestVideoProjection).toHaveBeenCalledTimes(4)
    expect(
      requestVideoProjection.mock.calls.map(([mutation]) => mutation),
    ).toEqual([
      {
        municipalityId,
        requestId: context.requestId,
        action: 'create',
        targetId: created.id,
      },
      {
        municipalityId,
        requestId: context.requestId,
        action: 'publish',
        targetId: created.id,
      },
      {
        municipalityId,
        requestId: context.requestId,
        action: 'archive',
        targetId: created.id,
      },
      {
        municipalityId,
        requestId: context.requestId,
        action: 'remove',
        targetId: created.id,
      },
    ])
  })

  it('sanitizes About rich text and audits no body content', async () => {
    context = {
      ...context,
      actor: actorWith([broadcastsFeatureDefinition.permissions.write]),
    }
    const about = await call(
      broadcastsRouter.admin.updateAbout,
      {
        sections: [
          {
            kind: 'board_meeting',
            body: {
              type: 'doc',
              content: [{ type: 'paragraph' }],
            },
          },
          {
            kind: 'surveillance',
            body: {
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: '<script>test</script>' }],
                },
              ],
            },
          },
        ],
      },
      { context },
    )

    expect(about[1]?.bodyHtml).toBe('<p>&lt;script&gt;test&lt;/script&gt;</p>')
    expect(JSON.stringify(repository.listAuditEvents())).not.toContain('script')
  })

  it('requires the current municipality organization and feature enablement', async () => {
    await expect(
      call(broadcastsRouter.admin.list, { page: 1, pageSize: 20 }, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: {
        ...actorWith([broadcastsFeatureDefinition.permissions.read]),
        organizationId: 'org_other_hromada',
      },
    }
    await expect(
      call(broadcastsRouter.admin.list, { page: 1, pageSize: 20 }, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(
        broadcastsRouter.list,
        {
          kind: 'board_meeting',
          page: 1,
          pageSize: 20,
          sessionIds: [],
          convocationIds: [],
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })
})
