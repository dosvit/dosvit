import { describe, expect, it } from 'vitest'

import {
  broadcastAboutUpdateSchema,
  broadcastAdminVideoSchema,
  broadcastVideoCreateSchema,
  broadcastVideoUpdateSchema,
  normalizeBroadcastYoutubeSource,
} from './broadcasts'

const validWrite = {
  kind: 'board_meeting',
  title: 'Тестове засідання',
  description: null,
  durationLabel: '45 хв',
  youtubeSource: 'https://youtu.be/dQw4w9WgXcQ?t=12',
  eventAt: '2099-02-01T09:00:00.000Z',
  sessionId: null,
  convocationId: null,
} as const

describe('Broadcasts contract', () => {
  it.each([
    ['dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?t=12', 'dQw4w9WgXcQ'],
    [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share',
      'dQw4w9WgXcQ',
    ],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ])('normalizes %s to one canonical ID', (source, expected) => {
    expect(normalizeBroadcastYoutubeSource(source)).toBe(expected)
  })

  it.each([
    'https://example.test/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.example.test/watch?v=dQw4w9WgXcQ',
    'http://youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com/watch?v=too-short',
    'https://youtu.be/dQw4w9WgXcQ/not-a-share-url',
    'javascript:alert(1)',
  ])('rejects unsupported source %s', (source) => {
    expect(normalizeBroadcastYoutubeSource(source)).toBeNull()
  })

  it('normalizes the write boundary before server implementation', () => {
    expect(broadcastVideoCreateSchema.parse(validWrite)).toMatchObject({
      youtubeSource: 'dQw4w9WgXcQ',
      coverObjectId: null,
    })
  })

  it('requires optimistic update state and a typed cover projection', () => {
    expect(
      broadcastVideoUpdateSchema.safeParse({
        id: '81000000-0000-4000-8000-000000000011',
        ...validWrite,
      }).success,
    ).toBe(false)
    expect(
      broadcastAdminVideoSchema.safeParse({
        id: '81000000-0000-4000-8000-000000000011',
        kind: 'board_meeting',
        state: 'published',
        title: 'Тестове засідання',
        description: null,
        durationLabel: null,
        youtubeVideoId: 'dQw4w9WgXcQ',
        youtubeWatchUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        youtubeEmbedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
        eventAt: '2026-01-01T00:00:00.000Z',
        session: null,
        convocation: null,
        cover: {
          id: '81000000-0000-4000-8000-000000000091',
          originalName: 'cover.jpg',
          mediaType: 'application/pdf',
          sizeBytes: 256,
          imageUrl: 'https://media.example.test/cover.webp',
        },
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        archivedAt: null,
      }).success,
    ).toBe(false)
  })

  it('rejects governance references for surveillance', () => {
    expect(
      broadcastVideoCreateSchema.safeParse({
        ...validWrite,
        kind: 'surveillance',
        sessionId: '61000000-0000-4000-8000-000000000061',
      }).success,
    ).toBe(false)
  })

  it('requires one About section for each kind in the atomic update', () => {
    const emptyBody = {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    } as const
    expect(
      broadcastAboutUpdateSchema.safeParse({
        sections: [
          { kind: 'board_meeting', body: emptyBody },
          { kind: 'board_meeting', body: emptyBody },
        ],
      }).success,
    ).toBe(false)
  })
})
