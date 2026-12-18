import type { OpenBudgetReplacePeriodInput } from '@dosvit/contracts/open-budget'
import { beforeEach, describe, expect, it } from 'vitest'

import { createInMemoryOpenBudgetRepository } from './in-memory-repository'
import type { OpenBudgetMutation } from './model'
import type { InMemoryOpenBudgetRepository } from './repository'
import { createOpenBudgetTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createOpenBudgetTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const mutation: OpenBudgetMutation = {
  actor: {
    id: '77000000-0000-4000-8000-000000000099',
    municipalityId,
    subject: 'fictional-admin',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'request-open-budget-repository',
  occurredAt: new Date('2026-02-01T00:00:00.000Z'),
}

let repository: InMemoryOpenBudgetRepository

beforeEach(() => {
  repository = createInMemoryOpenBudgetRepository(fixture, {
    createId: () => '77000000-0000-4000-8000-000000000003',
  })
})

describe('in-memory Open Budget repository', () => {
  it('returns only exact local points in the requested inclusive range', async () => {
    const page = await repository.publicPage({
      from: { year: 2025, quarter: 4 },
      to: { year: 2025, quarter: 4 },
    })
    expect(page.officialProjection).toBeNull()
    expect(page.attachments).toEqual([
      expect.objectContaining({
        objectId: fixture.attachments[0]?.objectId,
        sort: 0,
      }),
    ])
    expect(page.classifiers).toHaveLength(2)
    const values = page.classifiers.flatMap((classifier) =>
      classifier.entries.flatMap((entry) => entry.values),
    )
    expect(values.every((value) => value.period.quarter === 4)).toBe(true)
    expect(
      page.classifiers.find(({ type }) => type === 'income')?.entries[0]
        ?.values[0]?.plan,
    ).toBe('1350000.75')
  })

  it('serves the selected normalized official projection without local rows', async () => {
    const sparse = createOpenBudgetTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана Веселка',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    repository = createInMemoryOpenBudgetRepository(sparse)
    const page = await repository.publicPage({})
    expect(page.classifiers).toEqual([])
    expect(page.officialProjection?.budgetId).toBe(
      sparse.settings.officialBudgetId,
    )
    expect(page.officialProjection).not.toHaveProperty('sourcePayloadSha256')
  })

  it('uses optimistic settings revisions and audits before swapping state', async () => {
    await expect(
      repository.updateSettings(
        {
          expectedRevision: fixture.settings.revision,
          mode: 'local',
          officialBudgetId: null,
          titleText: null,
          relatedDocumentsTagId: null,
          responsibleUnitId: null,
          showParticipationBudget: false,
          attachmentObjectIds: ['77000000-0000-4000-8000-000000000099'],
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'invalid-attachment' })
    await expect(
      repository.updateSettings(
        {
          expectedRevision: 99,
          mode: 'local',
          officialBudgetId: null,
          titleText: null,
          relatedDocumentsTagId: null,
          responsibleUnitId: null,
          showParticipationBudget: false,
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'revision-conflict' })

    const saved = await repository.updateSettings(
      {
        expectedRevision: fixture.settings.revision,
        mode: 'local',
        officialBudgetId: null,
        titleText: 'Оновлений вигаданий бюджет',
        relatedDocumentsTagId: null,
        responsibleUnitId: null,
        showParticipationBudget: false,
      },
      mutation,
    )
    expect(saved).toMatchObject({
      kind: 'saved',
      value: { revision: fixture.settings.revision + 1 },
    })
    expect(repository.listAuditEvents()).toHaveLength(1)
  })

  it('atomically creates, replaces, and deletes a whole quarter', async () => {
    const classifier = fixture.classifiers[0]
    const entry = classifier?.entries[0]
    if (!classifier || !entry) {
      throw new Error('Rich fixture is incomplete.')
    }
    const command: OpenBudgetReplacePeriodInput = {
      period: { year: 2026, quarter: 1 },
      expectedRevision: null,
      classifiers: [
        {
          id: classifier.id,
          type: classifier.type,
          code: classifier.code,
          name: classifier.name,
          alias: classifier.alias,
          isDefault: classifier.isDefault,
          isTotal: classifier.isTotal,
          isProfitable: classifier.isProfitable,
          sortOrder: classifier.sortOrder,
          entries: [
            {
              id: entry.id,
              code: entry.code,
              name: entry.name,
              groupCode: entry.groupCode,
              groupName: entry.groupName,
              isTransfer: entry.isTransfer,
              sortOrder: entry.sortOrder,
              plan: '9007199254740993.125',
              fact: '9007199254740992.875',
            },
          ],
        },
      ],
    }
    const created = await repository.replaceLocalPeriod(command, mutation)
    expect(created).toMatchObject({
      kind: 'saved',
      value: { period: { revision: 0 }, valueCount: 1 },
    })
    if (created.kind !== 'saved') {
      throw new Error('Period was not created.')
    }
    await expect(
      repository.replaceLocalPeriod(command, mutation),
    ).resolves.toEqual({ kind: 'revision-conflict' })
    const deleted = await repository.deleteLocalPeriod(
      { id: created.value.period.id, expectedRevision: 0 },
      mutation,
    )
    expect(deleted).toEqual({ kind: 'saved', value: { deleted: true } })
    expect(repository.listAuditEvents()).toHaveLength(2)
    expect(
      (await repository.publicPage({})).availablePeriods.some(
        (period) => period.id === created.value.period.id,
      ),
    ).toBe(false)
  })
})
