import { createHash } from 'node:crypto'

import type { OpenBudgetObjectTransfer } from '../../src/open-budget/open-budget-object-transfer'

const sourceBytes = new TextEncoder().encode(
  'fictional open budget attachment\n',
)

export const fictionalOpenBudgetObjectBytes = new Map([
  [
    'fictional-open-budget-fixture/attachments/fictional-budget-note.pdf',
    sourceBytes,
  ],
])

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

export const createFictionalOpenBudgetObjectTransfer = () => {
  const targetObjects = new Map<string, Uint8Array>()
  const calls = { reads: 0, inspections: 0, copies: 0, removals: 0 }
  const transfer: OpenBudgetObjectTransfer = {
    reader: {
      read: async (source) => {
        calls.reads += 1
        return (
          fictionalOpenBudgetObjectBytes.get(
            `${source.storageArea}/${source.objectKey}`,
          ) ?? null
        )
      },
    },
    copier: {
      inspect: async (target) => {
        calls.inspections += 1
        const bytes = targetObjects.get(target.objectKey)
        return bytes
          ? { byteSize: bytes.byteLength, sha256: sha256(bytes) }
          : null
      },
      copy: async (target, bytes) => {
        calls.copies += 1
        targetObjects.set(target.objectKey, Uint8Array.from(bytes))
      },
      remove: async (target) => {
        calls.removals += 1
        targetObjects.delete(target.objectKey)
      },
    },
  }
  return { transfer, calls, targetObjects }
}

/** Dynamic-module factory used by the dry-run CLI fixture. */
export const createOpenBudgetObjectTransfer = (): OpenBudgetObjectTransfer =>
  createFictionalOpenBudgetObjectTransfer().transfer
