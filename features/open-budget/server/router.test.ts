import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { openBudgetFeatureDefinition } from '../definition'
import type { OpenBudgetServerContext } from './context'
import { createInMemoryOpenBudgetRepository } from './in-memory-repository'
import type { InMemoryOpenBudgetRepository } from './repository'
import { openBudgetRouter } from './router'
import { createOpenBudgetTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createOpenBudgetTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const actorWith = (
  scopes: readonly string[],
  organization = organizationId,
) => ({
  actorId: '77000000-0000-4000-8000-000000000099',
  displayName: 'Вигадана адміністраторка',
  subject: 'fictional-admin',
  organizationId: organization,
  scopes,
})

let repository: InMemoryOpenBudgetRepository
let context: OpenBudgetServerContext

beforeEach(() => {
  repository = createInMemoryOpenBudgetRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [openBudgetFeatureDefinition.key],
    },
    requestId: 'request-open-budget-router',
    now: new Date('2026-02-01T00:00:00.000Z'),
    openBudgetRepository: repository,
  }
})

describe('Open Budget router', () => {
  it('serves enabled local data publicly', async () => {
    const page = await call(openBudgetRouter.public.page, {}, { context })
    expect(page.settings.mode).toBe('local')
    expect(page.classifiers).toHaveLength(2)
    expect(page.attachments).toEqual([
      expect.objectContaining({ mediaType: 'application/pdf', sort: 0 }),
    ])
  })

  it('signs only a linked public attachment for a short-lived download', async () => {
    const attachment = fixture.attachments[0]
    if (!attachment) throw new Error('Rich fixture attachment is missing')
    context = {
      ...context,
      openBudgetDownloadSigner: {
        createDownloadUrl: async (descriptor, expiresInSeconds) => {
          expect(descriptor.objectKey).toBe(attachment.objectKey)
          expect(expiresInSeconds).toBe(900)
          return 'https://objects.example.test/open-budget?signature=fake'
        },
      },
    }
    await expect(
      call(
        openBudgetRouter.public.downloadAttachment,
        { objectId: attachment.objectId },
        { context },
      ),
    ).resolves.toMatchObject({
      originalName: attachment.originalName,
      expiresAt: '2026-02-01T00:15:00.000Z',
    })
    await expect(
      call(
        openBudgetRouter.public.downloadAttachment,
        { objectId: '77000000-0000-4000-8000-000000000099' },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })

  it('returns not found when the municipality disabled the feature', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(openBudgetRouter.public.page, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 })
  })

  it('requires a same-organization admin scope', async () => {
    context = {
      ...context,
      actor: actorWith(
        [openBudgetFeatureDefinition.permissions.readAdmin],
        'org_different',
      ),
    }
    await expect(
      call(openBudgetRouter.admin.overview, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })
    context = {
      ...context,
      actor: actorWith([openBudgetFeatureDefinition.permissions.readAdmin]),
    }
    await expect(
      call(openBudgetRouter.admin.overview, {}, { context }),
    ).resolves.toMatchObject({ classifierCount: 2 })
  })

  it('maps optimistic conflicts and records authenticated audit writes', async () => {
    context = {
      ...context,
      actor: actorWith([openBudgetFeatureDefinition.permissions.configure]),
    }
    await expect(
      call(
        openBudgetRouter.admin.updateSettings,
        {
          expectedRevision: 99,
          mode: 'local',
          officialBudgetId: null,
          titleText: null,
          relatedDocumentsTagId: null,
          responsibleUnitId: null,
          showParticipationBudget: false,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', status: 409 })

    const updated = await call(
      openBudgetRouter.admin.updateSettings,
      {
        expectedRevision: fixture.settings.revision,
        mode: 'local',
        officialBudgetId: null,
        titleText: 'Оновлений бюджет',
        relatedDocumentsTagId: null,
        responsibleUnitId: null,
        showParticipationBudget: false,
        attachmentObjectIds: [],
      },
      { context },
    )
    expect(updated.revision).toBe(fixture.settings.revision + 1)
    expect(repository.listAuditEvents()).toHaveLength(1)
    expect((await repository.adminOverview()).attachments).toEqual([])
    expect(repository.listAuditEvents()[0]).toMatchObject({
      details: {
        previousAttachmentObjectIds: [fixture.attachments[0]?.objectId],
        currentAttachmentObjectIds: [],
      },
    })
  })

  it('queues an official-source synchronization with the tenant request identity', async () => {
    const requests: unknown[] = []
    context = {
      ...context,
      actor: actorWith([openBudgetFeatureDefinition.permissions.manageData]),
      openBudgetSyncPublisher: {
        requestOfficialSync: async (input) => {
          requests.push(input)
        },
      },
    }

    await expect(
      call(openBudgetRouter.admin.requestOfficialSync, {}, { context }),
    ).resolves.toEqual({ queued: true })
    expect(requests).toEqual([
      {
        municipalityId,
        idempotencyKey: 'request-open-budget-router',
      },
    ])
  })

  it('reports an unavailable synchronization worker without claiming success', async () => {
    context = {
      ...context,
      actor: actorWith([openBudgetFeatureDefinition.permissions.manageData]),
    }
    await expect(
      call(openBudgetRouter.admin.requestOfficialSync, {}, { context }),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 })
  })
})
