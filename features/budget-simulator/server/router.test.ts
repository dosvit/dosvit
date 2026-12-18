import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { budgetSimulatorFeatureDefinition } from '../definition'
import type { BudgetSimulatorServerContext } from './context'
import { createInMemoryBudgetSimulatorRepository } from './in-memory-repository'
import type { InMemoryBudgetSimulatorRepository } from './repository'
import { budgetSimulatorRouter } from './router'
import { createBudgetSimulatorTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createBudgetSimulatorTestFixture(
  municipalityId,
  new Date('2026-01-01T00:00:00.000Z'),
)
const actorWith = (
  scopes: readonly string[],
  organization = organizationId,
) => ({
  actorId: '98000000-0000-4000-8000-000000000099',
  displayName: 'Вигадана адміністраторка',
  subject: 'fictional-admin',
  organizationId: organization,
  scopes,
})

let repository: InMemoryBudgetSimulatorRepository
let context: BudgetSimulatorServerContext

beforeEach(() => {
  repository = createInMemoryBudgetSimulatorRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [budgetSimulatorFeatureDefinition.key],
    },
    requestId: 'request-budget-simulator-router',
    now: new Date('2026-01-02T00:00:00.000Z'),
    budgetSimulatorRepository: repository,
  }
})

describe('Budget Simulator router', () => {
  it('serves the safe external presentation publicly', async () => {
    await expect(
      call(budgetSimulatorRouter.public.page, {}, { context }),
    ).resolves.toMatchObject({
      presentation: {
        status: 'external-link-only',
        providerHost: 'simulator.cost.ua',
        embedAllowed: false,
      },
    })
  })

  it('returns not found when the feature is disabled', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(budgetSimulatorRouter.public.page, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })

  it('requires a same-organization admin scope', async () => {
    await expect(
      call(budgetSimulatorRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 })

    context = {
      ...context,
      actor: actorWith([]),
    }
    await expect(
      call(budgetSimulatorRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })

    context = {
      ...context,
      actor: actorWith(
        [budgetSimulatorFeatureDefinition.permissions.read],
        'org_other',
      ),
    }
    await expect(
      call(budgetSimulatorRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })

    context = {
      ...context,
      actor: actorWith([budgetSimulatorFeatureDefinition.permissions.read]),
    }
    await expect(
      call(budgetSimulatorRouter.admin.overview, {}, { context }),
    ).resolves.toMatchObject({ settings: fixture.settings })
  })

  it('maps revision conflicts and audits successful writes', async () => {
    context = {
      ...context,
      actor: actorWith([budgetSimulatorFeatureDefinition.permissions.read]),
    }
    await expect(
      call(
        budgetSimulatorRouter.admin.updateSettings,
        { expectedRevision: fixture.settings.revision, providerPath: null },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })

    context = {
      ...context,
      actor: actorWith([budgetSimulatorFeatureDefinition.permissions.write]),
    }
    await expect(
      call(
        budgetSimulatorRouter.admin.updateSettings,
        { expectedRevision: 999, providerPath: null },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })

    const updated = await call(
      budgetSimulatorRouter.admin.updateSettings,
      {
        expectedRevision: fixture.settings.revision,
        providerPath: null,
      },
      { context },
    )
    expect(updated).toMatchObject({ providerPath: null, revision: 3 })
    expect(repository.listAuditEvents()).toHaveLength(1)
  })
})
