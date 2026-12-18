import { describe, expect, it } from 'vitest'
import { createMeilisearchClient, type MeilisearchTask } from './client'
import type { MeilisearchConfig } from './config'
import type { SearchProjectionDocument } from './document'
import { MeilisearchError } from './error'
import { createProjectionDocumentId } from './identifiers'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '10000000-0000-4000-8000-000000000002'
const recordId = '20000000-0000-4000-8000-000000000001'
const indexUid = 'dosvit_static_pages_v1'

const config: MeilisearchConfig = {
  baseUrl: 'http://meilisearch:7700',
  apiKey: 'server-only-key',
  requestTimeoutMs: 100,
  taskPollIntervalMs: 10,
  taskTimeoutMs: 100,
}

const projection = (
  id = recordId,
  tenant = municipalityId,
): SearchProjectionDocument => ({
  id: createProjectionDocumentId(tenant, id),
  municipalityId: tenant,
  featureKey: 'static-pages',
  recordId: id,
  locale: 'uk-UA',
  visibility: 'public',
  publicationState: 'published',
  publishedAtUnix: 1_785_000_000,
  publicFromUnix: null,
  publicUntilUnix: null,
  updatedAtUnix: 1_785_000_100,
  sourceVersion: 7,
  path: `/useful-info/${id}`,
  title: 'Тестова довідка',
  summary: null,
  text: 'Повний текст сторінки.',
  keywords: ['довідка'],
})

const taskSummary = (taskUid: number): Response =>
  Response.json(
    {
      taskUid,
      indexUid,
      status: 'enqueued',
      type: 'settingsUpdate',
      enqueuedAt: '2026-07-31T00:00:00.000Z',
    },
    { status: 202 },
  )

const taskResponse = (
  uid: number,
  status: MeilisearchTask['status'] = 'succeeded',
): Response =>
  Response.json({
    uid,
    status,
    type: 'settingsUpdate',
  })

const bodyOf = (init?: RequestInit): unknown =>
  init?.body === undefined ? undefined : JSON.parse(String(init.body))

describe('Meilisearch index administration', () => {
  it('explicitly creates an index before applying tenant-safe settings', async () => {
    const calls: Array<{
      readonly authorization: string | null
      readonly body: unknown
      readonly method: string
      readonly path: string
    }> = []
    let exists = false
    let taskUid = 0
    const client = createMeilisearchClient(config, {
      fetch: async (input, init) => {
        const url = new URL(String(input))
        calls.push({
          path: url.pathname,
          method: init?.method ?? 'GET',
          authorization: new Headers(init?.headers).get('authorization'),
          body: bodyOf(init),
        })
        if (url.pathname.startsWith('/tasks/')) {
          return taskResponse(Number(url.pathname.split('/').at(-1)))
        }
        if (url.pathname === `/indexes/${indexUid}` && init?.method === 'GET') {
          return exists
            ? Response.json({ uid: indexUid, primaryKey: 'id' })
            : Response.json({ code: 'index_not_found' }, { status: 404 })
        }
        if (url.pathname === '/indexes' && init?.method === 'POST') {
          exists = true
          taskUid += 1
          return taskSummary(taskUid)
        }
        if (
          url.pathname === `/indexes/${indexUid}/settings` &&
          init?.method === 'PATCH'
        ) {
          taskUid += 1
          return taskSummary(taskUid)
        }
        return new Response(null, { status: 500 })
      },
    })

    await expect(
      client.ensureFeatureIndex({ featureKey: 'static-pages' }),
    ).resolves.toBe(indexUid)

    expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `GET /indexes/${indexUid}`,
      'POST /indexes',
      'GET /tasks/1',
      `GET /indexes/${indexUid}`,
      `PATCH /indexes/${indexUid}/settings`,
      'GET /tasks/2',
    ])
    expect(
      calls.every((call) => call.authorization === 'Bearer server-only-key'),
    ).toBe(true)
    expect(calls[1]?.body).toEqual({ uid: indexUid, primaryKey: 'id' })
    expect(calls[4]?.body).toMatchObject({
      searchableAttributes: ['title', 'summary', 'text', 'keywords'],
      filterableAttributes: expect.arrayContaining([
        'municipalityId',
        'featureKey',
        'locale',
        'visibility',
        'publicationState',
        'publicFromUnix',
        'publicUntilUnix',
      ]),
    })
  })

  it('fails closed when an existing index has the wrong primary key', async () => {
    const client = createMeilisearchClient(config, {
      fetch: async () =>
        Response.json({ uid: indexUid, primaryKey: 'legacyId' }),
    })

    await expect(
      client.ensureFeatureIndex({ featureKey: 'static-pages' }),
    ).rejects.toMatchObject({ code: 'INDEX_SCHEMA_MISMATCH' })
  })

  it('waits for document writes and rejects cross-feature payloads first', async () => {
    const calls: string[] = []
    const client = createMeilisearchClient(config, {
      fetch: async (input, init) => {
        const path = new URL(String(input)).pathname
        calls.push(`${init?.method ?? 'GET'} ${path}`)
        if (path.startsWith('/tasks/')) {
          return taskResponse(31)
        }
        return taskSummary(31)
      },
    })

    await expect(
      client.addOrUpdateDocuments('static-pages', [projection()]),
    ).resolves.toMatchObject({ uid: 31, status: 'succeeded' })
    expect(calls).toEqual([
      `POST /indexes/${indexUid}/documents`,
      'GET /tasks/31',
    ])

    await expect(
      client.addOrUpdateDocuments('news', [projection()]),
    ).rejects.toMatchObject({ code: 'REQUEST_REJECTED' })
  })

  it('deletes only bounded stable projection IDs', async () => {
    let requestedBody: unknown
    const client = createMeilisearchClient(config, {
      fetch: async (input, init) => {
        const path = new URL(String(input)).pathname
        if (path.startsWith('/tasks/')) {
          return taskResponse(4)
        }
        requestedBody = bodyOf(init)
        return taskSummary(4)
      },
    })
    const id = projection().id

    await client.deleteDocuments('static-pages', [id])
    expect(requestedBody).toEqual([id])
    await expect(
      client.deleteDocuments('static-pages', [id, id]),
    ).rejects.toMatchObject({ code: 'REQUEST_REJECTED' })
  })
})

describe('public search policy', () => {
  it('federates enabled feature indexes with identical tenant/time policy', async () => {
    let requestBody: unknown
    const newsHit: SearchProjectionDocument = {
      ...projection(),
      featureKey: 'news',
      path: `/news/${recordId}`,
      title: 'Тестова новина',
    }
    const client = createMeilisearchClient(config, {
      fetch: async (input, init) => {
        expect(new URL(String(input)).pathname).toBe('/multi-search')
        requestBody = bodyOf(init)
        return Response.json({
          hits: [
            {
              ...newsHit,
              _federation: {
                indexUid: 'dosvit_news_v1',
                queriesPosition: 1,
              },
            },
          ],
          totalHits: 1,
          totalPages: 1,
          processingTimeMs: 4,
          page: 2,
          hitsPerPage: 10,
        })
      },
    })

    await expect(
      client.searchPublicFederated({
        featureKeys: ['static-pages', 'news'],
        municipalityId,
        query: '  тестова новина  ',
        page: 2,
        pageSize: 10,
        nowUnix: 1_785_100_000,
      }),
    ).resolves.toMatchObject({
      status: 'ok',
      value: {
        hits: [{ featureKey: 'news', municipalityId }],
        page: 2,
        pageSize: 10,
        query: 'тестова новина',
        totalHits: 1,
      },
    })
    expect(requestBody).toMatchObject({
      federation: { page: 2, hitsPerPage: 10 },
      queries: [
        {
          indexUid: 'dosvit_static_pages_v1',
          q: 'тестова новина',
          filter: expect.arrayContaining([
            `municipalityId = "${municipalityId}"`,
            'featureKey = "static-pages"',
            ['publicFromUnix IS NULL', 'publicFromUnix <= 1785100000'],
          ]),
        },
        {
          indexUid: 'dosvit_news_v1',
          q: 'тестова новина',
          filter: expect.arrayContaining([
            `municipalityId = "${municipalityId}"`,
            'featureKey = "news"',
            ['publicUntilUnix IS NULL', 'publicUntilUnix > 1785100000'],
          ]),
        },
      ],
    })
    expect(JSON.stringify(requestBody)).not.toContain(secondMunicipalityId)
  })

  it('returns an empty federated result without network access when no feature is enabled', async () => {
    let calls = 0
    const client = createMeilisearchClient(config, {
      fetch: async () => {
        calls += 1
        return Response.json({})
      },
    })

    await expect(
      client.searchPublicFederated({
        featureKeys: [],
        municipalityId,
        query: 'довідка',
        page: 3,
        pageSize: 5,
      }),
    ).resolves.toEqual({
      status: 'ok',
      value: {
        hits: [],
        page: 3,
        pageSize: 5,
        processingTimeMs: 0,
        query: 'довідка',
        totalHits: 0,
        totalPages: 0,
      },
    })
    expect(calls).toBe(0)
  })

  it('constructs tenant, feature, locale, visibility, and time filters internally', async () => {
    let requestBody: unknown
    const client = createMeilisearchClient(config, {
      fetch: async (_input, init) => {
        requestBody = bodyOf(init)
        return Response.json({
          hits: [projection()],
          estimatedTotalHits: 1,
          processingTimeMs: 3,
          query: 'довідка',
          offset: 0,
          limit: 10,
        })
      },
    })

    await expect(
      client.searchPublic({
        featureKey: 'static-pages',
        municipalityId,
        query: '  довідка  ',
        limit: 10,
        nowUnix: 1_785_100_000,
      }),
    ).resolves.toMatchObject({
      status: 'ok',
      value: {
        estimatedTotalHits: 1,
        query: 'довідка',
        hits: [{ municipalityId }],
      },
    })
    expect(requestBody).toMatchObject({
      q: 'довідка',
      limit: 10,
      locales: ['uk'],
      filter: [
        `municipalityId = "${municipalityId}"`,
        'featureKey = "static-pages"',
        'locale = "uk-UA"',
        'visibility = "public"',
        'publicationState = "published"',
        ['publicFromUnix IS NULL', 'publicFromUnix <= 1785100000'],
        ['publicUntilUnix IS NULL', 'publicUntilUnix > 1785100000'],
      ],
    })
    expect(JSON.stringify(requestBody)).not.toContain(secondMunicipalityId)
  })

  it('treats an uncreated disposable index as an empty result', async () => {
    const client = createMeilisearchClient(config, {
      fetch: async () => Response.json({}, { status: 404 }),
    })

    await expect(
      client.searchPublic({
        featureKey: 'static-pages',
        municipalityId,
        query: 'довідка',
      }),
    ).resolves.toMatchObject({
      status: 'ok',
      value: { hits: [], estimatedTotalHits: 0 },
    })
  })

  it.each([
    {
      name: 'upstream outage',
      fetch: async () => new Response(null, { status: 503 }),
      reason: 'upstream',
    },
    {
      name: 'invalid response',
      fetch: async () => new Response('{'),
      reason: 'invalid-response',
    },
    {
      name: 'network failure',
      fetch: async () => {
        throw new Error('connection refused')
      },
      reason: 'network',
    },
  ])('degrades search safely for $name', async ({ fetch, reason }) => {
    const client = createMeilisearchClient(config, { fetch })

    await expect(
      client.searchPublic({
        featureKey: 'static-pages',
        municipalityId,
        query: 'довідка',
      }),
    ).resolves.toEqual({ status: 'unavailable', reason })
  })

  it('turns an elapsed request timeout into explicit unavailability', async () => {
    const client = createMeilisearchClient(config, {
      fetch: async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        }),
    })

    await expect(
      client.searchPublic({
        featureKey: 'static-pages',
        municipalityId,
        query: 'довідка',
      }),
    ).resolves.toEqual({ status: 'unavailable', reason: 'timeout' })
  })

  it('rejects an unbounded query before contacting Meilisearch', async () => {
    let calls = 0
    const client = createMeilisearchClient(config, {
      fetch: async () => {
        calls += 1
        return Response.json({})
      },
    })

    await expect(
      client.searchPublic({
        featureKey: 'static-pages',
        municipalityId,
        query: 'x',
      }),
    ).rejects.toThrow(/2 to 200/)
    expect(calls).toBe(0)
  })
})

describe('asynchronous task handling', () => {
  it('polls through processing and returns only a succeeded task', async () => {
    let calls = 0
    const client = createMeilisearchClient(config, {
      fetch: async () => {
        calls += 1
        return taskResponse(8, calls === 1 ? 'processing' : 'succeeded')
      },
      sleep: async () => {},
    })

    await expect(client.waitForTask(8)).resolves.toMatchObject({
      uid: 8,
      status: 'succeeded',
    })
    expect(calls).toBe(2)
  })

  it.each([
    ['failed', 'TASK_FAILED'],
    ['canceled', 'TASK_CANCELED'],
  ] as const)('surfaces a %s task', async (status, code) => {
    const client = createMeilisearchClient(config, {
      fetch: async () => taskResponse(9, status),
    })

    await expect(client.waitForTask(9)).rejects.toMatchObject({ code })
  })

  it('bounds task polling time', async () => {
    let clock = 0
    const client = createMeilisearchClient(
      { ...config, taskTimeoutMs: 25 },
      {
        fetch: async () => taskResponse(10, 'processing'),
        now: () => clock,
        sleep: async (milliseconds) => {
          clock += milliseconds
        },
      },
    )

    await expect(client.waitForTask(10)).rejects.toMatchObject({
      code: 'TASK_TIMEOUT',
    })
  })
})

describe('atomic full rebuild', () => {
  it('configures and fills a shadow index before one atomic swap', async () => {
    const operations: string[] = []
    const documentBatchSizes: number[] = []
    let taskUid = 0
    const stagingUid = 'dosvit_static_pages_v1__rebuild_20260731_a1'
    const indexes = new Map<string, string>([[indexUid, 'id']])
    const client = createMeilisearchClient(config, {
      fetch: async (input, init) => {
        const path = new URL(String(input)).pathname
        const method = init?.method ?? 'GET'
        operations.push(`${method} ${path}`)
        if (path.startsWith('/tasks/')) {
          return taskResponse(Number(path.split('/').at(-1)))
        }
        if (method === 'GET' && path.startsWith('/indexes/')) {
          const uid = path.slice('/indexes/'.length)
          const primaryKey = indexes.get(uid)
          return primaryKey
            ? Response.json({ uid, primaryKey })
            : Response.json({}, { status: 404 })
        }
        if (method === 'POST' && path === '/indexes') {
          const body = bodyOf(init) as { primaryKey: string; uid: string }
          indexes.set(body.uid, body.primaryKey)
        }
        if (method === 'POST' && path.endsWith('/documents')) {
          documentBatchSizes.push((bodyOf(init) as readonly unknown[]).length)
        }
        if (method === 'DELETE' && path.startsWith('/indexes/')) {
          indexes.delete(path.slice('/indexes/'.length))
        }
        taskUid += 1
        return taskSummary(taskUid)
      },
    })
    const documents = Array.from({ length: 1_001 }, (_, index) =>
      projection(
        `20000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      ),
    )

    await expect(
      client.rebuildFeatureIndex({
        definition: { featureKey: 'static-pages' },
        generation: '20260731_a1',
        documents,
      }),
    ).resolves.toEqual({
      liveIndexUid: indexUid,
      indexedDocuments: 1_001,
    })

    expect(documentBatchSizes).toEqual([1_000, 1])
    const settingsPosition = operations.indexOf(
      `PATCH /indexes/${stagingUid}/settings`,
    )
    const firstDocumentsPosition = operations.indexOf(
      `POST /indexes/${stagingUid}/documents`,
    )
    const swapPosition = operations.indexOf('POST /swap-indexes')
    const deletePosition = operations.indexOf(`DELETE /indexes/${stagingUid}`)
    expect(settingsPosition).toBeGreaterThan(-1)
    expect(firstDocumentsPosition).toBeGreaterThan(settingsPosition)
    expect(swapPosition).toBeGreaterThan(firstDocumentsPosition)
    expect(deletePosition).toBeGreaterThan(swapPosition)
  })

  it('removes a failed shadow index without touching the live index', async () => {
    const deletions: string[] = []
    let taskUid = 0
    const stagingUid = 'dosvit_static_pages_v1__rebuild_20260731_b2'
    let stagingExists = false
    const client = createMeilisearchClient(config, {
      fetch: async (input, init) => {
        const path = new URL(String(input)).pathname
        const method = init?.method ?? 'GET'
        if (path.startsWith('/tasks/')) {
          const uid = Number(path.split('/').at(-1))
          return taskResponse(uid, uid === 2 ? 'failed' : 'succeeded')
        }
        if (method === 'GET' && path === `/indexes/${stagingUid}`) {
          return stagingExists
            ? Response.json({ uid: stagingUid, primaryKey: 'id' })
            : Response.json({}, { status: 404 })
        }
        if (method === 'POST' && path === '/indexes') {
          stagingExists = true
        }
        if (method === 'DELETE') {
          deletions.push(path)
          stagingExists = false
        }
        taskUid += 1
        return taskSummary(taskUid)
      },
    })

    await expect(
      client.rebuildFeatureIndex({
        definition: { featureKey: 'static-pages' },
        generation: '20260731_b2',
        documents: [projection()],
      }),
    ).rejects.toBeInstanceOf(MeilisearchError)
    expect(deletions).toEqual([`/indexes/${stagingUid}`])
    expect(deletions).not.toContain(`/indexes/${indexUid}`)
  })
})
