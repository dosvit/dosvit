import { describe, expect, it } from 'vitest'

import { createInMemoryParticipationBudgetRepository } from './in-memory-repository'
import { createParticipationBudgetTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createParticipationBudgetTestFixture(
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
  requestId: 'request-participation-budget-test',
  occurredAt: new Date('2026-01-02T00:00:00.000Z'),
}

describe('in-memory Participation Budget repository', () => {
  it('serves a bounded retained provider summary', async () => {
    const repository = createInMemoryParticipationBudgetRepository(fixture)
    await expect(repository.page()).resolves.toMatchObject({
      presentation: {
        status: 'cached-summary',
        snapshot: { projectsCount: 17, budget: '3250000.00' },
      },
    })
  })

  it('updates optimistically and records a bounded audit event', async () => {
    const repository = createInMemoryParticipationBudgetRepository(fixture)
    await expect(
      repository.updateSettings(
        { expectedRevision: 999, providerBaseUrl: null },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'revision-conflict' })

    await expect(
      repository.updateSettings(
        {
          expectedRevision: fixture.settings.revision,
          providerBaseUrl: 'https://replacement.example.test/',
        },
        mutation,
      ),
    ).resolves.toMatchObject({
      kind: 'updated',
      value: {
        providerBaseUrl: 'https://replacement.example.test/',
        revision: 3,
      },
    })
    expect(repository.listAuditEvents()).toEqual([
      expect.objectContaining({
        action: 'participation-budget.settings.updated',
        details: {
          previousRevision: 2,
          revision: 3,
          previousProviderBaseUrl: 'https://participation.example.test/',
          providerBaseUrl: 'https://replacement.example.test/',
        },
      }),
    ])
    await expect(repository.page()).resolves.toMatchObject({
      presentation: {
        status: 'external-link-only',
        reason: 'provider-changed',
      },
    })
  })
})
