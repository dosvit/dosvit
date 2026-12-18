import type {
  EnterpriseDetail,
  EnterpriseWrite,
} from '@dosvit/contracts/enterprises-registry'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { enterprisesRegistryFeatureDefinition } from '../definition'
import type {
  EnterprisesRegistrySearchPublisher,
  EnterprisesRegistryServerContext,
} from './context'
import { createInMemoryEnterprisesRegistryRepository } from './in-memory-repository'
import type { InMemoryEnterprisesRegistryRepository } from './repository'
import { enterprisesRegistryRouter } from './router'
import { createEnterprisesRegistryTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const now = new Date('2026-08-01T12:00:00.000Z')
const fixture = createEnterprisesRegistryTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const toWrite = (enterprise: EnterpriseDetail): EnterpriseWrite => ({
  slug: enterprise.slug,
  title: enterprise.title,
  sectorId: enterprise.sector.id,
  ownershipTypeId: enterprise.ownershipType.id,
  propertyType: enterprise.propertyType,
  edrpou: enterprise.edrpou,
  employeeCount: enterprise.employeeCount,
  managerName: enterprise.managerName,
  description: enterprise.description,
  phones: [...enterprise.phones],
  emails: [...enterprise.emails],
  website: enterprise.website,
  address: { ...enterprise.address },
  schedule: enterprise.schedule.map((entry) => ({ ...entry })),
  offerings: enterprise.offerings.map((offering) => ({
    id: offering.id,
    kind: offering.kind,
    status: offering.status,
    title: offering.title,
    description: offering.description,
    sortOrder: offering.sortOrder,
  })),
  mainImage: enterprise.mainImage
    ? {
        id: enterprise.mainImage.id,
        objectId: enterprise.mainImage.object.id,
        caption: enterprise.mainImage.caption,
        sortOrder: enterprise.mainImage.sortOrder,
      }
    : null,
  gallery: enterprise.gallery.map((asset) => ({
    id: asset.id,
    objectId: asset.object.id,
    caption: asset.caption,
    sortOrder: asset.sortOrder,
  })),
  attachments: enterprise.attachments.map((asset) => ({
    id: asset.id,
    objectId: asset.object.id,
    caption: asset.caption,
    sortOrder: asset.sortOrder,
  })),
  relatedDocumentIds: [...enterprise.relatedDocumentIds],
})

const createProjectionPublisherMock = () =>
  vi.fn<EnterprisesRegistrySearchPublisher['requestEnterpriseProjection']>(
    async () => undefined,
  )
const createRebuildPublisherMock = () =>
  vi.fn<
    EnterprisesRegistrySearchPublisher['requestEnterprisesRegistryRebuild']
  >(async () => undefined)

let context: EnterprisesRegistryServerContext
let repository: InMemoryEnterprisesRegistryRepository
let requestEnterpriseProjection: ReturnType<
  typeof createProjectionPublisherMock
>
let requestEnterprisesRegistryRebuild: ReturnType<
  typeof createRebuildPublisherMock
>

beforeEach(() => {
  repository = createInMemoryEnterprisesRegistryRepository(fixture)
  requestEnterpriseProjection = createProjectionPublisherMock()
  requestEnterprisesRegistryRebuild = createRebuildPublisherMock()
  context = {
    actor: {
      actorId: '00000000-0000-4000-8000-000000000003',
      displayName: 'Вигадана адміністраторка',
      subject: 'subject_enterprises_registry_staff',
      organizationId,
      scopes: [
        enterprisesRegistryFeatureDefinition.permissions.write,
        enterprisesRegistryFeatureDefinition.permissions.dictionaries,
      ],
    },
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [enterprisesRegistryFeatureDefinition.key],
    },
    requestId: 'request_enterprises_registry_search_test',
    now,
    enterprisesRegistryRepository: repository,
    enterprisesRegistrySearchPublisher: {
      requestEnterpriseProjection,
      requestEnterprisesRegistryRebuild,
    },
  }
})

describe('Enterprises Registry search mutation signaling', () => {
  it('requests authoritative enterprise sync only after a successful commit', async () => {
    const active = fixture.enterprises[0]
    if (!active) throw new Error('Active enterprise fixture is missing')
    let observedTitle: string | null = null
    requestEnterpriseProjection.mockImplementation(async ({ targetId }) => {
      observedTitle = (await repository.findAdmin(targetId))?.title ?? null
    })

    const saved = await call(
      enterprisesRegistryRouter.admin.update,
      {
        id: active.id,
        enterprise: {
          ...toWrite(active),
          title: 'Оновлене вигадане підприємство для пошуку',
        },
      },
      { context },
    )

    expect(observedTitle).toBe(saved.title)
    expect(requestEnterpriseProjection).toHaveBeenCalledOnce()
    expect(requestEnterpriseProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'request_enterprises_registry_search_test',
      action: 'update-enterprise',
      targetId: active.id,
    })

    await expect(
      call(
        enterprisesRegistryRouter.admin.update,
        {
          id: '00000000-0000-4000-8000-000000000099',
          enterprise: toWrite(active),
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(requestEnterpriseProjection).toHaveBeenCalledOnce()
  })

  it('requests a full rebuild after successful dictionary mutations only', async () => {
    const activeSector = fixture.sectors[0]
    const historicalSector = fixture.sectors[1]
    if (!activeSector || !historicalSector) {
      throw new Error('Enterprise sector fixture is incomplete')
    }
    let observedTitle: string | null = null
    requestEnterprisesRegistryRebuild.mockImplementation(
      async ({ targetId }) => {
        observedTitle =
          (await repository.listSectors()).find(({ id }) => id === targetId)
            ?.title ?? null
      },
    )

    const saved = await call(
      enterprisesRegistryRouter.dictionaries.sectors.update,
      {
        id: activeSector.id,
        value: {
          title: 'Оновлена вигадана галузь для пошуку',
          color: activeSector.color,
        },
      },
      { context },
    )

    expect(observedTitle).toBe(saved.title)
    expect(requestEnterprisesRegistryRebuild).toHaveBeenCalledOnce()
    expect(requestEnterprisesRegistryRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'request_enterprises_registry_search_test',
      action: 'update-sector',
      targetId: activeSector.id,
    })

    await expect(
      call(
        enterprisesRegistryRouter.dictionaries.sectors.update,
        {
          id: activeSector.id,
          value: {
            title: historicalSector.title,
            color: activeSector.color,
          },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestEnterprisesRegistryRebuild).toHaveBeenCalledOnce()
  })
})
