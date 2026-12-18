import type {
  CitizenServiceWrite,
  ServiceSectionWrite,
} from '@dosvit/contracts/services'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { servicesFeatureDefinition } from '../definition'
import type { ServicesServerContext } from './context'
import { createInMemoryServicesRepository } from './in-memory-repository'
import type { InMemoryServicesRepository } from './repository'
import { servicesRouter } from './router'
import { createServicesTestFixture } from './test-fixture'

const now = new Date('2026-01-20T12:00:00.000Z')
const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createServicesTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const actorWith = (scopes: readonly string[]) => ({
  actorId: '00000000-0000-4000-8000-000000000003',
  displayName: 'Вигадана адміністраторка',
  subject: 'user_test_hromada',
  organizationId,
  scopes,
})
const allFeatures = [
  servicesFeatureDefinition.key,
  'community-structure',
  'enterprises-registry',
  'news',
  'documents',
] as const

const sectionWrite = (section = fixture.sections[0]): ServiceSectionWrite => {
  if (!section) {
    throw new Error('Fixture section is missing.')
  }
  return {
    slug: section.slug,
    title: section.title,
    welcome: structuredClone(section.welcome),
    iconKey: section.iconKey,
    sortOrder: section.sortOrder,
    parentId: section.parentId,
    responsible: section.responsible ? { ...section.responsible } : null,
    newsTagId: section.newsTagId,
    documentTagId: section.documentTagId,
  }
}

const itemWrite = (item = fixture.items[0]): CitizenServiceWrite => {
  if (!item) {
    throw new Error('Fixture citizen service is missing.')
  }
  return {
    kind: item.kind,
    sectionId: item.section.id,
    slug: item.slug,
    externalUrl: item.externalUrl,
    title: item.title,
    sortOrder: item.sortOrder,
    body: structuredClone(item.body),
    instructions: structuredClone(item.instructions),
    serviceTerm: item.serviceTerm,
    refusal: structuredClone(item.refusal),
    resultText: item.resultText,
    mapUrl: item.mapUrl,
    onlineLinks: item.onlineLinks.map(
      ({ createdAt: _createdAt, updatedAt: _updatedAt, ...link }) => link,
    ),
    regulatoryLinks: item.regulatoryLinks.map(
      ({ createdAt: _createdAt, updatedAt: _updatedAt, ...link }) => link,
    ),
    rates: item.rates.map(
      ({ createdAt: _createdAt, updatedAt: _updatedAt, ...rate }) => rate,
    ),
    providerIds: [...item.providerIds],
    relatedDocumentIds: [...item.relatedDocumentIds],
    rateRegulationDocumentIds: [...item.rateRegulationDocumentIds],
    templates: item.templates.map(
      ({
        object: _object,
        createdAt: _createdAt,
        updatedAt: _updatedAt,
        ...template
      }) => template,
    ),
  }
}

let context: ServicesServerContext
let repository: InMemoryServicesRepository
let createDownloadUrl: NonNullable<
  ServicesServerContext['servicesDownloadSigner']
>['createDownloadUrl']

beforeEach(() => {
  repository = createInMemoryServicesRepository(fixture)
  createDownloadUrl = vi.fn(async () => {
    return 'https://storage.example.test/signed/services-template.pdf'
  })
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: allFeatures,
    },
    requestId: 'request_services_router_test',
    now,
    servicesRepository: repository,
    servicesDownloadSigner: { createDownloadUrl },
  }
})

describe('Services router', () => {
  it('exposes the published catalog and validates both route segments', async () => {
    const catalog = await call(servicesRouter.catalog, {}, { context })
    const internal = fixture.items.find(
      (item) => item.kind === 'internal' && item.state === 'published',
    )
    if (!internal?.slug) {
      throw new Error('Published internal fixture service is missing.')
    }

    expect(catalog.sections).toHaveLength(2)
    await expect(
      call(
        servicesRouter.get,
        {
          sectionSlug: internal.section.slug,
          serviceSlug: internal.slug,
        },
        { context },
      ),
    ).resolves.toMatchObject({
      id: internal.id,
      providers: [expect.any(Object)],
      relatedDocuments: [expect.any(Object)],
    })
    await expect(
      call(
        servicesRouter.get,
        {
          sectionSlug: 'fabricated-parent',
          serviceSlug: internal.slug,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })

  it('authorizes a short-lived download through the template relation', async () => {
    const template = fixture.items[0]?.templates[0]
    if (!template) {
      throw new Error('Fixture template is missing.')
    }
    const result = await call(
      servicesRouter.media.download,
      { relationId: template.id },
      { context },
    )

    expect(result).toEqual({
      url: 'https://storage.example.test/signed/services-template.pdf',
      filename: template.object.originalName,
      mediaType: template.object.mediaType,
      expiresAt: '2026-01-20T12:05:00.000Z',
    })
    expect(createDownloadUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        relationId: template.id,
        objectId: template.objectId,
      }),
      300,
    )
    await expect(
      call(
        servicesRouter.media.download,
        { relationId: template.objectId },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('sanitizes every rich-text boundary before the repository write', async () => {
    context = {
      ...context,
      actor: actorWith([
        servicesFeatureDefinition.permissions.settings,
        servicesFeatureDefinition.permissions.write,
      ]),
    }
    const settings = await call(
      servicesRouter.admin.settings.update,
      {
        about: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: '<script>test</script>' }],
            },
          ],
        },
      },
      { context },
    )
    expect(settings.aboutHtml).toBe('<p>&lt;script&gt;test&lt;/script&gt;</p>')

    const existing = fixture.sections[0]
    if (!existing) {
      throw new Error('Fixture section is missing.')
    }
    const updated = await call(
      servicesRouter.admin.sections.update,
      {
        id: existing.id,
        data: {
          ...sectionWrite(existing),
          welcome: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: '<img onerror=bad>' }],
              },
            ],
          },
        },
      },
      { context },
    )
    expect(updated.welcomeHtml).toBe('<p>&lt;img onerror=bad&gt;</p>')
    expect(JSON.stringify(repository.listAuditEvents())).not.toContain(
      'onerror',
    )
  })

  it('keeps dormant item fields while changing kind', async () => {
    const item = fixture.items[0]
    if (!item) {
      throw new Error('Fixture item is missing.')
    }
    context = {
      ...context,
      actor: actorWith([servicesFeatureDefinition.permissions.write]),
    }
    const updated = await call(
      servicesRouter.admin.items.update,
      {
        id: item.id,
        data: {
          ...itemWrite(item),
          kind: 'external',
          slug: null,
          externalUrl: 'https://external.example.test/retained',
        },
      },
      { context },
    )

    expect(updated).toMatchObject({
      kind: 'external',
      bodyHtml: item.bodyHtml,
      rates: [{ id: item.rates[0]?.id }, { id: item.rates[1]?.id }],
      templates: [{ id: item.templates[0]?.id }],
    })
  })

  it('publishes item projections and section rebuilds only after successful writes', async () => {
    const requestItemProjection = vi.fn(async () => undefined)
    const requestServicesRebuild = vi.fn(async () => undefined)
    const item = fixture.items[0]
    const section = fixture.sections[0]
    if (!item || !section) throw new Error('Services fixture is incomplete.')
    context = {
      ...context,
      actor: actorWith([servicesFeatureDefinition.permissions.write]),
      servicesSearchPublisher: {
        requestItemProjection,
        requestServicesRebuild,
      },
    }

    await call(
      servicesRouter.admin.items.update,
      { id: item.id, data: itemWrite(item) },
      { context },
    )
    expect(requestItemProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'update',
      targetId: item.id,
    })

    await call(
      servicesRouter.admin.sections.update,
      { id: section.id, data: sectionWrite(section) },
      { context },
    )
    expect(requestServicesRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'update',
      targetId: section.id,
    })

    await expect(
      call(
        servicesRouter.admin.items.update,
        {
          id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
          data: itemWrite(item),
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(requestItemProjection).toHaveBeenCalledTimes(1)
    expect(requestServicesRebuild).toHaveBeenCalledTimes(1)
  })

  it('filters disabled dependency projections without deleting relations', async () => {
    const section = fixture.sections.find(
      (candidate) => candidate.newsTagId && candidate.documentTagId,
    )
    const item = fixture.items[0]
    if (!section || !item?.slug) {
      throw new Error('Composed fixture content is missing.')
    }
    context = {
      ...context,
      municipality: {
        ...context.municipality,
        enabledFeatureKeys: [servicesFeatureDefinition.key],
      },
    }

    await expect(
      call(servicesRouter.section, { slug: section.slug }, { context }),
    ).resolves.toMatchObject({
      relatedNews: [],
      relatedDocuments: [],
    })
    await expect(
      call(
        servicesRouter.get,
        {
          sectionSlug: item.section.slug,
          serviceSlug: item.slug,
        },
        { context },
      ),
    ).resolves.toMatchObject({
      providers: [],
      relatedDocuments: [],
      rateRegulationDocuments: [],
    })

    context = {
      ...context,
      actor: actorWith([servicesFeatureDefinition.permissions.read]),
    }
    await expect(
      call(servicesRouter.admin.references, {}, { context }),
    ).resolves.toMatchObject({
      dependencies: {
        communityStructureEnabled: false,
        enterprisesRegistryEnabled: false,
        newsEnabled: false,
        documentsEnabled: false,
      },
      communityStructureUnits: [],
      enterprises: [],
      newsTags: [],
      documentTags: [],
      documents: [],
    })
  })

  it('requires feature enablement and the current municipality organization', async () => {
    await expect(
      call(
        servicesRouter.admin.items.list,
        { page: 1, pageSize: 20 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: {
        ...actorWith([servicesFeatureDefinition.permissions.read]),
        organizationId: 'org_other_hromada',
      },
    }
    await expect(
      call(
        servicesRouter.admin.items.list,
        { page: 1, pageSize: 20 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      municipality: {
        ...context.municipality,
        enabledFeatureKeys: [],
      },
    }
    await expect(
      call(servicesRouter.catalog, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })
})
