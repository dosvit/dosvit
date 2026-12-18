import { createHash } from 'node:crypto'

import type { DocumentsPlannedObject } from '../../src/documents/documents-model'
import type {
  DocumentsObjectTransfer,
  DocumentsTargetObjectCopier,
} from '../../src/documents/documents-object-transfer'

const encoder = new TextEncoder()

export const fictionalDocumentsObjectBytes = new Map<string, Uint8Array>([
  [
    'fictional-documents-objects/beta26/main.pdf',
    encoder.encode('%PDF-1.4\n% fictional municipality document\n%%EOF\n'),
  ],
  [
    'fictional-documents-objects/beta26/attachment.docx',
    encoder.encode('fictional-docx-container-bytes\n'),
  ],
  [
    'fictional-documents-objects/beta26/archive.pdf',
    encoder.encode('%PDF-1.4\n% fictional archive direct file\n%%EOF\n'),
  ],
  [
    'fictional-documents-objects/beta26/directory.xls',
    encoder.encode('fictional-xls-container-bytes\n'),
  ],
])

const sourceCoordinate = (source: DocumentsPlannedObject['source']): string =>
  `${source.storageArea}/${source.objectKey}`

const targetCoordinate = (target: DocumentsPlannedObject['target']): string =>
  `${target.municipalityId}\u001f${target.objectId}\u001f${target.objectKey}`

export const createFictionalDocumentsObjectTransfer = (): {
  readonly transfer: DocumentsObjectTransfer
  readonly targetObjects: Map<string, Uint8Array>
  readonly calls: { copies: number; removals: number }
} => {
  const targetObjects = new Map<string, Uint8Array>()
  const calls = { copies: 0, removals: 0 }
  const copier: DocumentsTargetObjectCopier = {
    inspect: async (target) => {
      const bytes = targetObjects.get(targetCoordinate(target))
      return bytes
        ? {
            byteSize: bytes.byteLength,
            sha256: createHash('sha256').update(bytes).digest('hex'),
          }
        : null
    },
    copy: async (target, bytes) => {
      calls.copies += 1
      targetObjects.set(targetCoordinate(target), Uint8Array.from(bytes))
    },
    remove: async (target) => {
      calls.removals += 1
      targetObjects.delete(targetCoordinate(target))
    },
  }
  return {
    transfer: {
      reader: {
        read: async (source) =>
          fictionalDocumentsObjectBytes.get(sourceCoordinate(source)) ?? null,
      },
      copier,
    },
    targetObjects,
    calls,
  }
}

export const createDocumentsObjectTransfer = () =>
  createFictionalDocumentsObjectTransfer().transfer
