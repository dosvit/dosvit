import {
  jobEventNames,
  newsSearchProjectionRequestedDataSchema,
  newsSearchRebuildRequestedDataSchema,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestNewsSearchPublisher,
  type NewsSearchEventSender,
  type NewsSearchPublishFailureLog,
} from './news-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const articleId = '10000000-0000-4000-8000-000000000001'
const tagId = '20000000-0000-4000-8000-000000000001'

describe('News Inngest publisher', () => {
  it('sends a stable tenant-scoped article event', async () => {
    const events: Parameters<NewsSearchEventSender>[0][] = []
    const publisher = createInngestNewsSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-news-publish',
      action: 'publish',
      targetId: articleId,
    } as const

    await publisher.requestArticleProjection(mutation)
    await publisher.requestArticleProjection(mutation)
    await publisher.requestArticleProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.newsSearchProjectionRequested,
      data: {
        municipalityId,
        recordId: articleId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      newsSearchProjectionRequestedDataSchema.parse(events[0]?.data),
    ).toEqual(events[0]?.data)
    expect(events[2]?.id).not.toBe(events[0]?.id)
  })

  it('sends a deterministic rebuild after a dictionary mutation', async () => {
    const events: Parameters<NewsSearchEventSender>[0][] = []
    const publisher = createInngestNewsSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-news-tag-update',
      action: 'update-tag',
      targetId: tagId,
    } as const

    await publisher.requestFullRebuild(mutation)
    await publisher.requestFullRebuild(mutation)

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.newsSearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{20}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(newsSearchRebuildRequestedDataSchema.parse(events[0]?.data)).toEqual(
      events[0]?.data,
    )
  })

  it('logs bounded nonsecret context and resolves after delivery failure', async () => {
    const logs: NewsSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token')
    })
    const publisher = createInngestNewsSearchPublisher(send, (entry) =>
      logs.push(entry),
    )

    await expect(
      publisher.requestArticleProjection({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'update',
        targetId: articleId,
      }),
    ).resolves.toBeUndefined()

    expect(logs).toEqual([
      {
        event: 'news.search-publish.failed',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update',
        targetId: articleId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-provider-token')
  })
})
