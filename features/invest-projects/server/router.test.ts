import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { investmentProjectsFeatureDefinition } from '../definition'
import type { InvestmentProjectsServerContext } from './context'
import { createInMemoryInvestmentProjectsRepository } from './in-memory-repository'
import type { InMemoryInvestmentProjectsRepository } from './repository'
import { investmentProjectsRouter } from './router'
import { createInvestmentProjectsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createInvestmentProjectsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const now = new Date('2026-01-20T12:00:00.000Z')

const actorWith = (scopes: readonly string[]) => ({
  actorId: '00000000-0000-4000-8000-000000000003',
  displayName: 'Вигадана адміністраторка',
  subject: 'user_test_hromada',
  organizationId,
  scopes,
})

let repository: InMemoryInvestmentProjectsRepository
let context: InvestmentProjectsServerContext

beforeEach(() => {
  repository = createInMemoryInvestmentProjectsRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [investmentProjectsFeatureDefinition.key],
    },
    requestId: 'investment-projects-router-test',
    now,
    investmentProjectsRepository: repository,
  }
})

describe('Investment Projects router', () => {
  it('returns only public projects and hides known non-public slugs', async () => {
    const list = await call(investmentProjectsRouter.list, {}, { context })
    expect(list.items.map((item) => item.slug)).toEqual([
      'velykyi-testovyi-tsentr',
      'zavershenyi-sohodni',
      'soniachna-stantsiia-test',
    ])

    for (const slug of [
      'skhovanyi-katehoriieiu',
      'skhovanyi-finansuvanniam',
      'maibutnia-chernetka',
      'arkhivnyi-zavershenyi',
    ]) {
      await expect(
        call(investmentProjectsRouter.getBySlug, { slug }, { context }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    }
  })

  it('keeps search and progress as independent filter dimensions', async () => {
    const none = await call(
      investmentProjectsRouter.list,
      {
        q: 'Великий',
        progress: ['not_started', 'completed'],
      },
      { context },
    )
    expect(none.total).toBe(0)

    const one = await call(
      investmentProjectsRouter.list,
      {
        q: 'Великий',
        progress: ['implementing', 'completed'],
      },
      { context },
    )
    expect(one.items.map((item) => item.slug)).toEqual([
      'velykyi-testovyi-tsentr',
    ])
  })

  it('self-excludes the selected facet dimension', async () => {
    const energy = fixture.categories?.find(
      (item) => item.slug === 'enerhetyka',
    )
    if (!energy) {
      throw new Error('Energy Category fixture is missing.')
    }
    const facets = await call(
      investmentProjectsRouter.facets,
      { categoryIds: [energy.id] },
      { context },
    )

    expect(facets.categories.map((item) => item.slug)).toEqual([
      'enerhetyka',
      'infrastruktura',
    ])
  })

  it('distinguishes public not-found from disabled administration', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(investmentProjectsRouter.list, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(investmentProjectsRouter.admin.list, {}, { context }),
    ).rejects.toMatchObject({ code: 'FEATURE_DISABLED' })
  })

  it('requires authentication, organization membership, and explicit scope', async () => {
    await expect(
      call(investmentProjectsRouter.admin.list, {}, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: {
        ...actorWith([investmentProjectsFeatureDefinition.permissions.read]),
        organizationId: 'org_other_hromada',
      },
    }
    await expect(
      call(investmentProjectsRouter.admin.list, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('publishes explicitly and rejects a stale revision', async () => {
    const draft = fixture.projects?.find(
      (project) => project.lifecycle === 'draft',
    )
    if (!draft) {
      throw new Error('Draft Investment Project fixture is missing.')
    }
    context = {
      ...context,
      actor: actorWith([
        investmentProjectsFeatureDefinition.permissions.publish,
      ]),
    }

    const published = await call(
      investmentProjectsRouter.admin.publish,
      { id: draft.id, expectedRevision: draft.revision },
      { context },
    )
    expect(published).toMatchObject({ lifecycle: 'published', revision: 1 })
    await expect(
      call(
        investmentProjectsRouter.admin.publish,
        { id: draft.id, expectedRevision: draft.revision },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('deactivates a Category with impact and immediately hides its projects', async () => {
    const category = fixture.categories?.find(
      (item) => item.slug === 'enerhetyka',
    )
    if (!category) {
      throw new Error('Energy Category fixture is missing.')
    }
    context = {
      ...context,
      actor: actorWith([
        investmentProjectsFeatureDefinition.permissions.dictionaries,
      ]),
    }

    const result = await call(
      investmentProjectsRouter.admin.categories.deactivate,
      { id: category.id, expectedRevision: category.revision },
      { context },
    )
    expect(result).toMatchObject({
      item: { id: category.id, isActive: false, revision: 1 },
      affectedPublishedProjects: 1,
    })
    await expect(
      call(
        investmentProjectsRouter.getBySlug,
        { slug: 'soniachna-stantsiia-test' },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('reports an exact statistics population through read scope', async () => {
    context = {
      ...context,
      actor: actorWith([investmentProjectsFeatureDefinition.permissions.read]),
    }
    const statistics = await call(
      investmentProjectsRouter.admin.statistics,
      {},
      { context },
    )
    expect(statistics).toMatchObject({
      population: 'non_archived',
      total: 6,
      totalBudgetAmount: '3002525000',
    })
  })
})
