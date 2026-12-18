import { describe, expect, it } from 'vitest'

import { createInMemoryInvestmentProjectsRepository } from './in-memory-repository'
import type { InvestmentProjectMutation } from './repository'
import { prepareInvestmentProjectWrite } from './rich-text-policy'
import { createInvestmentProjectsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createInvestmentProjectsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const today = '2026-01-20' as const
const mutation: InvestmentProjectMutation = {
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    municipalityId,
    subject: 'user_test_hromada',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'investment-projects-repository-test',
  occurredAt: new Date('2026-01-20T12:00:00.000Z'),
}

const category = fixture.categories?.find((item) => item.isActive)
const tag = fixture.tags?.[0]
if (!category || !tag) {
  throw new Error('Investment Projects fixture references are missing.')
}

const draftWrite = prepareInvestmentProjectWrite({
  slug: 'novyi-testovyi-proiekt',
  projectNumber: 'NEW-1',
  title: 'Новий тестовий проєкт',
  introduction: null,
  description: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Новий безпечний опис.' }],
      },
    ],
  },
  keySteps: null,
  categoryId: category.id,
  fundingSourceId: null,
  budgetAmount: '4000000000',
  profitabilityPercent: 10,
  paybackMonths: 60,
  author: null,
  creationOn: '2026-01-20',
  implementationOn: null,
  completionOn: null,
  coverObjectId: null,
  tagIds: [tag.id],
  addresses: [],
  galleryItems: [],
  documents: [],
})

describe('in-memory Investment Projects repository', () => {
  it('combines dimensions with AND and selected progress values with OR', async () => {
    const repository = createInMemoryInvestmentProjectsRepository(fixture)

    await expect(
      repository.listPublic(
        {
          page: 1,
          perPage: 50,
          q: 'Великий',
          categoryIds: [],
          territorialUnitIds: [],
          fundingSourceIds: [],
          progress: ['not_started', 'completed'],
          tagIds: [],
        },
        today,
      ),
    ).resolves.toMatchObject({ total: 0 })

    const matching = await repository.listPublic(
      {
        page: 1,
        perPage: 50,
        q: 'Великий',
        categoryIds: [],
        territorialUnitIds: [],
        fundingSourceIds: [],
        progress: ['implementing', 'completed'],
        tagIds: [],
      },
      today,
    )
    expect(matching.items.map((item) => item.slug)).toEqual([
      'velykyi-testovyi-tsentr',
    ])
  })

  it('uses the same dictionary visibility for public list and detail', async () => {
    const repository = createInMemoryInvestmentProjectsRepository(fixture)
    const list = await repository.listPublic(
      {
        page: 1,
        perPage: 50,
        categoryIds: [],
        territorialUnitIds: [],
        fundingSourceIds: [],
        progress: [],
        tagIds: [],
      },
      today,
    )

    expect(list.total).toBe(3)
    for (const slug of [
      'skhovanyi-katehoriieiu',
      'skhovanyi-finansuvanniam',
      'maibutnia-chernetka',
      'arkhivnyi-zavershenyi',
    ]) {
      await expect(repository.findPublic(slug, today)).resolves.toBeNull()
    }
  })

  it('keeps a failed audit append from changing business state', async () => {
    const existing = fixture.projects?.find(
      (project) => project.lifecycle === 'draft',
    )
    if (!existing) {
      throw new Error('Draft Investment Project fixture is missing.')
    }
    const repository = createInMemoryInvestmentProjectsRepository(fixture, {
      appendAuditEvent: async () => {
        throw new Error('audit unavailable')
      },
    })

    await expect(
      repository.publishProject(
        existing.id,
        existing.revision,
        mutation,
        today,
      ),
    ).rejects.toThrow('audit unavailable')
    await expect(
      repository.findAdmin(existing.id, today),
    ).resolves.toMatchObject({
      lifecycle: 'draft',
      revision: existing.revision,
    })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('creates a lossless-budget draft and records immutable attribution', async () => {
    const generatedIds = ['81000000-0000-4000-8000-000000000201']
    const repository = createInMemoryInvestmentProjectsRepository(fixture, {
      createId: () => {
        const id = generatedIds.shift()
        if (!id) {
          throw new Error('Unexpected generated fixture identity.')
        }
        return id
      },
    })

    const result = await repository.createProject(draftWrite, mutation, today)
    expect(result).toMatchObject({
      kind: 'saved',
      project: {
        budgetAmount: '4000000000',
        lifecycle: 'draft',
        revision: 0,
      },
    })
    expect(repository.listAuditEvents()).toMatchObject([
      {
        actor: {
          municipalityId,
          organizationId: 'org_test_hromada',
        },
        requestId: mutation.requestId,
        action: 'invest-projects.project.created',
      },
    ])
  })

  it('rejects a ready-looking object owned by another municipality', async () => {
    const foreignObject = {
      id: '81000000-0000-4000-8000-000000000299',
      originalName: 'foreign.png',
      mediaType: 'image/png',
      sizeBytes: 68,
      downloadUrl: null,
      imageUrl: null,
      municipalityId: '00000000-0000-4000-8000-000000000101',
      ownerFeature: 'invest-projects',
      isReady: true,
    }
    const repository = createInMemoryInvestmentProjectsRepository({
      ...fixture,
      storedObjects: [...(fixture.storedObjects ?? []), foreignObject],
    })

    await expect(
      repository.createProject(
        { ...draftWrite, coverObjectId: foreignObject.id },
        mutation,
        today,
      ),
    ).resolves.toEqual({ kind: 'object-not-ready' })
  })

  it('computes an explicit non-archived statistics population losslessly', async () => {
    const repository = createInMemoryInvestmentProjectsRepository(fixture)
    const statistics = await repository.statistics(false, today)

    expect(statistics).toMatchObject({
      population: 'non_archived',
      total: 6,
      published: 5,
      draft: 1,
      totalBudgetAmount: '3002525000',
      progress: {
        notStarted: 4,
        implementing: 1,
        completed: 1,
      },
      geographyRule: 'distinct-projects-per-territorial-unit-or-city',
    })
    expect(
      statistics.territorialUnits.find((item) => item.key.startsWith('city:')),
    ).toMatchObject({ label: 'Ручне Тестове', count: 1 })
  })
})
