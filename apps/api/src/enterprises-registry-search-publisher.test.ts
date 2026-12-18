import {
  enterprisesRegistrySearchProjectionRequestedDataSchema,
  enterprisesRegistrySearchRebuildRequestedDataSchema,
  jobEventNames,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestEnterprisesRegistrySearchPublisher,
  type EnterprisesRegistrySearchEventSender,
  type EnterprisesRegistrySearchPublishFailureLog,
} from './enterprises-registry-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const enterpriseId = '30000000-0000-4000-8000-000000000011'

describe('Enterprises Registry Inngest publisher', () => {
  it('sends stable tenant-scoped content-free projection and rebuild requests', async () => {
    const events: Parameters<EnterprisesRegistrySearchEventSender>[0][] = []
    const publisher = createInngestEnterprisesRegistrySearchPublisher(
      async (event) => {
        events.push(event)
      },
    )
    const mutation = {
      municipalityId,
      requestId: 'request-enterprises-update',
      action: 'update-enterprise',
      targetId: enterpriseId,
    } as const

    await publisher.requestEnterpriseProjection(mutation)
    await publisher.requestEnterpriseProjection(mutation)
    await publisher.requestEnterpriseProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })
    await publisher.requestEnterprisesRegistryRebuild({
      ...mutation,
      action: 'update-sector',
    })

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.enterprisesRegistrySearchProjectionRequested,
      data: {
        municipalityId,
        recordId: enterpriseId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      enterprisesRegistrySearchProjectionRequestedDataSchema.parse(
        events[0]?.data,
      ),
    ).toEqual(events[0]?.data)
    expect(events[2]?.id).not.toBe(events[0]?.id)
    expect(events[3]).toMatchObject({
      name: jobEventNames.enterprisesRegistrySearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{16}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      enterprisesRegistrySearchRebuildRequestedDataSchema.parse(
        events[3]?.data,
      ),
    ).toEqual(events[3]?.data)
  })

  it('absorbs transport failure without logging contact or manager content', async () => {
    const logs: EnterprisesRegistrySearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token')
    })
    const publisher = createInngestEnterprisesRegistrySearchPublisher(
      send,
      (entry) => logs.push(entry),
    )

    await expect(
      publisher.requestEnterpriseProjection({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'update-enterprise',
        targetId: enterpriseId,
      }),
    ).resolves.toBeUndefined()

    expect(logs).toEqual([
      {
        event: 'enterprises-registry.search-publish.failed',
        operation: 'enterprise-projection',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'update-enterprise',
        targetId: enterpriseId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-provider-token')
  })
})
