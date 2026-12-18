import type {
  DocumentAdminDetail,
  DocumentWrite,
} from '@dosvit/contracts/documents'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { describe, expect, it } from 'vitest'
import {
  attachUploadedDocumentFile,
  createEmptyDocument,
  documentDetailToWrite,
} from './document-form'

const uploadedObject: ReadyStoredObject = {
  id: '71000000-0000-4000-8000-000000000001',
  ownerFeature: 'documents',
  originalName: 'uploaded-document.pdf',
  mediaType: 'application/pdf',
  sizeBytes: 256,
  sha256: 'b'.repeat(64),
  state: 'ready',
  createdAt: '2026-01-01T00:00:00.000Z',
  readyAt: '2026-01-01T00:00:00.000Z',
}

describe('Documents form model', () => {
  it('starts with an incomplete private draft and no invented object ID', () => {
    const draft = createEmptyDocument()
    expect(draft.files).toEqual([])
    expect(draft.relatedDocumentIds).toEqual([])
    expect(draft.title).toBe('')
  })

  it('preserves nested relation IDs and null legacy file links', () => {
    const type = {
      id: '61000000-0000-4000-8000-000000000001',
      title: 'Рішення',
      color: '#de2329',
      sortOrder: 10,
      isActive: true,
    } as const
    const document: DocumentAdminDetail = {
      id: '61000000-0000-4000-8000-000000000101',
      number: 'ТЕСТ-1',
      title: 'Вигаданий документ',
      state: 'draft',
      type,
      businessStatus: {
        id: '61000000-0000-4000-8000-000000000011',
        title: 'Ухвалено',
        color: '#047857',
        isActive: true,
      },
      category: null,
      tags: [],
      keywords: [],
      session: null,
      convocation: null,
      responsibleUnitId: null,
      publicationDate: '2026-01-01',
      acceptedOn: null,
      expiresOn: null,
      publicPath: '/documents/61000000-0000-4000-8000-000000000101',
      files: [
        {
          id: '61000000-0000-4000-8000-000000000201',
          role: 'attachment',
          title: 'Збережений порожній рядок',
          sortOrder: 10,
          object: null,
        },
      ],
      related: [
        {
          id: '61000000-0000-4000-8000-000000000102',
          number: null,
          title: 'Пов’язаний документ',
          type,
          businessStatus: {
            id: '61000000-0000-4000-8000-000000000011',
            title: 'Ухвалено',
            color: '#047857',
            isActive: true,
          },
          category: null,
          tags: [],
          session: null,
          convocation: null,
          publicationDate: '2025-12-01',
          acceptedOn: null,
          expiresOn: null,
          publicPath: '/documents/61000000-0000-4000-8000-000000000102',
        },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      archivedAt: null,
    }

    const write = documentDetailToWrite(document)
    expect(write.files).toMatchObject([
      {
        id: '61000000-0000-4000-8000-000000000201',
        objectId: null,
      },
    ])
    expect(write.relatedDocumentIds).toEqual([
      '61000000-0000-4000-8000-000000000102',
    ])
  })

  it('appends an uploaded attachment without losing existing relations', () => {
    const original: DocumentWrite = {
      ...createEmptyDocument(),
      files: [
        {
          id: '71000000-0000-4000-8000-000000000011',
          objectId: '71000000-0000-4000-8000-000000000012',
          role: 'main',
          title: 'Основний файл',
          sortOrder: 20,
        },
        {
          id: '71000000-0000-4000-8000-000000000013',
          objectId: null,
          role: 'attachment',
          title: 'Збережений міграційний запис',
          sortOrder: 30,
        },
      ],
    }

    const updated = attachUploadedDocumentFile(
      original,
      uploadedObject,
      'attachment',
    )

    expect(updated.files).toEqual([
      ...original.files,
      {
        objectId: uploadedObject.id,
        role: 'attachment',
        title: uploadedObject.originalName,
        sortOrder: 40,
      },
    ])
    expect(original.files).toHaveLength(2)
  })

  it('replaces only the existing main object while preserving its relation', () => {
    const original: DocumentWrite = {
      ...createEmptyDocument(),
      files: [
        {
          id: '71000000-0000-4000-8000-000000000011',
          objectId: '71000000-0000-4000-8000-000000000012',
          role: 'main',
          title: 'Окрема назва основного файла',
          sortOrder: 10,
        },
        {
          id: '71000000-0000-4000-8000-000000000013',
          objectId: '71000000-0000-4000-8000-000000000014',
          role: 'attachment',
          title: 'Наявний додаток',
          sortOrder: 20,
        },
      ],
    }

    const updated = attachUploadedDocumentFile(original, uploadedObject, 'main')

    expect(updated.files).toHaveLength(2)
    expect(updated.files[0]).toEqual({
      ...original.files[0],
      objectId: uploadedObject.id,
    })
    expect(updated.files[1]).toEqual(original.files[1])
  })
})
