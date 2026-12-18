import {
  jobEventNames,
  petitionsSearchProjectionRequestedDataSchema,
  petitionsSearchRebuildRequestedDataSchema,
} from '@dosvit/job-events'
import { describe, expect, it, vi } from 'vitest'

import {
  createInngestPetitionsSearchPublisher,
  type PetitionsSearchEventSender,
  type PetitionsSearchPublishFailureLog,
} from './petitions-search-publisher'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000002'
const petitionId = '85000000-0000-4000-8000-000000000101'

describe('Petitions Inngest publisher', () => {
  it('sends stable tenant-scoped content-free projection and rebuild requests', async () => {
    const events: Parameters<PetitionsSearchEventSender>[0][] = []
    const publisher = createInngestPetitionsSearchPublisher(async (event) => {
      events.push(event)
    })
    const mutation = {
      municipalityId,
      requestId: 'request-petitions-answer',
      action: 'answer',
      targetId: petitionId,
    } as const

    await publisher.requestPetitionProjection(mutation)
    await publisher.requestPetitionProjection(mutation)
    await publisher.requestPetitionProjection({
      ...mutation,
      municipalityId: secondMunicipalityId,
    })
    await publisher.requestPetitionsRebuild({
      ...mutation,
      action: 'update-category',
    })

    expect(events[0]).toEqual(events[1])
    expect(events[0]).toMatchObject({
      name: jobEventNames.petitionsSearchProjectionRequested,
      data: {
        municipalityId,
        recordId: petitionId,
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      petitionsSearchProjectionRequestedDataSchema.parse(events[0]?.data),
    ).toEqual(events[0]?.data)
    expect(events[2]?.id).not.toBe(events[0]?.id)
    expect(events[3]).toMatchObject({
      name: jobEventNames.petitionsSearchRebuildRequested,
      data: {
        municipalityId,
        generation: expect.stringMatching(/^mutation_[0-9a-f]{16}$/u),
        idempotencyKey: expect.stringMatching(/^mutation:[0-9a-f]{64}$/u),
      },
    })
    expect(
      petitionsSearchRebuildRequestedDataSchema.parse(events[3]?.data),
    ).toEqual(events[3]?.data)
  })

  it('absorbs transport failure without logging petition or signer content', async () => {
    const logs: PetitionsSearchPublishFailureLog[] = []
    const send = vi.fn(async () => {
      throw new Error('secret-provider-token')
    })
    const publisher = createInngestPetitionsSearchPublisher(send, (entry) =>
      logs.push(entry),
    )

    await expect(
      publisher.requestPetitionProjection({
        municipalityId,
        requestId: `request-${'x'.repeat(200)}`,
        action: 'sign',
        targetId: petitionId,
      }),
    ).resolves.toBeUndefined()

    expect(logs).toEqual([
      {
        event: 'petitions.search-publish.failed',
        operation: 'petition-projection',
        municipalityId,
        requestId: `request-${'x'.repeat(120)}`,
        action: 'sign',
        targetId: petitionId,
      },
    ])
    expect(JSON.stringify(logs)).not.toContain('secret-provider-token')
  })
})
