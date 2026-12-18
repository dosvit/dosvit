import type { PetitionWriteDocument } from '@dosvit/contracts/petitions'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { petitionsFeatureDefinition } from '../definition'
import type {
  PetitionsSearchPublisher,
  PetitionsServerContext,
} from './context'
import { createInMemoryPetitionsRepository } from './in-memory-repository'
import { petitionsRouter } from './router'
import {
  createPetitionsTestFixture,
  type PetitionsTestFixture,
} from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'

const document = (text: string): PetitionWriteDocument => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
})

let fixture: PetitionsTestFixture
let context: PetitionsServerContext
const createProjectionPublisherMock = () =>
  vi.fn<PetitionsSearchPublisher['requestPetitionProjection']>(
    async () => undefined,
  )
const createRebuildPublisherMock = () =>
  vi.fn<PetitionsSearchPublisher['requestPetitionsRebuild']>(
    async () => undefined,
  )
let requestPetitionProjection: ReturnType<typeof createProjectionPublisherMock>
let requestPetitionsRebuild: ReturnType<typeof createRebuildPublisherMock>

beforeEach(() => {
  fixture = createPetitionsTestFixture(municipalityId)
  requestPetitionProjection = createProjectionPublisherMock()
  requestPetitionsRebuild = createRebuildPublisherMock()
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [petitionsFeatureDefinition.key],
    },
    requestId: 'request_petitions_search_test',
    now: fixture.clock,
    petitionsRepository: createInMemoryPetitionsRepository(fixture, {
      generateId: (() => {
        let sequence = 1
        return () =>
          `99000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}`
      })(),
    }),
    petitionsSearchPublisher: {
      requestPetitionProjection,
      requestPetitionsRebuild,
    },
  }
})

describe('Petitions search mutation signaling', () => {
  it('requests authoritative record sync only after successful writes', async () => {
    context = {
      ...context,
      actor: {
        actorId: fixture.ids.otherMember,
        displayName: 'Вигаданий підписант',
        email: 'signer@example.test',
        phone: '+380000000001',
        subject: 'subject_petitions_signer',
        organizationId,
        scopes: [petitionsFeatureDefinition.permissions.sign],
      },
    }

    const input = {
      petitionId: fixture.ids.collectingPetition,
      consentVersion: 'fictional-consent-v1',
    }
    await call(petitionsRouter.member.sign, input, { context })

    expect(requestPetitionProjection).toHaveBeenCalledOnce()
    expect(requestPetitionProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'request_petitions_search_test',
      action: 'sign',
      targetId: fixture.ids.collectingPetition,
    })

    await expect(
      call(petitionsRouter.member.sign, input, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestPetitionProjection).toHaveBeenCalledOnce()
  })

  it('requests a record sync for new private drafts so stale documents are removed', async () => {
    context = {
      ...context,
      actor: {
        actorId: fixture.ids.owner,
        displayName: 'Вигадана авторка',
        email: 'author@example.test',
        phone: '+380000000002',
        subject: 'subject_petitions_author',
        organizationId,
        scopes: [petitionsFeatureDefinition.permissions.submit],
      },
    }

    const saved = await call(
      petitionsRouter.member.createMine,
      {
        title: 'Вигадана нова петиція',
        categoryId: fixture.ids.primaryCategory,
        body: document('Вигаданий зміст для сигналу пошуку.'),
        coverObjectId: null,
        gallery: [],
        documents: [],
      },
      { context },
    )

    expect(requestPetitionProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'request_petitions_search_test',
      action: 'create-member',
      targetId: saved.id,
    })
  })

  it('requests a full rebuild for category label changes only after success', async () => {
    context = {
      ...context,
      actor: {
        actorId: fixture.ids.staff,
        displayName: 'Вигадана адміністраторка',
        email: 'staff@example.test',
        phone: '+380000000003',
        subject: 'subject_petitions_staff',
        organizationId,
        scopes: [petitionsFeatureDefinition.permissions.dictionaries],
      },
    }

    const saved = await call(
      petitionsRouter.admin.categories.update,
      {
        id: fixture.ids.primaryCategory,
        expectedRevision: 0,
        code: 'public-space',
        label: 'Оновлений вигаданий громадський простір',
        color: '#2468a2',
        position: 10,
      },
      { context },
    )

    expect(requestPetitionsRebuild).toHaveBeenCalledOnce()
    expect(requestPetitionsRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'request_petitions_search_test',
      action: 'update-category',
      targetId: saved.id,
    })

    await expect(
      call(
        petitionsRouter.admin.categories.update,
        {
          id: fixture.ids.primaryCategory,
          expectedRevision: 0,
          code: 'public-space',
          label: 'Застаріла вигадана назва',
          color: '#2468a2',
          position: 10,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestPetitionsRebuild).toHaveBeenCalledOnce()
  })
})
