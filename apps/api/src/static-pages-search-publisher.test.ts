import {
  jobEventNames,
  staticPageSearchProjectionRequestedDataSchema,
  staticPagesSearchRebuildRequestedDataSchema,
} from '@dosvit/job-events'
import { staticPagesFeatureDefinition } from '@dosvit/static-pages/definition'
import {
  createInMemoryStaticPagesRepository,
  type StaticPagesServerContext,
  staticPagesRouter,
} from '@dosvit/static-pages/server'
import { call } from '@orpc/server'
import { describe, expect, it, vi } from 'vitest'

import {
  apiInngestAppId,
  createApiInngestClient,
  createInngestStaticPagesSearchPublisher,
  type StaticPagesSearchEventSender,
  type StaticPagesSearchPublishFailureLog,
} from './static-pages-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const pageId = '10000000-0000-4000-8000-000000000001'
const groupId = '20000000-0000-4000-8000-000000000001'

describe('Static Pages Inngest publisher', () => {
  it('sends a stable, tenant-scoped record event that satisfies the shared schema', async () => {
    const events: Parameters<StaticPagesSearchEventSender>[0][] = []
    const send: StaticPagesSearchEventSender = vi.fn(async (event) => {
      events.push(event)
    })
    const publisher = createInngestStaticPagesSearchPublisher(send)
    const mutation = {
      municipalityId,
      requestId: 'request-page-create',
      action: 'create',
      targetId: pageId,
    } as const

    await publisher.requestPageProjection(mutation)
    await publisher.requestPageProjection(mutation)
    await publisher.requestPageProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })

    const first = events[0]
    const repeated = events[1]
    const secondTenant = events[2]
    expect(first).toBeDefined()
    expect(first).toEqual(repeated)
    expect(first).toMatchObject({
      name: jobEventNames.staticPageSearchProjectionRequested,
      data: {
        municipalityId,
        recordId: pageId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(first?.id).toMatch(/^sp-project:/u)
    expect(
      staticPageSearchProjectionRequestedDataSchema.parse(first?.data),
    ).toEqual(first?.data)
    expect(secondTenant?.data.idempotencyKey).not.toBe(
      first?.data.idempotencyKey,
    )
    expect(secondTenant?.id).not.toBe(first?.id)
  })

  it('sends a deterministic full rebuild after a group mutation', async () => {
    const events: Parameters<StaticPagesSearchEventSender>[0][] = []
    const publisher = createInngestStaticPagesSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-group-update',
      action: 'update-group',
      targetId: groupId,
    } as const

    await publisher.requestFullRebuild(mutation)
    await publisher.requestFullRebuild(mutation)
    await publisher.requestFullRebuild({
      ...mutation,
      action: 'remove-group',
    })

    const first = events[0]
    expect(first).toEqual(events[1])
    expect(first).toMatchObject({
      name: jobEventNames.staticPagesSearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{20}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(first?.id).toMatch(/^sp-rebuild:/u)
    expect(
      staticPagesSearchRebuildRequestedDataSchema.parse(first?.data),
    ).toEqual(first?.data)
    expect(events[2]?.data.idempotencyKey).not.toBe(first?.data.idempotencyKey)
  })

  it('logs bounded nonsecret context and resolves when sending fails', async () => {
    const logs: StaticPagesSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-token-that-must-not-be-logged')
    })
    const publisher = createInngestStaticPagesSearchPublisher(send, (entry) =>
      logs.push(entry),
    )

    await expect(
      publisher.requestPageProjection({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'update',
        targetId: pageId,
      }),
    ).resolves.toBeUndefined()

    expect(send).toHaveBeenCalledOnce()
    expect(logs).toEqual([
      {
        event: 'static-pages.search-publish.failed',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update',
        targetId: pageId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-token')
  })

  it('preserves the mutation outcome even if both delivery and logging fail', async () => {
    const publisher = createInngestStaticPagesSearchPublisher(
      async () => {
        throw new Error('delivery failed')
      },
      () => {
        throw new Error('logger failed')
      },
    )

    await expect(
      publisher.requestFullRebuild({
        municipalityId,
        requestId: 'request-group-create',
        action: 'create-group',
        targetId: groupId,
      }),
    ).resolves.toBeUndefined()
  })

  it('does not turn a committed page mutation into an API error on send failure', async () => {
    const repository = createInMemoryStaticPagesRepository()
    const logs: StaticPagesSearchPublishFailureLog[] = []
    const context: StaticPagesServerContext = {
      actor: {
        actorId: '00000000-0000-4000-8000-000000000003',
        displayName: 'Вигадана адміністраторка',
        subject: 'user_test_hromada',
        organizationId: 'org_test_hromada',
        scopes: [staticPagesFeatureDefinition.permissions.write],
      },
      municipality: {
        id: municipalityId,
        organizationId: 'org_test_hromada',
        enabledFeatureKeys: [staticPagesFeatureDefinition.key],
      },
      requestId: 'request-committed-send-failure',
      now: new Date('2026-01-01T12:00:00.000Z'),
      staticPagesRepository: repository,
      staticPagesSearchPublisher: createInngestStaticPagesSearchPublisher(
        async () => {
          throw new Error('Inngest is unavailable')
        },
        (entry) => logs.push(entry),
      ),
    }

    const created = await call(
      staticPagesRouter.admin.create,
      {
        slug: 'zberezhena-popry-zbii',
        title: 'Збережена попри збій',
        groupId: null,
        body: { type: 'doc', content: [] },
        inMenu: false,
        menuIcon: null,
        sort: 10,
        gallery: [],
        documents: [],
      },
      { context },
    )

    await expect(repository.findAdmin(created.id)).resolves.toMatchObject({
      id: created.id,
      slug: created.slug,
    })
    expect(logs).toEqual([
      {
        event: 'static-pages.search-publish.failed',
        municipalityId,
        requestId: context.requestId,
        action: 'create',
        targetId: created.id,
      },
    ])
  })
})

describe('API Inngest client configuration', () => {
  it('uses an explicit app version and the supplied Inngest environment', () => {
    const client = createApiInngestClient({
      DOSVIT_API_APP_VERSION: 'test-build.42',
      INNGEST_DEV: 'http://127.0.0.1:8288',
    })

    expect(client.id).toBe(apiInngestAppId)
    expect(client.appVersion).toBe('test-build.42')
    expect(client.eventBaseUrl).toBe('http://127.0.0.1:8288/')
  })

  it('rejects an invalid app version before starting the API', () => {
    expect(() =>
      createApiInngestClient({
        DOSVIT_API_APP_VERSION: 'release with spaces',
      }),
    ).toThrow(/DOSVIT_API_APP_VERSION/u)
  })
})
