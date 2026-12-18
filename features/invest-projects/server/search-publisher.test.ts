import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { investmentProjectsFeatureDefinition } from '../definition'
import type {
  InvestmentProjectsSearchPublisher,
  InvestmentProjectsServerContext,
} from './context'
import { createInMemoryInvestmentProjectsRepository } from './in-memory-repository'
import { investmentProjectsRouter } from './router'
import { createInvestmentProjectsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const now = new Date('2026-01-20T12:00:00.000Z')
const fixture = createInvestmentProjectsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const createProjectionPublisherMock = () =>
  vi.fn<InvestmentProjectsSearchPublisher['requestProjectProjection']>(
    async () => undefined,
  )
const createRebuildPublisherMock = () =>
  vi.fn<InvestmentProjectsSearchPublisher['requestInvestmentProjectsRebuild']>(
    async () => undefined,
  )

let context: InvestmentProjectsServerContext
let requestProjectProjection: ReturnType<typeof createProjectionPublisherMock>
let requestInvestmentProjectsRebuild: ReturnType<
  typeof createRebuildPublisherMock
>

beforeEach(() => {
  requestProjectProjection = createProjectionPublisherMock()
  requestInvestmentProjectsRebuild = createRebuildPublisherMock()
  context = {
    actor: {
      actorId: '00000000-0000-4000-8000-000000000003',
      displayName: 'Вигадана адміністраторка',
      subject: 'user_test_hromada',
      organizationId,
      scopes: [
        investmentProjectsFeatureDefinition.permissions.publish,
        investmentProjectsFeatureDefinition.permissions.dictionaries,
      ],
    },
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [investmentProjectsFeatureDefinition.key],
    },
    requestId: 'investment-projects-search-test',
    now,
    investmentProjectsRepository:
      createInMemoryInvestmentProjectsRepository(fixture),
    investmentProjectsSearchPublisher: {
      requestProjectProjection,
      requestInvestmentProjectsRebuild,
    },
  }
})

describe('Investment Projects search mutation signaling', () => {
  it('requests project reconciliation only after a successful transition', async () => {
    const draft = fixture.projects?.find(
      (project) => project.lifecycle === 'draft',
    )
    if (!draft) throw new Error('Draft Investment Project fixture is missing.')

    await call(
      investmentProjectsRouter.admin.publish,
      { id: draft.id, expectedRevision: draft.revision },
      { context },
    )

    expect(requestProjectProjection).toHaveBeenCalledOnce()
    expect(requestProjectProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'investment-projects-search-test',
      action: 'transition-project',
      targetId: draft.id,
    })

    await expect(
      call(
        investmentProjectsRouter.admin.publish,
        { id: draft.id, expectedRevision: draft.revision },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestProjectProjection).toHaveBeenCalledOnce()
  })

  it('requests a full rebuild only after a successful dictionary change', async () => {
    const category = fixture.categories?.find(
      (item) => item.slug === 'enerhetyka',
    )
    if (!category) {
      throw new Error('Investment Project Category fixture is missing.')
    }

    await call(
      investmentProjectsRouter.admin.categories.deactivate,
      { id: category.id, expectedRevision: category.revision },
      { context },
    )

    expect(requestInvestmentProjectsRebuild).toHaveBeenCalledOnce()
    expect(requestInvestmentProjectsRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'investment-projects-search-test',
      action: 'set-category-active',
      targetId: category.id,
    })

    await expect(
      call(
        investmentProjectsRouter.admin.categories.deactivate,
        { id: category.id, expectedRevision: category.revision },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestInvestmentProjectsRebuild).toHaveBeenCalledOnce()
  })
})
