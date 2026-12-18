import type {
  AppealCreateMine,
  AppealWriteDocument,
} from '@dosvit/contracts/appeals'
import type {
  PrivateExportRequest,
  PrivateExportWriter,
} from '@dosvit/private-exports'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { appealsFeatureDefinition } from '../definition'
import type { AppealsSearchPublisher, AppealsServerContext } from './context'
import { createInMemoryAppealsRepository } from './in-memory-repository'
import type { InMemoryAppealsRepository } from './repository'
import { appealsRouter } from './router'
import { createAppealsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const now = new Date('2026-08-15T12:00:00.000Z')
let exportRequests: PrivateExportRequest[] = []
const privateExportWriter: PrivateExportWriter = {
  create: async (input) => {
    exportRequests.push(input)
    return {
      objectId: '99000000-0000-4000-8000-000000009999',
      url: `https://storage.example.test/${input.filenameBase}.${input.format}?signed=test`,
      filename: `${input.filenameBase}.${input.format}`,
      mediaType:
        input.format === 'csv'
          ? 'text/csv'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      expiresAt: new Date(
        input.generatedAt.getTime() + 5 * 60_000,
      ).toISOString(),
      sizeBytes: 128,
    }
  },
}
const fixture = createAppealsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const document = (text: string): AppealWriteDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text }],
    },
  ],
})

const actorWith = (
  actorId: string,
  scopes: readonly string[],
  actorOrganizationId = organizationId,
) => ({
  actorId,
  displayName: `Поточний актор ${actorId.slice(-3)}`,
  email: 'current-actor@appeals.example.test',
  phone: '+380000009999',
  subject: `subject_${actorId}`,
  organizationId: actorOrganizationId,
  scopes,
})

const write = (
  overrides: Partial<AppealCreateMine> = {},
): AppealCreateMine => ({
  type: 'proposal',
  topicId: fixture.ids.primaryTopic,
  isPublic: true,
  body: document('Повністю вигаданий текст нового звернення.'),
  address: { kind: 'none' },
  coverObjectId: null,
  gallery: [],
  videos: [],
  documents: [],
  ...overrides,
})

let generatedId = 800
let repository: InMemoryAppealsRepository
let context: AppealsServerContext

beforeEach(() => {
  generatedId = 800
  exportRequests = []
  repository = createInMemoryAppealsRepository(fixture, {
    generateId: () =>
      `99000000-0000-4000-8000-${String(generatedId++).padStart(12, '0')}`,
    privateExportWriter,
  })
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [appealsFeatureDefinition.key],
    },
    requestId: 'request_appeals_test',
    now,
    appealsRepository: repository,
  }
})

describe('Appeals router', () => {
  it('enforces authentication, organization membership, and endpoint scopes', async () => {
    await expect(
      call(appealsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(
      call(appealsRouter.member.createMine, write(), { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: actorWith(
        fixture.ids.owner,
        [appealsFeatureDefinition.permissions.readAdmin],
        'org_other_municipality',
      ),
    }
    await expect(
      call(appealsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(appealsRouter.member.listMine, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, []),
    }
    await expect(
      call(appealsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(appealsRouter.member.createMine, write(), { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('enforces public, owner, other-member, and staff privacy projections', async () => {
    const publicList = await call(appealsRouter.public.list, {}, { context })
    expect(publicList.items.map(({ id }) => id)).toEqual(
      expect.arrayContaining([
        fixture.ids.publicAppeal,
        fixture.ids.resolvedAppeal,
        fixture.ids.staffCreatedAppeal,
      ]),
    )
    expect(publicList.items.map(({ id }) => id)).not.toContain(
      fixture.ids.privateAppeal,
    )
    const publicDetail = await call(
      appealsRouter.public.get,
      { id: fixture.ids.publicAppeal },
      { context },
    )
    expect(publicDetail.publicAddress).toMatchObject({
      displayLabel: 'Неіснуюче місто',
      locality: 'Неіснуюче місто',
    })
    expect(publicDetail.publicAddress?.displayLabel).not.toContain('Макетна')
    await expect(
      call(
        appealsRouter.public.get,
        { id: fixture.ids.privateAppeal },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, []),
    }
    const owned = await call(
      appealsRouter.member.getMine,
      { id: fixture.ids.privateAppeal },
      { context },
    )
    expect(owned).toMatchObject({
      id: fixture.ids.privateAppeal,
      isPublic: false,
      address: null,
    })
    expect(owned).not.toHaveProperty('author')

    context = {
      ...context,
      actor: actorWith(fixture.ids.otherOwner, []),
    }
    await expect(
      call(
        appealsRouter.member.getMine,
        { id: fixture.ids.privateAppeal },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        appealsFeatureDefinition.permissions.readAdmin,
      ]),
    }
    const staffDetail = await call(
      appealsRouter.admin.get,
      { id: fixture.ids.privateAppeal },
      { context },
    )
    expect(staffDetail.author.actorId).toBe(fixture.ids.owner)
    expect(staffDetail.body).toEqual(expect.objectContaining({ type: 'doc' }))
  })

  it('fails closed for a disabled municipality while retaining repository rows', async () => {
    const disabledFixture = createAppealsTestFixture(
      '00000000-0000-4000-8000-000000000201',
      'Вигадана громада Обрій',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const disabledRepository = createInMemoryAppealsRepository(disabledFixture)
    const disabledContext: AppealsServerContext = {
      ...context,
      actor: actorWith(disabledFixture.ids.owner, [
        appealsFeatureDefinition.permissions.readAdmin,
      ]),
      municipality: {
        id: disabledFixture.municipalityId,
        organizationId,
        enabledFeatureKeys: [],
      },
      appealsRepository: disabledRepository,
    }

    await expect(
      call(appealsRouter.public.overview, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(appealsRouter.member.listMine, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(appealsRouter.admin.list, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'FEATURE_DISABLED' })
    expect(disabledRepository.listRetainedAppeals()).toHaveLength(1)
  })

  it('isolates sparse municipality visibility, references, and number sequence', async () => {
    const sparse = createAppealsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана громада Веселка',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const sparseRepository = createInMemoryAppealsRepository(sparse, {
      generateId: () =>
        `97000000-0000-4000-8000-${String(generatedId++).padStart(12, '0')}`,
    })
    let sparseContext: AppealsServerContext = {
      ...context,
      actor: null,
      municipality: {
        id: sparse.municipalityId,
        organizationId,
        enabledFeatureKeys: [appealsFeatureDefinition.key],
      },
      appealsRepository: sparseRepository,
    }

    await expect(
      call(appealsRouter.public.list, {}, { context: sparseContext }),
    ).resolves.toMatchObject({ total: 0 })
    sparseContext = {
      ...sparseContext,
      actor: actorWith(sparse.ids.staff, [
        appealsFeatureDefinition.permissions.readAdmin,
      ]),
    }
    const retained = await call(
      appealsRouter.admin.get,
      { id: sparse.ids.publicAppeal },
      { context: sparseContext },
    )
    expect(retained.responsible).toMatchObject({
      unit: null,
      title: 'Історичний вигаданий підрозділ',
      isHistorical: true,
    })

    sparseContext = {
      ...sparseContext,
      actor: actorWith(sparse.ids.owner, [
        appealsFeatureDefinition.permissions.submit,
      ]),
    }
    await expect(
      call(
        appealsRouter.member.createMine,
        {
          ...write(),
          topicId: sparse.ids.primaryTopic,
          body: document('Нове звернення окремої вигаданої громади.'),
        },
        { context: sparseContext },
      ),
    ).resolves.toMatchObject({ number: 'ЗВ-000002' })
    expect(sparseRepository.listRetainedAppeals()).toHaveLength(2)
    expect(repository.listRetainedAppeals()).toHaveLength(4)
  })

  it('derives citizen identity, source, number, status, and audit under concurrent creates', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        appealsFeatureDefinition.permissions.submit,
      ]),
    }
    const unsafeText = '<script>alert(1)</script> Вигаданий зміст.'
    const [first, second] = await Promise.all([
      call(
        appealsRouter.member.createMine,
        write({ body: document(unsafeText) }),
        { context },
      ),
      call(appealsRouter.member.createMine, write({ type: 'application' }), {
        context: { ...context, requestId: 'request_appeals_test_second' },
      }),
    ])

    expect(new Set([first.number, second.number])).toEqual(
      new Set(['ЗВ-000005', 'ЗВ-000006']),
    )
    expect(first).toMatchObject({
      source: 'citizen',
      status: { id: fixture.ids.submittedStatus },
      revision: 0,
    })
    expect(first.bodyHtml).toContain('&lt;script&gt;')
    expect(
      repository.listRetainedAppeals().find(({ id }) => id === first.id),
    ).toMatchObject({
      author: {
        actorId: fixture.ids.owner,
        displayName: `Поточний актор ${fixture.ids.owner.slice(-3)}`,
      },
      submittedBy: { actorId: fixture.ids.owner },
      history: [
        { fromStatus: null, toStatus: { id: fixture.ids.submittedStatus } },
      ],
    })
    expect(
      repository
        .listAuditEvents()
        .slice(-2)
        .map(({ action }) => action),
    ).toEqual(['appeals.created', 'appeals.created'])
    expect(repository.listAuditEvents().at(-1)).not.toHaveProperty(
      'details.body',
    )
  })

  it('records represented member and acting staff on staff-created Appeals', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        appealsFeatureDefinition.permissions.moderate,
      ]),
    }
    const created = await call(
      appealsRouter.admin.createForMember,
      {
        ...write({ type: 'complaint' }),
        memberProfileId: fixture.ids.otherOwnerProfile,
      },
      { context },
    )

    expect(created).toMatchObject({
      source: 'admin',
      status: { id: fixture.ids.submittedStatus },
      author: { actorId: fixture.ids.otherOwner },
      submittedBy: { actorId: fixture.ids.staff },
    })
    expect(repository.listAuditEvents().at(-1)).toMatchObject({
      details: { representedActorId: fixture.ids.otherOwner },
    })
  })

  it('enforces optimistic allowed transitions and response/responsible requirements', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        appealsFeatureDefinition.permissions.moderate,
      ]),
    }
    const base = {
      id: fixture.ids.privateAppeal,
      expectedRevision: 0,
      reason: 'Вигадана причина переходу.',
      response: null,
      responsible: null,
    }
    await expect(
      call(
        appealsRouter.admin.transition,
        { ...base, targetStatusId: fixture.ids.resolvedStatus },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const reviewing = await call(
      appealsRouter.admin.transition,
      { ...base, targetStatusId: fixture.ids.inReviewStatus },
      { context },
    )
    expect(reviewing).toMatchObject({ revision: 1 })
    expect(reviewing.history.at(-1)).toMatchObject({
      fromStatus: { id: fixture.ids.submittedStatus },
      toStatus: { id: fixture.ids.inReviewStatus },
      actor: { actorId: fixture.ids.staff },
    })
    await expect(
      call(
        appealsRouter.admin.transition,
        { ...base, targetStatusId: fixture.ids.inReviewStatus },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        appealsRouter.admin.transition,
        {
          ...base,
          expectedRevision: 1,
          targetStatusId: fixture.ids.resolvedStatus,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const resolved = await call(
      appealsRouter.admin.transition,
      {
        ...base,
        expectedRevision: 1,
        targetStatusId: fixture.ids.resolvedStatus,
        response: document('Вигадана остаточна відповідь.'),
        responsible: {
          kind: 'community-structure-unit',
          id: fixture.communityStructureUnits[0]?.id ?? '',
        },
      },
      { context },
    )
    expect(resolved).toMatchObject({
      revision: 2,
      status: { behavior: 'resolved' },
      responsible: { isHistorical: false },
      responseHtml: '<p>Вигадана остаточна відповідь.</p>',
    })
    expect(resolved.history).toHaveLength(3)
    expect(resolved.history.at(-1)?.toStatus.id).toBe(resolved.status.id)
  })

  it('validates object ownership and scopes every download path', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        appealsFeatureDefinition.permissions.submit,
      ]),
    }
    await expect(
      call(
        appealsRouter.member.createMine,
        write({ coverObjectId: fixture.ids.wrongFeatureObject }),
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const created = await call(
      appealsRouter.member.createMine,
      write({ coverObjectId: fixture.ids.readyImageObject }),
      { context },
    )
    const relationId = created.media.cover?.relationId
    if (!relationId) {
      throw new Error('Created cover relation is missing.')
    }
    await expect(
      call(appealsRouter.public.download, { relationId }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(appealsRouter.member.downloadMine, { relationId }, { context }),
    ).resolves.toMatchObject({
      filename: 'fictional-cover.jpg',
      mediaType: 'image/jpeg',
    })

    context = {
      ...context,
      actor: actorWith(fixture.ids.otherOwner, []),
    }
    await expect(
      call(appealsRouter.member.downloadMine, { relationId }, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('enforces the aggregate 10 MiB attachment limit on the server', async () => {
    const aggregateLimitFixture = {
      ...fixture,
      storedObjects: fixture.storedObjects.map((object) =>
        object.originalName === 'fictional-cover.jpg' ||
        object.originalName === 'fictional-gallery.png'
          ? { ...object, byteSize: 6 * 1_024 * 1_024 }
          : object,
      ),
    }
    const cover = aggregateLimitFixture.storedObjects.find(
      ({ originalName }) => originalName === 'fictional-cover.jpg',
    )
    const gallery = aggregateLimitFixture.storedObjects.find(
      ({ originalName }) => originalName === 'fictional-gallery.png',
    )
    if (!cover || !gallery) {
      throw new Error('Aggregate-limit fixture objects are missing.')
    }
    const aggregateRepository = createInMemoryAppealsRepository(
      aggregateLimitFixture,
      {
        generateId: () =>
          `99000000-0000-4000-8000-${String(generatedId++).padStart(12, '0')}`,
      },
    )
    const aggregateContext: AppealsServerContext = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        appealsFeatureDefinition.permissions.submit,
      ]),
      appealsRepository: aggregateRepository,
    }

    await expect(
      call(
        appealsRouter.member.createMine,
        write({
          coverObjectId: cover.id,
          gallery: [{ objectId: gallery.id, title: null, position: 0 }],
        }),
        { context: aggregateContext },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('keeps dictionary/workflow consistency and audits safe configuration writes', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        appealsFeatureDefinition.permissions.readAdmin,
        appealsFeatureDefinition.permissions.dictionaries,
        appealsFeatureDefinition.permissions.configure,
      ]),
    }
    const unusedTopic = fixture.topics.find(
      ({ id }) => id === fixture.ids.unusedTopic,
    )
    if (!unusedTopic) {
      throw new Error('Unused topic fixture is missing.')
    }
    await expect(
      call(
        appealsRouter.admin.topics.deactivate,
        { id: fixture.ids.primaryTopic, expectedRevision: 0 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        appealsRouter.admin.topics.deactivate,
        { id: unusedTopic.id, expectedRevision: unusedTopic.revision },
        { context },
      ),
    ).resolves.toMatchObject({ isActive: false, revision: 1 })

    await expect(
      call(
        appealsRouter.admin.topics.update,
        {
          id: fixture.ids.primaryTopic,
          expectedRevision: 0,
          code: 'changed-machine-code',
          label: fixture.topics[0]?.label ?? 'Тема',
          color: fixture.topics[0]?.color ?? null,
          position: fixture.topics[0]?.position ?? 0,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    await expect(
      call(
        appealsRouter.admin.workflow.replace,
        {
          expectedRevision: 0,
          transitions: [
            {
              fromStatusId: fixture.ids.resolvedStatus,
              toStatusId: fixture.ids.inReviewStatus,
              requiresResponse: false,
              requiresResponsible: false,
              isActive: true,
            },
          ],
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const updatedSettings = await call(
      appealsRouter.admin.settings.update,
      {
        expectedRevision: fixture.settings.revision,
        data: {
          profileRequirements: fixture.settings.profileRequirements,
          rules: {
            content: document('<script>Вигадані оновлені правила</script>'),
            version: 'fictional-2',
            effectiveAt: now.toISOString(),
          },
          terms: {
            content: fixture.settings.terms.content,
            version: fixture.settings.terms.version,
            effectiveAt: fixture.settings.terms.effectiveAt,
          },
          relatedDocumentIds: [...fixture.settings.relatedDocumentIds],
          reminderAfterHours: 24,
        },
      },
      { context },
    )
    expect(updatedSettings.rules.contentHtml).toContain('&lt;script&gt;')
    expect(repository.listAuditEvents().map(({ action }) => action)).toEqual([
      'appeals.topic.deactivated',
      'appeals.settings.updated',
    ])
  })

  it('filters statistics, protects sensitive export, and retries only failed delivery', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        appealsFeatureDefinition.permissions.readAdmin,
      ]),
    }
    const statistics = await call(
      appealsRouter.admin.statistics,
      { privacy: 'private' },
      { context },
    )
    expect(statistics).toMatchObject({ total: 1, private: 1, public: 0 })
    await expect(
      call(
        appealsRouter.admin.export,
        { filters: {}, format: 'csv' },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const sparse = createAppealsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана громада Веселка',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const sparseRepository = createInMemoryAppealsRepository(sparse)
    const sparseContext: AppealsServerContext = {
      ...context,
      actor: actorWith(sparse.ids.staff, [
        appealsFeatureDefinition.permissions.readAdmin,
        appealsFeatureDefinition.permissions.replayNotifications,
      ]),
      municipality: {
        id: sparse.municipalityId,
        organizationId,
        enabledFeatureKeys: [appealsFeatureDefinition.key],
      },
      appealsRepository: sparseRepository,
    }
    const retried = await call(
      appealsRouter.admin.notifications.retry,
      { deliveryId: sparse.ids.failedNotification },
      { context: sparseContext },
    )
    expect(retried).toMatchObject({ state: 'pending', attemptCount: 3 })
    await expect(
      call(
        appealsRouter.admin.notifications.retry,
        { deliveryId: sparse.ids.failedNotification },
        { context: sparseContext },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('rolls back a command when the audit boundary fails', async () => {
    const repositoryWithFailingAudit = createInMemoryAppealsRepository(
      fixture,
      {
        appendAuditEvent: () =>
          Promise.reject(new Error('fictional audit outage')),
        generateId: () =>
          `98000000-0000-4000-8000-${String(generatedId++).padStart(12, '0')}`,
      },
    )
    const failingContext: AppealsServerContext = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        appealsFeatureDefinition.permissions.submit,
      ]),
      appealsRepository: repositoryWithFailingAudit,
    }
    const rowsBefore = repositoryWithFailingAudit.listRetainedAppeals()

    await expect(
      call(appealsRouter.member.createMine, write(), {
        context: failingContext,
      }),
    ).rejects.toThrow('fictional audit outage')
    expect(repositoryWithFailingAudit.listRetainedAppeals()).toEqual(rowsBefore)
    expect(repositoryWithFailingAudit.listAuditEvents()).toEqual([])
  })

  it('requests search repair only after successful record and dictionary writes', async () => {
    const requestAppealProjection = vi.fn<
      AppealsSearchPublisher['requestAppealProjection']
    >(async () => undefined)
    const requestAppealsRebuild = vi.fn<
      AppealsSearchPublisher['requestAppealsRebuild']
    >(async () => undefined)
    context = {
      ...context,
      actor: actorWith(fixture.ids.owner, [
        appealsFeatureDefinition.permissions.submit,
        appealsFeatureDefinition.permissions.dictionaries,
      ]),
      appealsSearchPublisher: {
        requestAppealProjection,
        requestAppealsRebuild,
      },
    }

    const created = await call(appealsRouter.member.createMine, write(), {
      context,
    })
    const topic = await call(
      appealsRouter.admin.topics.create,
      {
        code: 'search-repair-topic',
        label: 'Тестова тема для проєкції',
        color: null,
        position: 77,
      },
      { context },
    )
    await expect(
      call(
        appealsRouter.admin.topics.create,
        {
          code: topic.code,
          label: 'Дублікат',
          color: null,
          position: 78,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    expect(requestAppealProjection).toHaveBeenCalledOnce()
    expect(requestAppealProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'create-member',
      targetId: created.id,
    })
    expect(requestAppealsRebuild).toHaveBeenCalledOnce()
    expect(requestAppealsRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'create-topic',
      targetId: topic.id,
    })
  })

  it('returns schema-valid output for every remaining contract family', async () => {
    context = {
      ...context,
      actor: actorWith(fixture.ids.staff, [
        ...Object.values(appealsFeatureDefinition.permissions),
      ]),
    }

    const [
      overview,
      topics,
      rules,
      terms,
      publicDownload,
      mine,
      references,
      adminList,
    ] = await Promise.all([
      call(appealsRouter.public.overview, {}, { context }),
      call(appealsRouter.public.topics, {}, { context }),
      call(appealsRouter.public.rules, {}, { context }),
      call(appealsRouter.public.terms, {}, { context }),
      call(
        appealsRouter.public.download,
        { relationId: fixture.ids.coverRelation },
        { context },
      ),
      call(
        appealsRouter.member.listMine,
        {},
        {
          context: {
            ...context,
            actor: actorWith(fixture.ids.owner, []),
          },
        },
      ),
      call(appealsRouter.admin.references, {}, { context }),
      call(appealsRouter.admin.list, {}, { context }),
    ])
    expect(overview.latest.length).toBeGreaterThan(0)
    expect(topics.every((topic) => topic.id && topic.label)).toBe(true)
    expect(rules.version).toBe('fictional-1')
    expect(terms.version).toBe('fictional-1')
    expect(publicDownload.filename).toBe('fictional-cover.jpg')
    expect(mine.total).toBe(2)
    expect(references.workflowRevision).toBe(0)
    expect(references.transitionRules).toHaveLength(6)
    expect(adminList.total).toBe(4)
    await expect(
      call(
        appealsRouter.admin.download,
        { relationId: fixture.ids.coverRelation },
        { context },
      ),
    ).resolves.toMatchObject({ filename: 'fictional-cover.jpg' })

    const updated = await call(
      appealsRouter.admin.updateContent,
      {
        id: fixture.ids.privateAppeal,
        expectedRevision: 0,
        ...write({
          type: 'application',
          isPublic: false,
          body: document('Оновлений вигаданий приватний текст.'),
        }),
      },
      { context },
    )
    expect(updated).toMatchObject({ revision: 1, isPublic: false })

    const createdTopic = await call(
      appealsRouter.admin.topics.create,
      {
        code: 'temporary-fiction',
        label: 'Тимчасова вигадана тема',
        color: null,
        position: 99,
      },
      { context },
    )
    const updatedTopic = await call(
      appealsRouter.admin.topics.update,
      {
        id: createdTopic.id,
        expectedRevision: createdTopic.revision,
        code: createdTopic.code,
        label: 'Оновлена вигадана тема',
        color: '#abcdef',
        position: 98,
      },
      { context },
    )
    const inactiveTopic = await call(
      appealsRouter.admin.topics.deactivate,
      { id: updatedTopic.id, expectedRevision: updatedTopic.revision },
      { context },
    )
    await expect(
      call(
        appealsRouter.admin.topics.reactivate,
        { id: inactiveTopic.id, expectedRevision: inactiveTopic.revision },
        { context },
      ),
    ).resolves.toMatchObject({ isActive: true })
    await expect(
      call(
        appealsRouter.admin.topics.list,
        { includeInactive: true },
        { context },
      ),
    ).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: createdTopic.id }),
      ]),
    )

    const createdStatus = await call(
      appealsRouter.admin.statuses.create,
      {
        code: 'temporary-review',
        label: 'Тимчасовий тестовий стан',
        color: '#654321',
        behavior: 'action-required',
        isPublic: false,
        isInitial: false,
        isTerminal: false,
        position: 99,
      },
      { context },
    )
    const updatedStatus = await call(
      appealsRouter.admin.statuses.update,
      {
        id: createdStatus.id,
        expectedRevision: createdStatus.revision,
        code: createdStatus.code,
        label: 'Оновлений тестовий стан',
        color: createdStatus.color,
        behavior: createdStatus.behavior,
        isPublic: createdStatus.isPublic,
        isInitial: createdStatus.isInitial,
        isTerminal: createdStatus.isTerminal,
        position: 98,
      },
      { context },
    )
    const inactiveStatus = await call(
      appealsRouter.admin.statuses.deactivate,
      { id: updatedStatus.id, expectedRevision: updatedStatus.revision },
      { context },
    )
    await expect(
      call(
        appealsRouter.admin.statuses.reactivate,
        { id: inactiveStatus.id, expectedRevision: inactiveStatus.revision },
        { context },
      ),
    ).resolves.toMatchObject({ isActive: true })
    await expect(
      call(
        appealsRouter.admin.statuses.list,
        { includeInactive: true },
        { context },
      ),
    ).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: createdStatus.id }),
      ]),
    )

    const workflow = await call(
      appealsRouter.admin.workflow.replace,
      {
        expectedRevision: 0,
        transitions: fixture.transitionRules.map(
          ({ revision: _revision, ...transitionRule }) => transitionRule,
        ),
      },
      { context },
    )
    expect(workflow.every(({ revision }) => revision === 1)).toBe(true)
    await expect(
      call(appealsRouter.admin.references, {}, { context }),
    ).resolves.toMatchObject({ workflowRevision: 1 })

    await expect(
      call(appealsRouter.admin.settings.get, {}, { context }),
    ).resolves.toMatchObject({ revision: 0 })
    await expect(
      call(
        appealsRouter.admin.export,
        { filters: {}, format: 'xlsx' },
        { context },
      ),
    ).resolves.toMatchObject({ rowCount: 4 })
    expect(exportRequests).toHaveLength(1)
    expect(exportRequests[0]).toMatchObject({
      filenameBase: 'appeals-2026-08-15',
      format: 'xlsx',
      sheetName: 'Звернення',
    })
    expect(exportRequests[0]?.columns.map(({ key }) => key)).toEqual(
      expect.arrayContaining(['authorEmail', 'authorPhone', 'body', 'address']),
    )
    expect(exportRequests[0]?.rows).toHaveLength(4)
    expect(repository.listAuditEvents().at(-1)).toMatchObject({
      action: 'appeals.exported',
      target: {
        type: 'export',
        id: '99000000-0000-4000-8000-000000009999',
      },
      details: { format: 'xlsx', rowCount: 4 },
    })
    await expect(
      call(appealsRouter.admin.notifications.list, {}, { context }),
    ).resolves.toMatchObject({ total: 2 })
  })
})
