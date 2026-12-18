import {
  type DocumentUpdate,
  type DocumentWrite,
  documentAdminListInputSchema,
  documentPublicListInputSchema,
} from '@dosvit/contracts/documents'
import { describe, expect, it } from 'vitest'

import { createInMemoryDocumentsRepository } from './in-memory-repository'
import type { DocumentsMutation, StoredDocumentRecord } from './repository'
import { createDocumentsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const fixture = createDocumentsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)
const mutation: DocumentsMutation = {
  actor: {
    id: '00000000-0000-4000-8000-000000000003',
    municipalityId,
    subject: 'user_test_hromada',
    organizationId: 'org_test_hromada',
    displayName: 'Вигадана адміністраторка',
  },
  requestId: 'request_documents_test',
  occurredAt: new Date('2026-02-01T10:00:00.000Z'),
}

const recordToWrite = (record: StoredDocumentRecord): DocumentUpdate => ({
  id: record.id,
  number: record.number,
  title: record.title,
  typeId: record.typeId,
  businessStatusId: record.businessStatusId,
  categoryId: record.categoryId,
  tagIds: [...record.tagIds],
  keywordIds: [...record.keywordIds],
  sessionId: record.sessionId,
  convocationId: record.convocationId,
  responsibleUnitId: record.responsibleUnitId,
  publicationDate: record.publicationDate,
  acceptedOn: record.acceptedOn,
  expiresOn: record.expiresOn,
  files: record.files.map((file) => ({
    id: file.id,
    objectId: file.objectId,
    role: file.role,
    title: file.title,
    sortOrder: file.sortOrder,
  })),
  relatedDocumentIds: [...record.relatedDocumentIds],
})

const validDraft = (): DocumentWrite => ({
  number: 'НОВИЙ-ТЕСТ',
  title: 'Новий документ для тестування життєвого циклу',
  typeId: fixture.types[0]?.id ?? '',
  businessStatusId: fixture.businessStatuses[0]?.id ?? '',
  categoryId: fixture.categories[0]?.id ?? null,
  tagIds: [fixture.tags[0]?.id ?? ''],
  keywordIds: [fixture.keywords[0]?.id ?? ''],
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

describe('in-memory Documents repository', () => {
  it('uses one publication predicate for list, direct detail, and facets', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const list = await repository.listPublic(
      documentPublicListInputSchema.parse({}),
    )

    expect(list.items).toHaveLength(2)
    expect(list.items.some((document) => document.number === null)).toBe(true)
    expect(
      list.items.some((document) => document.category?.isActive === false),
    ).toBe(true)
    for (const hidden of fixture.documents.filter(
      (document) => document.state !== 'published',
    )) {
      await expect(repository.findPublic(hidden.id)).resolves.toBeNull()
    }

    const draft = fixture.documents.find(
      (document) => document.state === 'draft',
    )
    if (!draft) {
      throw new Error('Draft fixture document is missing.')
    }
    expect(
      (await repository.publicFacets()).businessStatuses.map(
        (status) => status.id,
      ),
    ).not.toContain(draft.businessStatusId)
  })

  it('searches and filters visible documents by taxonomy and governance IDs', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const primary = fixture.documents[0]
    if (!primary) {
      throw new Error('Primary fixture document is missing.')
    }

    const result = await repository.listPublic(
      documentPublicListInputSchema.parse({
        search: 'повторюваних',
        typeIds: [primary.typeId],
        businessStatusIds: [primary.businessStatusId],
        tagIds: [primary.tagIds[0]],
        sessionIds: [primary.sessionId],
        convocationIds: [primary.convocationId],
      }),
    )
    expect(result.items.map((document) => document.id)).toEqual([primary.id])
  })

  it('offers removal exactly where remove would accept it', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    // The fixture's first document links to its second.
    const linkedTo = fixture.documents[1]
    if (!linkedTo) {
      throw new Error('Relation fixture is incomplete.')
    }
    const created = await repository.create(validDraft(), mutation)
    if (created.kind !== 'saved') {
      throw new Error(`Unexpected create result: ${created.kind}`)
    }
    await repository.archive(linkedTo.id, mutation)
    await repository.archive(created.document.id, mutation)

    const items = new Map(
      (
        await repository.listAdmin(
          documentAdminListInputSchema.parse({ pageSize: 100 }),
        )
      ).items.map((item) => [item.id, item]),
    )

    expect(items.get(linkedTo.id)?.removable).toBe(false)
    await expect(repository.remove(linkedTo.id, mutation)).resolves.toEqual({
      kind: 'invalid-state',
    })
    expect(items.get(created.document.id)?.removable).toBe(true)
    await expect(
      repository.remove(created.document.id, mutation),
    ).resolves.toMatchObject({ kind: 'removed' })
    // Only archived documents are removable, whatever links to them.
    expect(
      [...items.values()]
        .filter((item) => item.state !== 'archived')
        .some((item) => item.removable),
    ).toBe(false)
  })

  it('retains explicit outbound relation orientation and filters public targets', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const source = fixture.documents[0]
    const target = fixture.documents[1]
    if (!source || !target) {
      throw new Error('Relation fixture is incomplete.')
    }

    await expect(repository.findPublic(source.id)).resolves.toMatchObject({
      related: [{ id: target.id }],
    })
    await expect(repository.findPublic(target.id)).resolves.toMatchObject({
      related: [],
    })
  })

  it('returns only published archives and ready ordered files', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const archives = await repository.listPublicArchives()
    expect(archives).toHaveLength(1)
    expect(archives[0]).toMatchObject({ state: 'published', fileCount: 2 })

    const detail = await repository.findPublicArchive(
      archives[0]?.slug ?? '',
      1,
      50,
    )
    expect(detail?.directories).toHaveLength(2)
    expect(detail?.files.map((file) => file.sortOrder)).toEqual([10, 20])
    expect(detail?.files.every((file) => file.object?.state === 'ready')).toBe(
      true,
    )
    await expect(
      repository.findPublicArchive(fixture.archives[1]?.slug ?? '', 1, 50),
    ).resolves.toBeNull()
  })

  it('does not expose a ready archive object owned by another feature', async () => {
    const directObjectId = fixture.archives[0]?.files[0]?.objectId
    const repository = createInMemoryDocumentsRepository({
      ...fixture,
      storedObjects: fixture.storedObjects.map((object) =>
        object.id === directObjectId
          ? { ...object, ownerFeature: 'news' }
          : object,
      ),
    })
    const archive = await repository.findPublicArchive(
      fixture.archives[0]?.slug ?? '',
      1,
      50,
    )

    expect(archive?.fileCount).toBe(1)
    expect(archive?.files.map((file) => file.object?.id)).not.toContain(
      directObjectId,
    )
  })

  it('authorizes downloads through public relation ownership rather than object IDs', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const publicDocumentFile = fixture.documents[0]?.files[1]
    const archivedDocumentFile = fixture.documents.find(
      (document) => document.state === 'archived',
    )?.files[0]
    const publicArchiveFile = fixture.archives[0]?.files[0]
    const draftArchiveFile = fixture.archives[1]?.files[0]
    if (
      !publicDocumentFile ||
      !archivedDocumentFile ||
      !publicArchiveFile ||
      !draftArchiveFile
    ) {
      throw new Error('Download authorization fixture is incomplete.')
    }

    await expect(
      repository.findPublicFileForDownload({
        source: 'document',
        relationId: publicDocumentFile.id,
      }),
    ).resolves.toMatchObject({
      source: 'document',
      relationId: publicDocumentFile.id,
      objectId: publicDocumentFile.objectId,
      objectKey: expect.stringContaining(`/${municipalityId}/documents/`),
    })
    await expect(
      repository.findPublicFileForDownload({
        source: 'archive',
        relationId: publicArchiveFile.id,
      }),
    ).resolves.toMatchObject({
      source: 'archive',
      relationId: publicArchiveFile.id,
      objectId: publicArchiveFile.objectId,
    })
    await expect(
      repository.findPublicFileForDownload({
        source: 'document',
        relationId: archivedDocumentFile.id,
      }),
    ).resolves.toBeNull()
    await expect(
      repository.findPublicFileForDownload({
        source: 'archive',
        relationId: draftArchiveFile.id,
      }),
    ).resolves.toBeNull()
    await expect(
      repository.findPublicFileForDownload({
        source: 'archive',
        relationId: publicDocumentFile.id,
      }),
    ).resolves.toBeNull()
  })

  it('rejects stolen nested IDs without changing either document', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const draft = fixture.documents.find(
      (document) => document.state === 'draft',
    )
    const otherFile = fixture.documents[0]?.files[0]
    if (!draft || !otherFile) {
      throw new Error('Nested-ID fixture is incomplete.')
    }
    const input = recordToWrite(draft)
    const result = await repository.update(
      {
        ...input,
        files: [
          {
            id: otherFile.id,
            objectId: otherFile.objectId,
            role: 'main',
            title: null,
            sortOrder: 0,
          },
        ],
      },
      mutation,
    )

    expect(result).toEqual({ kind: 'nested-id-conflict' })
    await expect(repository.findAdmin(draft.id)).resolves.toMatchObject({
      files: [{ id: draft.files[0]?.id }],
    })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('requires a ready main object before publication', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const draft = fixture.documents.find(
      (document) => document.state === 'draft',
    )
    if (!draft) {
      throw new Error('Draft fixture is missing.')
    }
    await expect(repository.publish(draft.id, mutation)).resolves.toEqual({
      kind: 'file-not-ready',
    })
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('supports the conservative lifecycle and audits every accepted transition', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const created = await repository.create(validDraft(), mutation)
    if (created.kind !== 'saved') {
      throw new Error(`Unexpected create result: ${created.kind}`)
    }

    await expect(
      repository.publish(created.document.id, mutation),
    ).resolves.toMatchObject({
      kind: 'saved',
      document: { state: 'published' },
    })
    await expect(
      repository.unpublish(created.document.id, mutation),
    ).resolves.toMatchObject({
      kind: 'saved',
      document: { state: 'draft' },
    })
    await expect(
      repository.archive(created.document.id, mutation),
    ).resolves.toMatchObject({
      kind: 'saved',
      document: { state: 'archived' },
    })
    await expect(
      repository.restore(created.document.id, mutation),
    ).resolves.toMatchObject({
      kind: 'saved',
      document: { state: 'draft' },
    })
    await repository.archive(created.document.id, mutation)
    await expect(
      repository.remove(created.document.id, mutation),
    ).resolves.toEqual({
      kind: 'removed',
      id: created.document.id,
    })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'documents.document.created',
      'documents.document.published',
      'documents.document.unpublished',
      'documents.document.archived',
      'documents.document.restored',
      'documents.document.archived',
      'documents.document.removed',
    ])
  })

  it('reports administration statistics including inactive dictionary values', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const statistics = await repository.statistics()

    expect(statistics).toMatchObject({
      total: 4,
      draft: 1,
      published: 2,
      archived: 1,
    })
    expect(statistics.types).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: fixture.types.find((type) => !type.isActive)?.id,
          total: 1,
          published: 0,
        }),
      ]),
    )
  })

  it('creates, rejects duplicate, activates, and reorders dictionary values', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const created = await repository.createType(
      {
        title: 'Протокол тестування',
        color: null,
        sortOrder: 40,
        isActive: true,
      },
      mutation,
    )
    if (created.kind !== 'saved') {
      throw new Error(`Unexpected dictionary result: ${created.kind}`)
    }

    await expect(
      repository.createType(
        {
          title: 'Протокол тестування',
          color: '#123456',
          sortOrder: 50,
          isActive: true,
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'conflict' })
    await expect(
      repository.setTypeActive(created.value.id, false, mutation),
    ).resolves.toMatchObject({ kind: 'saved', value: { isActive: false } })

    const order = [created.value.id, ...fixture.types.map((type) => type.id)]
    await expect(
      repository.reorderTypes(order, mutation),
    ).resolves.toMatchObject({
      kind: 'saved',
      values: order.map((id, index) => ({ id, sortOrder: index * 10 })),
    })
    await expect(
      repository.createSession(
        {
          title: 'Невідома сесія',
          sortOrder: null,
          convocationId: '00000000-0000-4000-8000-000000009999',
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'reference-not-found' })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'documents.dictionary.created',
      'documents.dictionary.updated',
      'documents.dictionary.reordered',
    ])
  })

  it('creates archive drafts and applies their complete lifecycle', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const objectId = fixture.archives[0]?.files[0]?.objectId
    if (!objectId) {
      throw new Error('Ready archive object is missing.')
    }
    const created = await repository.createArchive(
      {
        slug: 'novyi-testovyi-arkhiv',
        title: 'Новий тестовий архів',
        year: 2026,
        sortOrder: 30,
        directories: [],
        files: [{ directoryId: null, objectId, sortOrder: 0 }],
      },
      mutation,
    )
    if (created.kind !== 'saved') {
      throw new Error(`Unexpected archive result: ${created.kind}`)
    }

    await expect(
      repository.createArchive(
        {
          slug: 'novyi-testovyi-arkhiv',
          title: 'Конфліктний архів',
          year: null,
          sortOrder: 40,
          directories: [],
          files: [{ directoryId: null, objectId, sortOrder: 0 }],
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'conflict' })
    await expect(
      repository.publishArchive(created.archive.id, mutation),
    ).resolves.toMatchObject({ kind: 'saved', archive: { state: 'published' } })
    await expect(
      repository.updateArchive(
        {
          id: created.archive.id,
          slug: created.archive.slug,
          title: created.archive.title,
          year: created.archive.year,
          sortOrder: created.archive.sortOrder,
          directories: created.archive.directories,
          files: created.archive.files.map((file) => ({
            id: file.id,
            directoryId: file.directoryId,
            objectId: file.object?.id ?? null,
            sortOrder: file.sortOrder,
          })),
        },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'invalid-state' })
    await repository.unpublishArchive(created.archive.id, mutation)
    await repository.archiveArchive(created.archive.id, mutation)
    await expect(
      repository.restoreArchive(created.archive.id, mutation),
    ).resolves.toMatchObject({ kind: 'saved', archive: { state: 'draft' } })
  })

  it('runs durable idempotent bulk creation with per-row results', async () => {
    const repository = createInMemoryDocumentsRepository(fixture)
    const firstObjectId = fixture.archives[0]?.files[0]?.objectId
    const secondObjectId = fixture.archives[0]?.files[1]?.objectId
    const inactiveTypeId = fixture.types.find((type) => !type.isActive)?.id
    if (!firstObjectId || !secondObjectId || !inactiveTypeId) {
      throw new Error('Bulk fixture is incomplete.')
    }
    const first = {
      ...validDraft(),
      title: 'Перший масовий документ',
      files: [
        {
          objectId: firstObjectId,
          role: 'main' as const,
          title: null,
          sortOrder: 0,
        },
      ],
    }
    const second = {
      ...validDraft(),
      title: 'Другий масовий документ',
      typeId: inactiveTypeId,
      files: [
        {
          objectId: secondObjectId,
          role: 'main' as const,
          title: null,
          sortOrder: 0,
        },
      ],
    }
    const input = {
      idempotencyKey: 'documents-bulk:repository-test',
      documents: [first, second],
    }

    const started = await repository.startBulk(input, mutation)
    if (started.kind !== 'saved') {
      throw new Error(`Unexpected bulk start result: ${started.kind}`)
    }
    await expect(repository.startBulk(input, mutation)).resolves.toMatchObject({
      kind: 'saved',
      status: { id: started.status.id },
    })
    await expect(
      repository.startBulk(
        { ...input, documents: [{ ...first, title: 'Інший вміст' }] },
        mutation,
      ),
    ).resolves.toEqual({ kind: 'conflict' })

    await expect(
      repository.processBulk(
        started.status.id,
        new Date('2026-02-01T10:01:00.000Z'),
      ),
    ).resolves.toMatchObject({
      kind: 'saved',
      status: {
        state: 'completed-with-errors',
        waiting: 0,
        succeeded: 1,
        failed: 1,
        rows: [
          { state: 'succeeded', documentId: expect.any(String), error: null },
          { state: 'failed', documentId: null, error: expect.any(String) },
        ],
      },
    })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'documents.bulk.queued',
      'documents.document.created',
      'documents.bulk.completed',
    ])
  })

  it('rolls back in-memory state when audit append fails', async () => {
    const repository = createInMemoryDocumentsRepository(fixture, async () => {
      throw new Error('simulated audit failure')
    })
    const before = await repository.listAdmin(
      documentAdminListInputSchema.parse({}),
    )

    await expect(repository.create(validDraft(), mutation)).rejects.toThrow(
      /simulated audit failure/u,
    )
    const after = await repository.listAdmin(
      documentAdminListInputSchema.parse({}),
    )
    expect(after.total).toBe(before.total)
    expect(repository.listAuditEvents()).toHaveLength(0)
  })

  it('keeps repositories for two municipalities isolated', async () => {
    const secondFixture = createDocumentsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Громада Веселка',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const firstRepository = createInMemoryDocumentsRepository(fixture)
    const secondRepository = createInMemoryDocumentsRepository(secondFixture)
    const foreignId = secondFixture.documents[0]?.id ?? ''

    await expect(firstRepository.findPublic(foreignId)).resolves.toBeNull()
    await expect(secondRepository.findPublic(foreignId)).resolves.toMatchObject(
      {
        id: foreignId,
      },
    )
  })
})
