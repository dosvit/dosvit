import { describe, expect, it } from 'vitest'

import { createInMemoryBroadcastsRepository } from './in-memory-repository'
import type {
  BroadcastsMutation,
  PreparedBroadcastVideoWrite,
} from './repository'
import { createBroadcastsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createBroadcastsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const mutation: BroadcastsMutation = {
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    municipalityId,
    subject: 'user_test_hromada',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'request_broadcasts_repository_test',
  occurredAt: new Date('2026-01-20T12:00:00.000Z'),
}
const input: PreparedBroadcastVideoWrite = {
  kind: 'board_meeting',
  title: 'Перевірка транзакційного аудиту',
  description: null,
  durationLabel: null,
  youtubeVideoId: 'AuditTst01A',
  eventAt: '2026-01-20T12:00:00.000Z',
  sessionId: null,
  convocationId: null,
  coverObjectId: null,
}

describe('in-memory Broadcasts repository', () => {
  it('does not mutate data when audit append fails', async () => {
    const repository = createInMemoryBroadcastsRepository(fixture, async () => {
      throw new Error('audit unavailable')
    })

    await expect(repository.create(input, mutation)).rejects.toThrow(
      'audit unavailable',
    )
    await expect(
      repository.listAdmin({ page: 1, pageSize: 100 }),
    ).resolves.toMatchObject({ total: fixture.videos.length })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('validates the session and convocation pair at the write boundary', async () => {
    const repository = createInMemoryBroadcastsRepository(fixture)
    const session = fixture.references.sessions.find((item) => item.convocation)
    if (!session) {
      throw new Error('Paired fixture session is missing.')
    }

    await expect(
      repository.create(
        {
          ...input,
          sessionId: session.id,
          convocationId: null,
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'governance-mismatch' })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('selects a ready municipality-owned Broadcast image and audits its identity', async () => {
    const repository = createInMemoryBroadcastsRepository(fixture)
    const cover = fixture.storedObjects[0]
    if (!cover) {
      throw new Error('Broadcast cover fixture is missing.')
    }

    const result = await repository.create(
      { ...input, coverObjectId: cover.id },
      mutation,
    )

    expect(result).toMatchObject({
      kind: 'saved',
      video: { cover: { id: cover.id, imageUrl: cover.imageUrl } },
    })
    expect(repository.listAuditEvents()).toMatchObject([
      {
        details: {
          previousCoverObjectId: null,
          coverObjectId: cover.id,
        },
      },
    ])
  })

  it.each([
    ['pending state', { state: 'pending' }],
    ['another feature', { ownerFeature: 'news' }],
    [
      'another municipality',
      { municipalityId: '00000000-0000-4000-8000-000000000101' },
    ],
    ['a non-image MIME type', { mediaType: 'application/pdf' }],
  ] as const)('rejects a cover in %s', async (_label, override) => {
    const cover = fixture.storedObjects[0]
    if (!cover) {
      throw new Error('Broadcast cover fixture is missing.')
    }
    const repository = createInMemoryBroadcastsRepository({
      ...fixture,
      storedObjects: [{ ...cover, ...override }],
    })

    await expect(
      repository.create({ ...input, coverObjectId: cover.id }, mutation),
    ).resolves.toEqual({ kind: 'object-not-ready' })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('rejects stale edits without mutating or auditing the record', async () => {
    const repository = createInMemoryBroadcastsRepository(fixture)
    const current = fixture.videos[0]
    if (!current) {
      throw new Error('Broadcast fixture is missing.')
    }

    await expect(
      repository.update(
        current.id,
        {
          ...input,
          kind: current.kind,
          expectedUpdatedAt: '2025-01-01T00:00:00.000Z',
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'revision-conflict' })
    await expect(repository.findAdmin(current.id)).resolves.toEqual(current)
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('uses the mutation timestamp when About sections are first persisted', async () => {
    const repository = createInMemoryBroadcastsRepository()
    const body = {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    } as const

    await expect(
      repository.updateAbout(
        [
          { kind: 'board_meeting', body, bodyHtml: '<p></p>' },
          { kind: 'surveillance', body, bodyHtml: '<p></p>' },
        ],
        mutation,
      ),
    ).resolves.toEqual([
      expect.objectContaining({
        kind: 'board_meeting',
        createdAt: mutation.occurredAt.toISOString(),
      }),
      expect.objectContaining({
        kind: 'surveillance',
        createdAt: mutation.occurredAt.toISOString(),
      }),
    ])
  })
})
