import { describe, expect, it } from 'vitest'

import { createInMemoryBudgetSimulatorRepository } from './in-memory-repository'
import { createBudgetSimulatorTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createBudgetSimulatorTestFixture(
  municipalityId,
  new Date('2026-01-01T00:00:00.000Z'),
)
const mutation = {
  actor: {
    id: '98000000-0000-4000-8000-000000000099',
    municipalityId,
    subject: 'fictional-admin',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'request-budget-simulator-test',
  occurredAt: new Date('2026-01-02T00:00:00.000Z'),
}

describe('in-memory Budget Simulator repository', () => {
  it('serves a fixed-origin external fallback', async () => {
    const repository = createInMemoryBudgetSimulatorRepository(fixture)
    await expect(repository.page()).resolves.toMatchObject({
      presentation: {
        status: 'external-link-only',
        externalUrl: 'https://simulator.cost.ua/fictional-test-hromada/',
        embedAllowed: false,
      },
    })
  })

  it('updates optimistically and records a bounded audit event', async () => {
    const repository = createInMemoryBudgetSimulatorRepository(fixture)
    await expect(
      repository.updateSettings(
        { expectedRevision: 999, providerPath: null },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'revision-conflict' })

    await expect(
      repository.updateSettings(
        {
          expectedRevision: fixture.settings.revision,
          providerPath: 'fictional-replacement',
        },
        mutation,
      ),
    ).resolves.toMatchObject({
      kind: 'updated',
      value: { providerPath: 'fictional-replacement', revision: 3 },
    })
    expect(repository.listAuditEvents()).toEqual([
      expect.objectContaining({
        action: 'budget-simulator.settings.updated',
        details: {
          previousRevision: 2,
          revision: 3,
          previousProviderPath: 'fictional-test-hromada',
          providerPath: 'fictional-replacement',
        },
      }),
    ])
  })
})
