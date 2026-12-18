import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { describe, expect, it, vi } from 'vitest'

import {
  createDocumentsClientFacade,
  type DocumentsClientSource,
} from './documents-client'

describe('Documents client facade', () => {
  it('binds shared uploads to the Documents owner feature', async () => {
    const uploaded: ReadyStoredObject = {
      id: '71000000-0000-4000-8000-000000000001',
      ownerFeature: 'documents',
      originalName: 'test-document.pdf',
      mediaType: 'application/pdf',
      sizeBytes: 128,
      sha256: 'a'.repeat(64),
      state: 'ready',
      createdAt: '2026-01-01T00:00:00.000Z',
      readyAt: '2026-01-01T00:00:00.000Z',
    }
    const upload = vi.fn(async () => uploaded)
    const download = vi.fn()
    const responsibleUnitReferences = vi.fn(async () => [])
    const source = {
      communityStructure: { references: responsibleUnitReferences },
      documents: {
        archives: {},
        references: {},
        tags: {},
        governance: {},
        files: { download },
        admin: {
          dictionaries: {
            types: {},
            businessStatuses: {},
            categories: {},
            tags: {},
            keywords: {},
            convocations: {},
            sessions: {},
          },
          archives: {},
          bulk: {},
        },
      },
      storedObjects: { upload },
    } as unknown as DocumentsClientSource
    const client = createDocumentsClientFacade(source)
    const file = new File(['test'], 'test-document.pdf', {
      type: 'application/pdf',
    })

    await expect(client.uploadFile(file)).resolves.toEqual(uploaded)
    expect(upload).toHaveBeenCalledOnce()
    expect(upload).toHaveBeenCalledWith({
      ownerFeature: 'documents',
      file,
    })
    expect(client.files.download).not.toBe(download)
    expect(client.responsibleUnits.references).not.toBe(
      responsibleUnitReferences,
    )
    await client.files.download({
      source: 'document',
      relationId: '71000000-0000-4000-8000-000000000002',
    })
    await client.responsibleUnits.references({})
    expect(download).toHaveBeenCalledWith({
      source: 'document',
      relationId: '71000000-0000-4000-8000-000000000002',
    })
    expect(responsibleUnitReferences).toHaveBeenCalledWith({})
  })
})
