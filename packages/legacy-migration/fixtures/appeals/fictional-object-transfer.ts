import { createHash } from 'node:crypto'

import type { AppealsPlannedObject } from '../../src/appeals/appeals-model'
import type {
  AppealsObjectTransfer,
  AppealsTargetObjectCopier,
} from '../../src/appeals/appeals-object-transfer'

const encoder = new TextEncoder()

export const fictionalAppealsObjectBytes = new Map<string, Uint8Array>([
  [
    'fictional-appeals-beta20/cover.jpg',
    encoder.encode('fictional-appeals-beta20-cover-bytes-v1'),
  ],
  [
    'fictional-appeals-beta20/gallery-a.png',
    encoder.encode('fictional-appeals-beta20-gallery-a-bytes-v1'),
  ],
  [
    'fictional-appeals-beta20/gallery-b.jpg',
    encoder.encode('fictional-appeals-beta20-gallery-b-bytes-v1'),
  ],
  [
    'fictional-appeals-beta21/video.mp4',
    encoder.encode('fictional-appeals-beta21-video-bytes-v1'),
  ],
  [
    'fictional-appeals-beta21/document.pdf',
    encoder.encode('fictional-appeals-beta21-document-bytes-v1'),
  ],
])

const sourceCoordinate = (source: AppealsPlannedObject['source']): string =>
  `${source.storageArea}/${source.objectKey}`

const targetCoordinate = (target: AppealsPlannedObject['target']): string =>
  `${target.municipalityId}\u001f${target.objectId}\u001f${target.objectKey}`

export const createFictionalAppealsObjectTransfer = (): {
  readonly transfer: AppealsObjectTransfer
  readonly targetObjects: Map<string, Uint8Array>
  readonly committedObjectIds: Set<string>
  readonly calls: { copies: number; removals: number }
} => {
  const targetObjects = new Map<string, Uint8Array>()
  const committedObjectIds = new Set<string>()
  const calls = { copies: 0, removals: 0 }
  const copier: AppealsTargetObjectCopier = {
    inspect: async (target) => {
      const bytes = targetObjects.get(targetCoordinate(target))
      return bytes
        ? {
            byteSize: bytes.byteLength,
            sha256: createHash('sha256').update(bytes).digest('hex'),
          }
        : null
    },
    hasCommittedMetadata: async (objectId) => committedObjectIds.has(objectId),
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
          fictionalAppealsObjectBytes.get(sourceCoordinate(source)) ?? null,
      },
      copier,
    },
    targetObjects,
    committedObjectIds,
    calls,
  }
}
