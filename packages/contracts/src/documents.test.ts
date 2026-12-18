import { describe, expect, it } from 'vitest'

import {
  documentAdminArchiveGetInputSchema,
  documentArchiveSlugSchema,
  documentArchiveWriteSchema,
  documentBulkStartInputSchema,
  documentBulkTemplateSchema,
  documentFileDownloadInputSchema,
  documentFileDownloadSchema,
  documentPublicListInputSchema,
  documentUpdateSchema,
  documentWriteSchema,
} from './documents'

const documentWrite = {
  number: 'ТЕСТ-1',
  title: 'Вигадане тестове рішення',
  typeId: '61000000-0000-4000-8000-000000000001',
  businessStatusId: '61000000-0000-4000-8000-000000000002',
  categoryId: null,
  tagIds: ['61000000-0000-4000-8000-000000000003'],
  keywordIds: [],
  sessionId: null,
  convocationId: null,
  responsibleUnitId: null,
  publicationDate: '2026-01-10',
  acceptedOn: '2026-01-09',
  expiresOn: '2027-01-09',
  files: [
    {
      objectId: '61000000-0000-4000-8000-000000000004',
      role: 'main' as const,
      title: null,
      sortOrder: 0,
    },
  ],
  relatedDocumentIds: ['61000000-0000-4000-8000-000000000005'],
}

describe('Documents contract schemas', () => {
  it('normalizes archive slugs and rejects route fragments', () => {
    expect(documentArchiveSlugSchema.parse('  Rishennia-2026  ')).toBe(
      'rishennia-2026',
    )
    expect(documentArchiveSlugSchema.safeParse('../admin').success).toBe(false)
    expect(documentArchiveSlugSchema.safeParse('архів').success).toBe(false)
  })

  it('validates retained archive topology and rejects directory cycles', () => {
    const firstDirectoryId = '61000000-0000-4000-8000-000000000030'
    const secondDirectoryId = '61000000-0000-4000-8000-000000000031'
    const archive = {
      slug: 'rishennia-2026',
      title: 'Архів рішень',
      year: 2026,
      sortOrder: 10,
      directories: [
        { id: firstDirectoryId, parentId: null, sortOrder: 10 },
        { id: secondDirectoryId, parentId: firstDirectoryId, sortOrder: 20 },
      ],
      files: [
        {
          directoryId: secondDirectoryId,
          objectId: '61000000-0000-4000-8000-000000000032',
          sortOrder: 10,
        },
      ],
    }

    expect(documentArchiveWriteSchema.safeParse(archive).success).toBe(true)
    expect(
      documentArchiveWriteSchema.safeParse({
        ...archive,
        directories: [
          { id: firstDirectoryId, parentId: secondDirectoryId, sortOrder: 10 },
          { id: secondDirectoryId, parentId: firstDirectoryId, sortOrder: 20 },
        ],
      }).success,
    ).toBe(false)
  })

  it('lets the archive editor load every retained file in one bounded read', () => {
    expect(
      documentAdminArchiveGetInputSchema.safeParse({
        slug: 'rishennia-2026',
        page: 1,
        pageSize: 500,
      }).success,
    ).toBe(true)
    expect(
      documentAdminArchiveGetInputSchema.safeParse({
        slug: 'rishennia-2026',
        page: 1,
        pageSize: 501,
      }).success,
    ).toBe(false)
  })

  it('accepts a bounded metadata and file-link draft', () => {
    expect(documentWriteSchema.parse(documentWrite)).toMatchObject({
      number: 'ТЕСТ-1',
      files: [{ role: 'main' }],
    })
  })

  it('contracts bulk runs around unique ready main objects', () => {
    expect(
      documentBulkStartInputSchema.safeParse({
        idempotencyKey: 'documents-bulk:test-1',
        documents: [documentWrite],
      }).success,
    ).toBe(true)
    expect(
      documentBulkStartInputSchema.safeParse({
        idempotencyKey: 'documents-bulk:test-1',
        documents: [
          documentWrite,
          { ...documentWrite, title: 'Інший документ' },
        ],
      }).success,
    ).toBe(false)
    expect(
      documentBulkTemplateSchema.safeParse('{title}-{unknown}').success,
    ).toBe(false)
  })

  it('rejects invalid date order, duplicate references, and two main files', () => {
    expect(
      documentWriteSchema.safeParse({
        ...documentWrite,
        acceptedOn: '2026-02-01',
        expiresOn: '2026-01-01',
      }).success,
    ).toBe(false)
    expect(
      documentWriteSchema.safeParse({
        ...documentWrite,
        tagIds: [documentWrite.tagIds[0], documentWrite.tagIds[0]],
      }).success,
    ).toBe(false)
    expect(
      documentWriteSchema.safeParse({
        ...documentWrite,
        files: [
          ...documentWrite.files,
          {
            objectId: '61000000-0000-4000-8000-000000000006',
            role: 'main',
            title: null,
            sortOrder: 10,
          },
        ],
      }).success,
    ).toBe(false)
  })

  it('allows retained empty legacy relations but not newly invented ones', () => {
    expect(
      documentWriteSchema.safeParse({
        ...documentWrite,
        files: [
          {
            id: '61000000-0000-4000-8000-000000000010',
            objectId: null,
            role: 'attachment',
            title: 'Збережений порожній рядок',
            sortOrder: 10,
          },
        ],
      }).success,
    ).toBe(true)
    expect(
      documentWriteSchema.safeParse({
        ...documentWrite,
        files: [
          {
            objectId: null,
            role: 'attachment',
            title: null,
            sortOrder: 10,
          },
        ],
      }).success,
    ).toBe(false)
  })

  it('rejects a self-relation on update', () => {
    const id = '61000000-0000-4000-8000-000000000020'
    expect(
      documentUpdateSchema.safeParse({
        ...documentWrite,
        id,
        relatedDocumentIds: [id],
      }).success,
    ).toBe(false)
  })

  it('defaults every list dimension and validates date ranges', () => {
    expect(documentPublicListInputSchema.parse({})).toEqual({
      page: 1,
      pageSize: 50,
      typeIds: [],
      businessStatusIds: [],
      categoryIds: [],
      tagIds: [],
      sessionIds: [],
      convocationIds: [],
      order: 'publication-desc',
    })
    expect(
      documentPublicListInputSchema.safeParse({
        publicationFrom: '2026-02-01',
        publicationTo: '2026-01-01',
      }).success,
    ).toBe(false)
  })

  it('contracts downloads around a relation source without exposing storage keys', () => {
    expect(
      documentFileDownloadInputSchema.parse({
        source: 'document',
        relationId: '61000000-0000-4000-8000-000000000004',
      }),
    ).toEqual({
      source: 'document',
      relationId: '61000000-0000-4000-8000-000000000004',
    })
    expect(
      documentFileDownloadSchema.parse({
        url: 'https://objects.example.test/private?signature=test',
        originalName: 'рішення.pdf',
        mediaType: 'application/pdf',
        sizeBytes: 128,
        expiresAt: '2026-01-01T00:01:00.000Z',
      }),
    ).not.toHaveProperty('objectKey')
    expect(
      documentFileDownloadInputSchema.safeParse({
        source: 'stored-object',
        relationId: '61000000-0000-4000-8000-000000000004',
      }).success,
    ).toBe(false)
  })
})
