import { describe, expect, it } from 'vitest'

import { createInMemoryProzorroTendersRepository } from './in-memory-repository'
import { createProzorroTendersTestFixture } from './test-fixture'

const fixture = createProzorroTendersTestFixture(
  '00000000-0000-4000-8000-000000000001',
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

describe('in-memory Prozorro Tenders repository', () => {
  it('lists only current records and applies exact decimal filters', async () => {
    const repository = createInMemoryProzorroTendersRepository(fixture)
    const result = await repository.listPublic({
      page: 1,
      pageSize: 50,
      sort: 'value-desc',
      ownerIds: [],
      edrpous: [],
      statuses: [],
      statusGroups: [],
      procurementMethodTypes: [],
      valueFrom: '125000.51',
    })

    expect(result.total).toBe(1)
    expect(result.items[0]?.statusGroup).toBe('completed')
    expect(
      result.items.some((tender) => tender.id === fixture.ids.retainedTender),
    ).toBe(false)
  })

  it('aggregates values by status group and currency without Float', async () => {
    const repository = createInMemoryProzorroTendersRepository(fixture)
    const statistics = await repository.publicStatistics({})

    expect(statistics.total).toBe(2)
    expect(statistics.groups.slice(0, 2)).toEqual([
      {
        group: 'active',
        count: 1,
        valueByCurrency: [{ currency: 'UAH', amount: '125000.5' }],
      },
      {
        group: 'completed',
        count: 1,
        valueByCurrency: [{ currency: 'UAH', amount: '250000.25' }],
      },
    ])
  })

  it('audits optimistic settings updates before changing state', async () => {
    const repository = createInMemoryProzorroTendersRepository(fixture)
    const mutation = {
      actor: {
        id: '97000000-0000-4000-8000-000000000099',
        municipalityId: fixture.municipalityId,
        subject: 'fictional-admin',
        organizationId: 'org_test_hromada',
        displayName: 'Вигадана адміністраторка',
      },
      requestId: 'request-prozorro-settings',
      occurredAt: new Date('2026-01-02T00:00:00.000Z'),
    }

    await expect(repository.updateSettings(0, null, mutation)).resolves.toEqual(
      { kind: 'revision-conflict' },
    )
    const saved = await repository.updateSettings(
      fixture.settings.revision,
      null,
      mutation,
    )
    expect(saved).toMatchObject({
      kind: 'saved',
      settings: { relatedDocumentsTagId: null, revision: 2 },
    })
    expect(repository.listSettingsAuditEvents()).toMatchObject([
      {
        action: 'prozorro-tenders.settings.updated',
        details: { previousRevision: 1, revision: 2 },
      },
    ])
  })
})
