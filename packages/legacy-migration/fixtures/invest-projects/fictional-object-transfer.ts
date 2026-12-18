import { createHash } from 'node:crypto'
import type { InvestmentProjectsPlannedObject } from '../../src/invest-projects/invest-projects-model'
import type {
  InvestmentProjectsObjectTransfer,
  InvestmentProjectsTargetObjectCopier,
} from '../../src/invest-projects/invest-projects-object-transfer'

const encoder = new TextEncoder()

export const fictionalInvestmentProjectsObjectBytes = new Map<
  string,
  Uint8Array
>([
  [
    'fictional-invest-projects/beta7/cover.svg',
    encoder.encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><text>beta7 cover</text></svg>\n',
    ),
  ],
  [
    'fictional-invest-projects/beta7/gallery.svg',
    encoder.encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><text>beta7 gallery</text></svg>\n',
    ),
  ],
  [
    'fictional-invest-projects/beta7/document.txt',
    encoder.encode('fictional beta7 document\n'),
  ],
  [
    'fictional-invest-projects/beta5/cover.svg',
    encoder.encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><text>beta5 cover</text></svg>\n',
    ),
  ],
])

const sourceCoordinate = (
  source: InvestmentProjectsPlannedObject['source'],
): string => `${source.storageArea}/${source.objectKey}`

const targetCoordinate = (
  target: InvestmentProjectsPlannedObject['target'],
): string =>
  `${target.municipalityId}\u001f${target.objectId}\u001f${target.objectKey}`

export const createFictionalInvestmentProjectsObjectTransfer = (): {
  readonly transfer: InvestmentProjectsObjectTransfer
  readonly targetObjects: Map<string, Uint8Array>
  readonly calls: { copies: number; removals: number }
} => {
  const targetObjects = new Map<string, Uint8Array>()
  const calls = { copies: 0, removals: 0 }
  const copier: InvestmentProjectsTargetObjectCopier = {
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
          fictionalInvestmentProjectsObjectBytes.get(
            sourceCoordinate(source),
          ) ?? null,
      },
      copier,
    },
    targetObjects,
    calls,
  }
}

export const createInvestmentProjectsObjectTransfer = () =>
  createFictionalInvestmentProjectsObjectTransfer().transfer

export const createInvestmentProjectsTerritorialUnitValidator = () => ({
  findMissing: async () => [],
})
