import { createHash } from 'node:crypto'

import type { PetitionsPlannedObject } from '../../src/petitions/petitions-model'
import type {
  PetitionsObjectTransfer,
  PetitionsTargetObjectCopier,
} from '../../src/petitions/petitions-object-transfer'

const encoder = new TextEncoder()

export const fictionalPetitionsObjectBytes = new Map<string, Uint8Array>([
  [
    'fictional-petitions-beta9/cover.png',
    encoder.encode('fictional beta9 cover bytes'),
  ],
  [
    'fictional-petitions-beta9/document.pdf',
    encoder.encode('fictional beta9 document bytes'),
  ],
  [
    'fictional-petitions-beta11/response.pdf',
    encoder.encode('fictional beta11 response bytes'),
  ],
])

const sourceCoordinate = (source: PetitionsPlannedObject['source']): string =>
  `${source.storageArea}/${source.objectKey}`

const targetCoordinate = (target: PetitionsPlannedObject['target']): string =>
  `${target.municipalityId}\u001f${target.objectId}\u001f${target.objectKey}`

export const createFictionalPetitionsObjectTransfer = (): {
  readonly transfer: PetitionsObjectTransfer
  readonly targetObjects: Map<string, Uint8Array>
  readonly committedObjectIds: Set<string>
  readonly calls: { copies: number; removals: number }
} => {
  const targetObjects = new Map<string, Uint8Array>()
  const committedObjectIds = new Set<string>()
  const calls = { copies: 0, removals: 0 }
  const copier: PetitionsTargetObjectCopier = {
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
          fictionalPetitionsObjectBytes.get(sourceCoordinate(source)) ?? null,
      },
      copier,
    },
    targetObjects,
    committedObjectIds,
    calls,
  }
}
