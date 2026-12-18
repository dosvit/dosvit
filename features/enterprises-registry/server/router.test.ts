import type {
  EnterpriseDetail,
  EnterpriseWrite,
} from '@dosvit/contracts/enterprises-registry'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { enterprisesRegistryFeatureDefinition } from '../definition'
import type { EnterprisesRegistryServerContext } from './context'
import { createInMemoryEnterprisesRegistryRepository } from './in-memory-repository'
import type { InMemoryEnterprisesRegistryRepository } from './repository'
import { enterprisesRegistryRouter } from './router'
import { createEnterprisesRegistryTestFixture } from './test-fixture'

const now = new Date('2026-02-01T12:00:00.000Z')
const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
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

const actorWith = (scopes: readonly string[]) => ({
  actorId: '00000000-0000-4000-8000-000000000003',
  displayName: 'Вигадана адміністраторка',
  subject: 'user_test_hromada',
  organizationId,
  scopes,
})

const documentReference = (id: string) => ({
  id,
  number: 'ТЕСТ-7/2026',
  title: 'Вигаданий пов’язаний документ',
  type: {
    id: '61000000-0000-4000-8000-000000000001',
    title: 'Рішення',
    color: '#de2329',
    sortOrder: 10,
    isActive: true,
  },
  publicationDate: '2026-01-15',
  publicPath: `/documents/${id}`,
})

let context: EnterprisesRegistryServerContext
let repository: InMemoryEnterprisesRegistryRepository

beforeEach(() => {
  repository = createInMemoryEnterprisesRegistryRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [enterprisesRegistryFeatureDefinition.key],
    },
    requestId: 'request_enterprises_registry_test',
    now,
    enterprisesRegistryRepository: repository,
    enterprisesRegistryDocumentResolver: {
      resolvePublicReferences: async (ids) => ids.map(documentReference),
      resolveAdminReferences: async (ids) => ids.map(documentReference),
    },
  }
})

describe('Enterprises Registry router', () => {
  it('lists only active enterprises and derives public facets', async () => {
    const result = await call(
      enterprisesRegistryRouter.list,
      {
        page: 1,
        pageSize: 20,
        sectorIds: [],
        ownershipTypeIds: [],
        territorialUnitIds: [],
      },
      { context },
    )
    const facets = await call(enterprisesRegistryRouter.facets, {}, { context })

    expect(result.total).toBe(1)
    expect(result.items[0]?.status).toBe('active')
    expect(facets.sectors).toEqual([
      {
        id: fixture.sectors[0]?.id,
        label: 'Тестова інфраструктура',
        count: 1,
      },
    ])
    expect(facets.ownershipTypes).toHaveLength(1)
    expect(facets.territorialUnits).toHaveLength(1)
  })

  it('delivers public media, downloads, and published Document references', async () => {
    const active = fixture.enterprises[0]
    if (!active) throw new Error('Active enterprise fixture is missing')

    const detail = await call(
      enterprisesRegistryRouter.get,
      { slug: active.slug },
      { context },
    )

    expect(detail.mainImage?.object.imageUrl).toContain(
      active.mainImage?.object.id,
    )
    expect(detail.gallery).toHaveLength(1)
    expect(detail.attachments[0]?.object.downloadUrl).toContain(
      active.attachments[0]?.object.id,
    )
    expect(detail.relatedDocuments).toMatchObject([
      {
        id: active.relatedDocumentIds[0],
        title: 'Вигаданий пов’язаний документ',
      },
    ])
  })

  it('retains unavailable existing media and Documents but rejects new ones', async () => {
    const active = fixture.enterprises[0]
    const mainObjectId = active?.mainImage?.object.id
    if (!active || !mainObjectId) {
      throw new Error('Media fixture is incomplete')
    }
    const unavailableSeed = {
      ...fixture,
      storedObjects: fixture.storedObjects.map((object) =>
        object.id === mainObjectId
          ? {
              ...object,
              state: 'retired' as const,
              downloadUrl: null,
              imageUrl: null,
            }
          : object,
      ),
      enterprises: fixture.enterprises.map((enterprise) =>
        enterprise.id === active.id && enterprise.mainImage
          ? {
              ...enterprise,
              mainImage: {
                ...enterprise.mainImage,
                object: {
                  ...enterprise.mainImage.object,
                  downloadUrl: null,
                  imageUrl: null,
                },
              },
            }
          : enterprise,
      ),
    }
    repository = createInMemoryEnterprisesRegistryRepository(unavailableSeed)
    const unavailableDocumentId = active.relatedDocumentIds[0]
    if (!unavailableDocumentId) {
      throw new Error('Related Document fixture is incomplete')
    }
    context = {
      ...context,
      actor: actorWith([
        enterprisesRegistryFeatureDefinition.permissions.write,
      ]),
      enterprisesRegistryRepository: repository,
      enterprisesRegistryDocumentResolver: {
        resolvePublicReferences: async () => [],
        resolveAdminReferences: async () => [],
      },
    }

    const retained = await call(
      enterprisesRegistryRouter.admin.update,
      {
        id: active.id,
        enterprise: {
          ...toWrite(unavailableSeed.enterprises[0] ?? active),
          description: 'Звичайне редагування зі збереженими зв’язками.',
        },
      },
      { context },
    )
    expect(retained.mainImage).toMatchObject({
      id: active.mainImage?.id,
      object: { imageUrl: null },
    })
    expect(retained.relatedDocumentIds).toEqual([unavailableDocumentId])
    expect(retained.relatedDocuments).toEqual([])

    await expect(
      call(
        enterprisesRegistryRouter.admin.update,
        {
          id: active.id,
          enterprise: {
            ...toWrite(retained),
            relatedDocumentIds: [
              unavailableDocumentId,
              '61000000-0000-4000-8000-000000000999',
            ],
          },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const inactive = fixture.enterprises[1]
    if (!inactive) throw new Error('Inactive enterprise fixture is missing')
    await expect(
      repository.update(
        inactive.id,
        {
          ...toWrite(inactive),
          mainImage: {
            objectId: mainObjectId,
            caption: null,
            sortOrder: 0,
          },
        },
        {
          actor: {
            id: context.actor!.actorId,
            municipalityId,
            subject: context.actor!.subject,
            organizationId,
            displayName: context.actor!.displayName,
          },
          requestId: context.requestId,
          occurredAt: context.now,
        },
      ),
    ).resolves.toEqual({ kind: 'object-not-ready' })
  })

  it('hides every procedure when the feature is disabled', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }

    await expect(
      call(
        enterprisesRegistryRouter.list,
        {
          page: 1,
          pageSize: 20,
          sectorIds: [],
          ownershipTypeIds: [],
          territorialUnitIds: [],
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('requires a same-organization read scope for administration', async () => {
    await expect(
      call(
        enterprisesRegistryRouter.admin.list,
        {
          page: 1,
          pageSize: 20,
          sectorIds: [],
          ownershipTypeIds: [],
          territorialUnitIds: [],
          statuses: [],
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: {
        ...actorWith([enterprisesRegistryFeatureDefinition.permissions.read]),
        organizationId: 'org_another_municipality',
      },
    }
    await expect(
      call(
        enterprisesRegistryRouter.admin.list,
        {
          page: 1,
          pageSize: 20,
          sectorIds: [],
          ownershipTypeIds: [],
          territorialUnitIds: [],
          statuses: [],
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('creates and audits a complete enterprise with the content scope', async () => {
    const source = fixture.enterprises[0]
    if (!source) {
      throw new Error('Active enterprise fixture is missing')
    }
    context = {
      ...context,
      actor: actorWith([
        enterprisesRegistryFeatureDefinition.permissions.write,
      ]),
    }

    const created = await call(
      enterprisesRegistryRouter.admin.create,
      {
        status: 'inactive',
        enterprise: {
          ...toWrite(source),
          slug: 'nove-vyhadane-pidpryiemstvo',
          title: 'Нове вигадане підприємство',
          edrpou: '00000001',
          schedule: [],
          offerings: [],
          mainImage: null,
          gallery: [],
          attachments: [],
          relatedDocumentIds: [],
        },
      },
      { context },
    )

    expect(created).toMatchObject({
      slug: 'nove-vyhadane-pidpryiemstvo',
      status: 'inactive',
      publishedAt: null,
    })
    expect(repository.listAuditEvents()).toMatchObject([
      {
        actor: {
          kind: 'authenticated',
          id: '00000000-0000-4000-8000-000000000003',
          municipalityId,
          organizationId,
        },
        requestId: context.requestId,
        featureKey: 'enterprises-registry',
        action: 'enterprises-registry.enterprise.created',
        target: { type: 'enterprise', id: created.id },
      },
    ])
  })

  it('retains inactive dictionary values but blocks new assignment', async () => {
    const active = fixture.enterprises[0]
    const inactive = fixture.enterprises[1]
    const inactiveSector = fixture.sectors[1]
    if (!active || !inactive || !inactiveSector) {
      throw new Error('Enterprise dictionary fixture is incomplete')
    }
    context = {
      ...context,
      actor: actorWith([
        enterprisesRegistryFeatureDefinition.permissions.write,
      ]),
    }

    await expect(
      call(
        enterprisesRegistryRouter.admin.create,
        {
          status: 'inactive',
          enterprise: {
            ...toWrite(active),
            slug: 'neprypustyme-pryznachennia',
            title: 'Неприпустиме призначення',
            sectorId: inactiveSector.id,
          },
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(repository.listAuditEvents()).toEqual([])

    await expect(
      call(
        enterprisesRegistryRouter.admin.update,
        {
          id: inactive.id,
          enterprise: {
            ...toWrite(inactive),
            description: 'Історичне значення збережено.',
          },
        },
        { context },
      ),
    ).resolves.toMatchObject({
      sector: { id: inactive.sector.id, isActive: false },
      ownershipType: {
        id: inactive.ownershipType.id,
        isActive: false,
      },
    })
  })

  it('changes lifecycle explicitly and never exposes archived records', async () => {
    const active = fixture.enterprises[0]
    if (!active) {
      throw new Error('Active enterprise fixture is missing')
    }
    context = {
      ...context,
      actor: actorWith([
        enterprisesRegistryFeatureDefinition.permissions.write,
      ]),
    }

    const inactive = await call(
      enterprisesRegistryRouter.admin.setStatus,
      { id: active.id, status: 'inactive' },
      { context },
    )
    expect(inactive.status).toBe('inactive')
    expect(inactive.publishedAt).toBeNull()

    const archived = await call(
      enterprisesRegistryRouter.admin.archive,
      { id: active.id },
      { context },
    )
    expect(archived.status).toBe('archived')
    expect(archived.archivedAt).toBe(now.toISOString())
    await expect(
      call(enterprisesRegistryRouter.get, { slug: active.slug }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'enterprises-registry.enterprise.deactivated',
      'enterprises-registry.enterprise.archived',
    ])
  })

  it('keeps the write rolled back when audit append fails', async () => {
    const source = fixture.enterprises[0]
    if (!source) {
      throw new Error('Active enterprise fixture is missing')
    }
    repository = createInMemoryEnterprisesRegistryRepository(
      fixture,
      async () => {
        throw new Error('audit unavailable')
      },
    )
    context = {
      ...context,
      actor: actorWith([
        enterprisesRegistryFeatureDefinition.permissions.write,
      ]),
      enterprisesRegistryRepository: repository,
    }

    await expect(
      call(
        enterprisesRegistryRouter.admin.create,
        {
          status: 'inactive',
          enterprise: {
            ...toWrite(source),
            slug: 'ne-maye-zberehtysia',
            title: 'Не має зберегтися',
            schedule: [],
            offerings: [],
            mainImage: null,
            gallery: [],
            attachments: [],
            relatedDocumentIds: [],
          },
        },
        { context },
      ),
    ).rejects.toThrow('audit unavailable')

    context = {
      ...context,
      actor: actorWith([enterprisesRegistryFeatureDefinition.permissions.read]),
    }
    const after = await call(
      enterprisesRegistryRouter.admin.list,
      {
        page: 1,
        pageSize: 20,
        sectorIds: [],
        ownershipTypeIds: [],
        territorialUnitIds: [],
        statuses: [],
      },
      { context },
    )
    expect(after.total).toBe(2)
    expect(repository.listAuditEvents()).toEqual([])
  })

  it('separates dictionary writes from ordinary content permission', async () => {
    context = {
      ...context,
      actor: actorWith([
        enterprisesRegistryFeatureDefinition.permissions.write,
      ]),
    }
    await expect(
      call(
        enterprisesRegistryRouter.dictionaries.sectors.create,
        { title: 'Нова тестова галузь', color: '#123456' },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      actor: actorWith([
        enterprisesRegistryFeatureDefinition.permissions.dictionaries,
      ]),
    }
    const sector = await call(
      enterprisesRegistryRouter.dictionaries.sectors.create,
      { title: 'Нова тестова галузь', color: '#123456' },
      { context },
    )
    expect(sector).toMatchObject({
      title: 'Нова тестова галузь',
      isActive: true,
    })
    expect(repository.listAuditEvents()[0]?.action).toBe(
      'enterprises-registry.sector.created',
    )
  })
})
