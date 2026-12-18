import { describe, expect, it } from 'vitest'

import { createBroadcastsTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('Broadcasts test fixture', () => {
  it('is deterministic and covers both kinds and every lifecycle state', () => {
    const first = createBroadcastsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )
    const second = createBroadcastsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )

    expect(second).toEqual(first)
    expect(new Set(first.videos.map((video) => video.kind))).toEqual(
      new Set(['board_meeting', 'surveillance']),
    )
    expect(new Set(first.videos.map((video) => video.state))).toEqual(
      new Set(['draft', 'published', 'archived']),
    )
    expect(first.aboutSections).toHaveLength(2)
    expect(first.storedObjects).toEqual([
      expect.objectContaining({
        municipalityId: '00000000-0000-4000-8000-000000000001',
        ownerFeature: 'broadcasts',
        mediaType: 'image/jpeg',
        state: 'ready',
      }),
    ])
    expect(first.videos.filter((video) => video.cover !== null)).toHaveLength(1)
    expect(JSON.stringify(first)).toContain('.test')
  })

  it('reuses deterministic Documents governance IDs', () => {
    const fixture = createBroadcastsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )

    expect(fixture.references.convocations[0]?.id).toBe(
      '61000000-0000-4000-8000-000000000051',
    )
    expect(fixture.references.sessions.map((session) => session.id)).toEqual([
      '61000000-0000-4000-8000-000000000061',
      '61000000-0000-4000-8000-000000000062',
    ])
  })

  it('uses municipality-unique stable IDs', () => {
    const first = createBroadcastsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )
    const second = createBroadcastsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Громада Веселка',
      seededAt,
    )
    const firstIds = new Set(first.videos.map((video) => video.id))
    expect(second.videos.every((video) => !firstIds.has(video.id))).toBe(true)
  })

  it('rejects an unregistered municipality fixture', () => {
    expect(() =>
      createBroadcastsTestFixture(
        '00000000-0000-4000-8000-000000009999',
        'Невідома громада',
        seededAt,
      ),
    ).toThrow(/No Broadcasts test fixture/u)
  })
})
