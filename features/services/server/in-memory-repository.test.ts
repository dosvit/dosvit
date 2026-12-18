import { serviceSectionAdminListSchema } from '@dosvit/contracts/services'
import { describe, expect, it } from 'vitest'

import { createInMemoryServicesRepository } from './in-memory-repository'
import type {
  PreparedCitizenServiceWrite,
  PreparedServiceSectionWrite,
  ServicesMutation,
} from './repository'
import { createServicesTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createServicesTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const mutation: ServicesMutation = {
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    municipalityId,
    subject: 'user_test_hromada',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'request_services_repository_test',
  occurredAt: new Date('2026-01-20T12:00:00.000Z'),
}

const sectionInput = (
  section = fixture.sections[0],
): PreparedServiceSectionWrite => {
  if (!section) {
    throw new Error('Fixture section is missing.')
  }
  return {
    slug: section.slug,
    title: section.title,
    welcome: structuredClone(section.welcome),
    welcomeHtml: section.welcomeHtml,
    iconKey: section.iconKey,
    sortOrder: section.sortOrder,
    parentId: section.parentId,
    responsible: section.responsible ? { ...section.responsible } : null,
    newsTagId: section.newsTagId,
    documentTagId: section.documentTagId,
  }
}

const itemInput = (item = fixture.items[0]): PreparedCitizenServiceWrite => {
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
    bodyHtml: item.bodyHtml,
    instructions: structuredClone(item.instructions),
    instructionsHtml: item.instructionsHtml,
    serviceTerm: item.serviceTerm,
    refusal: structuredClone(item.refusal),
    refusalHtml: item.refusalHtml,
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

describe('in-memory Services repository', () => {
  it('projects contract-valid section summaries for admin lists', async () => {
    const repository = createInMemoryServicesRepository(fixture)
    const result = await repository.listSections({ page: 1, pageSize: 20 })

    expect(() => serviceSectionAdminListSchema.parse(result)).not.toThrow()
    expect(result.items[0]).not.toHaveProperty('responsible')
    expect(result.items[0]).not.toHaveProperty('newsTagId')
    expect(result.items[0]).not.toHaveProperty('documentTagId')
  })

  it('projects only fully published canonical routes', async () => {
    const repository = createInMemoryServicesRepository(fixture)
    const catalog = await repository.catalog()
    const internal = fixture.items.find(
      (item) => item.kind === 'internal' && item.state === 'published',
    )
    if (!internal?.slug) {
      throw new Error('Published internal fixture service is missing.')
    }

    expect(catalog.sections).toHaveLength(2)
    expect(
      catalog.sections.flatMap((root) => [
        ...root.services,
        ...root.children.flatMap((child) => child.services),
      ]),
    ).toHaveLength(2)
    await expect(
      repository.findPublic(internal.section.slug, internal.slug),
    ).resolves.toMatchObject({
      id: internal.id,
      ratesUpdatedAt: '2026-01-01T01:00:00.000Z',
      templates: [expect.objectContaining({ id: internal.templates[0]?.id })],
    })
    await expect(
      repository.findPublic('fabricated-section', internal.slug),
    ).resolves.toBeNull()

    for (const hidden of fixture.items.filter(
      (item) => item.state !== 'published',
    )) {
      if (hidden.slug) {
        await expect(
          repository.findPublic(hidden.section.slug, hidden.slug),
        ).resolves.toBeNull()
      }
    }
  })

  it('authorizes downloads through a published template relation', async () => {
    const repository = createInMemoryServicesRepository(fixture)
    const template = fixture.items[0]?.templates[0]
    const draft = fixture.items.find((item) => item.state === 'draft')
    if (!template || !draft) {
      throw new Error('Fixture template or draft is missing.')
    }

    await expect(
      repository.findPublicTemplate(template.id),
    ).resolves.toMatchObject({
      relationId: template.id,
      objectId: template.objectId,
      objectKey: expect.stringContaining('/services/'),
    })
    await expect(
      repository.findPublicTemplate(template.objectId),
    ).resolves.toBeNull()
    await expect(repository.findPublicTemplate(draft.id)).resolves.toBeNull()
  })

  it('rejects a third hierarchy level and preserves state when audit fails', async () => {
    const child = fixture.sections.find((section) => section.parentId)
    if (!child) {
      throw new Error('Fixture child section is missing.')
    }
    const repository = createInMemoryServicesRepository(fixture)
    await expect(
      repository.createSection(
        {
          ...sectionInput(child),
          slug: 'third-level',
          parentId: child.id,
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'invalid-hierarchy' })

    const failing = createInMemoryServicesRepository(fixture, async () => {
      throw new Error('audit unavailable')
    })
    await expect(
      failing.updateSection(
        child.id,
        { ...sectionInput(child), title: 'Не повинно зберегтися' },
        mutation,
      ),
    ).rejects.toThrow('audit unavailable')
    await expect(failing.findSection(child.id)).resolves.toMatchObject({
      title: child.title,
    })
    expect(failing.listAuditEvents()).toHaveLength(0)
  })

  it('replaces nested collections atomically and preserves relation IDs', async () => {
    const original = fixture.items[0]
    if (!original) {
      throw new Error('Fixture item is missing.')
    }
    const repository = createInMemoryServicesRepository(fixture)
    const result = await repository.updateItem(
      original.id,
      {
        ...itemInput(original),
        title: 'Оновлена тестова послуга',
        rates: original.rates
          .slice()
          .reverse()
          .map(
            (
              { createdAt: _createdAt, updatedAt: _updatedAt, ...rate },
              index,
            ) => ({
              ...rate,
              sortOrder: index * 10,
            }),
          ),
      },
      mutation,
    )

    expect(result).toMatchObject({
      kind: 'saved',
      item: {
        title: 'Оновлена тестова послуга',
        rates: [
          { id: original.rates[1]?.id, sortOrder: 0 },
          { id: original.rates[0]?.id, sortOrder: 10 },
        ],
        templates: [{ id: original.templates[0]?.id }],
      },
    })
    expect(repository.listAuditEvents()).toHaveLength(1)
  })

  it('enforces lifecycle and archived-only removal', async () => {
    const draft = fixture.items.find((item) => item.state === 'draft')
    if (!draft) {
      throw new Error('Fixture draft is missing.')
    }
    const repository = createInMemoryServicesRepository(fixture)

    await expect(repository.removeItem(draft.id, mutation)).resolves.toEqual({
      kind: 'invalid-state',
    })
    await expect(
      repository.publishItem(draft.id, mutation),
    ).resolves.toMatchObject({ kind: 'saved', item: { state: 'published' } })
    await expect(
      repository.archiveItem(draft.id, mutation),
    ).resolves.toMatchObject({ kind: 'saved', item: { state: 'archived' } })
    await expect(repository.removeItem(draft.id, mutation)).resolves.toEqual({
      kind: 'removed',
      id: draft.id,
    })
  })
})
