import type { DocumentWrite } from '@dosvit/contracts/documents'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { documentsFeatureDefinition } from '../definition'
import type { DocumentsServerContext } from './context'
import { createInMemoryDocumentsRepository } from './in-memory-repository'
import type { InMemoryDocumentsRepository } from './repository'
import { documentsRouter } from './router'
import { createDocumentsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const fixture = createDocumentsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const actorWith = (scopes: readonly string[]) => ({
  actorId: '00000000-0000-4000-8000-000000000003',
  displayName: 'Вигадана адміністраторка',
  subject: 'user_test_hromada',
  organizationId,
  scopes,
})

const draft = (): DocumentWrite => ({
  number: 'НОВИЙ-ТЕСТ',
  title: 'Новий вигаданий документ',
  typeId: fixture.types[0]?.id ?? '',
  businessStatusId: fixture.businessStatuses[0]?.id ?? '',
  categoryId: fixture.categories[0]?.id ?? null,
  tagIds: [fixture.tags[0]?.id ?? ''],
  keywordIds: [],
  sessionId: fixture.sessions[0]?.id ?? null,
  convocationId: fixture.convocations[0]?.id ?? null,
  responsibleUnitId: fixture.responsibleUnitIds[0] ?? null,
  publicationDate: '2026-02-01',
  acceptedOn: null,
  expiresOn: null,
  files: [
    {
      objectId:
        fixture.storedObjects.find((object) => object.state === 'ready')?.id ??
        '',
      role: 'main',
      title: null,
      sortOrder: 0,
    },
  ],
  relatedDocumentIds: [],
})

let repository: InMemoryDocumentsRepository
let context: DocumentsServerContext

beforeEach(() => {
  repository = createInMemoryDocumentsRepository(fixture)
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [documentsFeatureDefinition.key],
    },
    requestId: 'request_documents_router',
    now: new Date('2026-02-01T10:00:00.000Z'),
    documentsRepository: repository,
  }
})

describe('Documents router', () => {
  it('enforces public visibility on direct, relation, and reference reads', async () => {
    const publicDocument = fixture.documents[0]
    const draftDocument = fixture.documents.find(
      (document) => document.state === 'draft',
    )
    if (!publicDocument || !draftDocument) {
      throw new Error('Documents fixture is incomplete.')
    }

    await expect(
      call(documentsRouter.get, { id: publicDocument.id }, { context }),
    ).resolves.toMatchObject({ id: publicDocument.id })
    await expect(
      call(documentsRouter.get, { id: draftDocument.id }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    const references = await call(
      documentsRouter.references.resolveMany,
      { ids: [draftDocument.id, publicDocument.id] },
      { context },
    )
    expect(references.map((reference) => reference.id)).toEqual([
      publicDocument.id,
    ])
  })

  it('uses an explicit feature-disabled error for every route family', async () => {
    context = {
      ...context,
      municipality: { ...context.municipality, enabledFeatureKeys: [] },
    }
    await expect(
      call(
        documentsRouter.list,
        {
          page: 1,
          pageSize: 50,
          typeIds: [],
          businessStatusIds: [],
          categoryIds: [],
          tagIds: [],
          sessionIds: [],
          convocationIds: [],
          order: 'publication-desc',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(documentsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('requires organization-scoped administration permission', async () => {
    await expect(
      call(
        documentsRouter.admin.list,
        {
          page: 1,
          pageSize: 20,
          typeIds: [],
          businessStatusIds: [],
          categoryIds: [],
          tagIds: [],
          sessionIds: [],
          convocationIds: [],
          states: [],
          order: 'publication-desc',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    context = {
      ...context,
      actor: {
        ...actorWith([documentsFeatureDefinition.permissions.read]),
        organizationId: 'org_other_municipality',
      },
    }
    await expect(
      call(documentsRouter.admin.references, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('issues a short-lived URL only after repository authorization', async () => {
    const publicRelation = fixture.documents[0]?.files[1]
    const privateRelation = fixture.documents.find(
      (document) => document.state === 'archived',
    )?.files[0]
    if (!publicRelation || !privateRelation) {
      throw new Error('Download fixture is incomplete.')
    }
    const createDownloadUrl = vi.fn(
      async () => 'https://objects.example.test/private?signature=test',
    )
    context = {
      ...context,
      documentsDownloadSigner: { createDownloadUrl },
    }

    await expect(
      call(
        documentsRouter.files.download,
        { source: 'document', relationId: publicRelation.id },
        { context },
      ),
    ).resolves.toEqual({
      url: 'https://objects.example.test/private?signature=test',
      originalName: 'додаток-один.xlsx',
      mediaType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      sizeBytes: 4_096,
      expiresAt: '2026-02-01T10:01:00.000Z',
    })
    expect(createDownloadUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'document',
        relationId: publicRelation.id,
      }),
      60,
    )
    await expect(
      call(
        documentsRouter.files.download,
        { source: 'document', relationId: privateRelation.id },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('fails safely when authorized document storage is unavailable', async () => {
    const publicRelation = fixture.documents[0]?.files[0]
    if (!publicRelation) {
      throw new Error('Download fixture is incomplete.')
    }
    await expect(
      call(
        documentsRouter.files.download,
        { source: 'document', relationId: publicRelation.id },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' })

    context = {
      ...context,
      documentsDownloadSigner: {
        createDownloadUrl: async () => {
          throw new Error('object missing')
        },
      },
    }
    await expect(
      call(
        documentsRouter.files.download,
        { source: 'document', relationId: publicRelation.id },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' })
  })

  it('creates a private draft and records complete audit attribution', async () => {
    context = {
      ...context,
      actor: actorWith([documentsFeatureDefinition.permissions.write]),
    }
    const created = await call(documentsRouter.admin.create, draft(), {
      context,
    })

    expect(created).toMatchObject({ state: 'draft', number: 'НОВИЙ-ТЕСТ' })
    expect(repository.listAuditEvents()).toMatchObject([
      {
        actor: {
          id: '00000000-0000-4000-8000-000000000003',
          municipalityId,
          organizationId,
        },
        requestId: context.requestId,
        action: 'documents.document.created',
        target: { id: created.id },
      },
    ])
    await expect(
      call(documentsRouter.get, { id: created.id }, { context }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('maps readiness and lifecycle failures to typed contract errors', async () => {
    const pendingDraft = fixture.documents.find(
      (document) => document.state === 'draft',
    )
    if (!pendingDraft) {
      throw new Error('Pending fixture draft is missing.')
    }
    context = {
      ...context,
      actor: actorWith([documentsFeatureDefinition.permissions.publish]),
    }

    await expect(
      call(documentsRouter.admin.publish, { id: pendingDraft.id }, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(documentsRouter.admin.restore, { id: pendingDraft.id }, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('publishes search work only after a successful document write', async () => {
    const requestDocumentProjection = vi.fn(async () => undefined)
    const pendingDraft = fixture.documents.find(
      (document) => document.state === 'draft',
    )
    if (!pendingDraft) throw new Error('Documents fixture draft is missing.')
    context = {
      ...context,
      actor: actorWith([
        documentsFeatureDefinition.permissions.write,
        documentsFeatureDefinition.permissions.publish,
      ]),
      documentsSearchPublisher: { requestDocumentProjection },
    }

    const created = await call(documentsRouter.admin.create, draft(), {
      context,
    })
    expect(requestDocumentProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'create',
      targetId: created.id,
    })

    await expect(
      call(documentsRouter.admin.publish, { id: pendingDraft.id }, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestDocumentProjection).toHaveBeenCalledTimes(1)
  })

  it('rejects newly selected inactive dictionary values without an audit event', async () => {
    const inactiveType = fixture.types.find((type) => !type.isActive)
    if (!inactiveType) {
      throw new Error('Inactive type fixture is missing.')
    }
    context = {
      ...context,
      actor: actorWith([documentsFeatureDefinition.permissions.write]),
    }

    await expect(
      call(
        documentsRouter.admin.create,
        { ...draft(), typeId: inactiveType.id },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('separates archive administration from general document reads', async () => {
    context = {
      ...context,
      actor: actorWith([documentsFeatureDefinition.permissions.read]),
    }
    await expect(
      call(documentsRouter.admin.archives.list, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = {
      ...context,
      actor: actorWith([documentsFeatureDefinition.permissions.archives]),
    }
    const archives = await call(
      documentsRouter.admin.archives.list,
      {},
      { context },
    )
    expect(archives.map((archive) => archive.state)).toEqual([
      'published',
      'draft',
    ])
  })

  it('serves statistics and dictionary administration through separate scopes', async () => {
    context = {
      ...context,
      actor: actorWith([documentsFeatureDefinition.permissions.read]),
    }
    await expect(
      call(documentsRouter.admin.statistics, {}, { context }),
    ).resolves.toMatchObject({ total: 4, published: 2 })
    await expect(
      call(documentsRouter.admin.dictionaries.types.list, {}, { context }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const requestDocumentsRebuild = vi.fn(async () => undefined)
    context = {
      ...context,
      actor: actorWith([documentsFeatureDefinition.permissions.dictionaries]),
      documentsSearchPublisher: {
        requestDocumentProjection: vi.fn(async () => undefined),
        requestDocumentsRebuild,
      },
    }
    const created = await call(
      documentsRouter.admin.dictionaries.types.create,
      {
        title: 'Тестовий протокол',
        color: null,
        sortOrder: 40,
        isActive: true,
      },
      { context },
    )
    expect(created).toMatchObject({ title: 'Тестовий протокол' })
    expect(requestDocumentsRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      action: 'dictionary',
      targetId: created.id,
    })
  })

  it('creates and publishes an archive with the archive scope', async () => {
    const objectId = fixture.archives[0]?.files[0]?.objectId
    if (!objectId) {
      throw new Error('Archive object fixture is missing.')
    }
    context = {
      ...context,
      actor: actorWith([documentsFeatureDefinition.permissions.archives]),
    }
    const created = await call(
      documentsRouter.admin.archives.create,
      {
        slug: 'novyi-router-arkhiv',
        title: 'Новий архів маршрутизатора',
        year: 2026,
        sortOrder: 30,
        directories: [],
        files: [{ directoryId: null, objectId, sortOrder: 0 }],
      },
      { context },
    )

    await expect(
      call(
        documentsRouter.admin.archives.publish,
        { id: created.id },
        { context },
      ),
    ).resolves.toMatchObject({ id: created.id, state: 'published' })
  })

  it('previews, queues, publishes, and reads durable bulk status', async () => {
    const requestBulkRun = vi.fn(async () => undefined)
    context = {
      ...context,
      actor: actorWith([
        documentsFeatureDefinition.permissions.read,
        documentsFeatureDefinition.permissions.write,
      ]),
      documentsBulkPublisher: { requestBulkRun },
    }

    await expect(
      call(
        documentsRouter.admin.bulk.preview,
        {
          template: '{number} - {title} - {day}.{month}.{year}',
          fileNames: ['17 - Вигаданий документ - 03.02.2026.pdf'],
        },
        { context },
      ),
    ).resolves.toMatchObject({
      canStart: true,
      rows: [{ number: '17', publicationDate: '2026-02-03' }],
    })

    const queued = await call(
      documentsRouter.admin.bulk.start,
      {
        idempotencyKey: 'documents-bulk:router-test',
        documents: [draft()],
      },
      { context },
    )
    expect(queued).toMatchObject({ state: 'queued', total: 1, waiting: 1 })
    expect(requestBulkRun).toHaveBeenCalledWith({
      municipalityId,
      requestId: context.requestId,
      runId: queued.id,
      idempotencyKey: queued.idempotencyKey,
    })
    await expect(
      call(documentsRouter.admin.bulk.status, { id: queued.id }, { context }),
    ).resolves.toMatchObject({ id: queued.id, state: 'queued' })
  })
})
