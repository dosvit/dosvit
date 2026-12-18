import type {
  ProzorroImportRun,
  ProzorroTenderOwner,
} from '@dosvit/contracts/prozorro-tenders'

import type { ProzorroTendersRepository } from './repository'
import type {
  ProzorroTenderOwnerDirectory,
  ProzorroTendersUpstream,
} from './upstream'

const ownerKey = (owner: ProzorroTenderOwner): string =>
  `${owner.kind}:${owner.id}`

const normalizeOwners = (
  owners: readonly ProzorroTenderOwner[],
): readonly ProzorroTenderOwner[] => [
  ...new Map(
    owners
      .map((owner) => [ownerKey(owner), structuredClone(owner)] as const)
      .sort(([left], [right]) => left.localeCompare(right)),
  ).values(),
]

export class ProzorroImportExecutionError extends Error {
  readonly code: string

  constructor(code: string, cause?: unknown) {
    super(`Prozorro import failed: ${code}`, { cause })
    this.name = 'ProzorroImportExecutionError'
    this.code = code
  }
}

const withFailureCode = async <Result>(
  code: string,
  operation: () => Promise<Result>,
): Promise<Result> => {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof ProzorroImportExecutionError) {
      throw error
    }
    throw new ProzorroImportExecutionError(code, error)
  }
}

export type RunProzorroImportInput = {
  readonly id: string
  readonly idempotencyKey: string
  readonly startedAt: Date
  /** Snapshot is retained for migration/backfill; scheduled live sync is incremental. */
  readonly mode?: 'incremental' | 'snapshot'
}

export type RunProzorroImportDependencies = {
  readonly repository: ProzorroTendersRepository
  readonly owners: ProzorroTenderOwnerDirectory
  readonly upstream: ProzorroTendersUpstream
  readonly assertEnabled?: () => Promise<void>
  readonly now?: () => Date
}

/**
 * Runs one durable import. Snapshot mode retires unseen rows only after full
 * success; incremental mode preserves rows outside the scanned time window.
 */
export const runProzorroTendersImport = async (
  input: RunProzorroImportInput,
  dependencies: RunProzorroImportDependencies,
): Promise<ProzorroImportRun> => {
  const now = dependencies.now ?? (() => new Date())
  const beginning = await dependencies.repository.beginImport(input)
  if (beginning.kind !== 'started') {
    return beginning.run
  }

  try {
    const owners = normalizeOwners(
      await withFailureCode('owner-directory-unavailable', () =>
        dependencies.owners.listActiveOwners(),
      ),
    )
    const ownersByEdrpou = new Map<string, ProzorroTenderOwner[]>()
    for (const owner of owners) {
      const existing = ownersByEdrpou.get(owner.edrpou) ?? []
      existing.push(owner)
      ownersByEdrpou.set(owner.edrpou, existing)
    }
    const edrpous = [...ownersByEdrpou.keys()].sort()
    const trackedSourceIds =
      await dependencies.repository.listCurrentSourceIds()
    const trackedSourceIdSet = new Set(trackedSourceIds)
    const fetchedReferences = new Set<string>()
    const usedCursors = new Set<string>()
    let cursor: string | null = null

    await withFailureCode('feature-enablement-unavailable', async () => {
      await dependencies.assertEnabled?.()
    })

    if (edrpous.length > 0 || trackedSourceIds.length > 0) {
      do {
        if (cursor !== null) {
          if (usedCursors.has(cursor)) {
            throw new ProzorroImportExecutionError('discovery-cursor-cycle')
          }
          usedCursors.add(cursor)
        }
        const page = await withFailureCode('discovery-unavailable', () =>
          dependencies.upstream.discoverTenderReferences({
            edrpous,
            trackedSourceIds,
            cursor,
          }),
        )
        await dependencies.repository.noteDiscovered(
          input.id,
          page.items.length,
        )
        for (const reference of page.items) {
          const referenceKey = reference.sourceId
          if (fetchedReferences.has(referenceKey)) {
            continue
          }
          fetchedReferences.add(referenceKey)
          const matchingOwners = reference.edrpou
            ? ownersByEdrpou.get(reference.edrpou)
            : undefined
          if (!matchingOwners && !trackedSourceIdSet.has(reference.sourceId)) {
            await dependencies.repository.noteRejected(input.id)
            continue
          }
          const tender = await withFailureCode('detail-unavailable', () =>
            dependencies.upstream.fetchTender(reference.sourceId),
          )
          if (!tender) {
            if (trackedSourceIdSet.has(reference.sourceId)) {
              await dependencies.repository.retireImportedTender(
                reference.sourceId,
                { runId: input.id, seenAt: now() },
              )
            } else {
              await dependencies.repository.noteRejected(input.id, 1, true)
            }
            continue
          }
          const detailOwners = ownersByEdrpou.get(tender.procuringEntityEdrpou)
          if (tender.sourceId !== reference.sourceId) {
            await dependencies.repository.noteRejected(input.id, 1, true)
            continue
          }
          if (tender.identifierScheme !== 'UA-EDR' || !detailOwners) {
            if (trackedSourceIdSet.has(reference.sourceId)) {
              await dependencies.repository.retireImportedTender(
                reference.sourceId,
                { runId: input.id, seenAt: now() },
              )
            } else {
              await dependencies.repository.noteRejected(input.id, 1, true)
            }
            continue
          }
          await withFailureCode('feature-enablement-unavailable', async () => {
            await dependencies.assertEnabled?.()
          })
          await withFailureCode('persistence-failed', () =>
            dependencies.repository.upsertImportedTender(
              { tender, owners: detailOwners },
              { runId: input.id, seenAt: now() },
            ),
          )
        }
        cursor = page.nextCursor
      } while (cursor !== null)
    }

    await withFailureCode('feature-enablement-unavailable', async () => {
      await dependencies.assertEnabled?.()
    })
    return await withFailureCode('reconciliation-failed', () =>
      dependencies.repository.completeImport(
        input.id,
        owners,
        now(),
        input.mode ?? 'snapshot',
      ),
    )
  } catch (error) {
    const failure =
      error instanceof ProzorroImportExecutionError
        ? error
        : new ProzorroImportExecutionError('unexpected', error)
    await dependencies.repository.failImport(input.id, failure.code, now())
    throw failure
  }
}
