import type {
  ProzorroImportRun,
  ProzorroTenderOwner,
} from '@dosvit/contracts/prozorro-tenders'
import { createTenantAuditEventRepository } from '@dosvit/database/audit'
import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { prozorroTendersFeatureDefinition } from '@dosvit/prozorro-tenders/definition'
import {
  createDrizzleProzorroTendersRepository,
  createProzorroHttpsUpstream,
  type ProzorroHttpsUpstreamOptions,
  ProzorroImportExecutionError,
  type ProzorroTenderOwnerDirectory,
  type ProzorroTenderReference,
  type ProzorroTendersUpstream,
  runProzorroTendersImport,
} from '@dosvit/prozorro-tenders/server'

import {
  loadActiveProcurementOwners,
  procurementOwnerSourceAccess,
} from './procurement-owner-directory'

const defaultInitialLookbackHours = 48
const defaultOverlapMinutes = 10
const defaultMaximumDetailConcurrency = 5

export type ProzorroSyncTargetSnapshot = {
  readonly municipalityId: string
  readonly lastSuccessfulImportAt: string | null
  readonly owners: readonly ProzorroTenderOwner[]
  readonly trackedSourceIds: readonly string[]
}

export type ProzorroSyncTargetResolution =
  | { readonly kind: 'ready'; readonly target: ProzorroSyncTargetSnapshot }
  | { readonly kind: 'feature-disabled'; readonly municipalityId: string }
  | { readonly kind: 'municipality-not-found'; readonly municipalityId: string }

export type ProzorroSyncTargetResult =
  | {
      readonly kind: 'synchronized'
      readonly municipalityId: string
      readonly run: ProzorroImportRun
    }
  | {
      readonly kind: 'failed'
      readonly municipalityId: string
      readonly failureCode: string
    }
  | {
      readonly kind: 'feature-disabled' | 'municipality-not-found'
      readonly municipalityId: string
    }

export type ProzorroSynchronizationResult = {
  readonly fetchedDetails: number
  readonly scannedReferences: number
  readonly targets: readonly ProzorroSyncTargetResult[]
}

export type ProzorroTendersSyncDataSource = {
  readonly findTarget: (
    municipalityId: string,
  ) => Promise<ProzorroSyncTargetResolution>
  readonly listTargets: () => Promise<readonly ProzorroSyncTargetSnapshot[]>
  readonly runTargetImport: (input: {
    readonly idempotencyKey: string
    readonly runId: string
    readonly startedAt: Date
    readonly target: ProzorroSyncTargetSnapshot
    readonly upstream: ProzorroTendersUpstream
  }) => Promise<ProzorroSyncTargetResult>
}

export type ProzorroTendersSyncOperations = {
  readonly synchronizeFleet: (input: {
    readonly idempotencyKey: string
  }) => Promise<ProzorroSynchronizationResult>
  readonly synchronizeMunicipality: (input: {
    readonly idempotencyKey: string
    readonly lookbackHours?: number
    readonly municipalityId: string
  }) => Promise<ProzorroSynchronizationResult>
}

const publicListInput = {
  page: 1,
  pageSize: 1,
  sort: 'source-modified-desc' as const,
  ownerIds: [] as string[],
  edrpous: [] as string[],
  statuses: [] as string[],
  statusGroups: [] as [],
  procurementMethodTypes: [] as string[],
}

const isFeatureEnabled = (
  municipality: ReadyMunicipality,
  featureKey: string,
): boolean =>
  municipality.enabledFeatures.some((feature) => feature.key === featureKey)

export const createRuntimeProzorroTendersSyncDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): ProzorroTendersSyncDataSource => {
  const snapshot = async (
    municipality: ReadyMunicipality,
  ): Promise<ProzorroSyncTargetSnapshot> =>
    runtime.withTenantDatabase(municipality, async (database) => {
      const organizationId = municipality.logtoOrganizationId
      if (!organizationId) {
        throw new Error(
          `Municipality ${municipality.id} has no organization for Prozorro synchronization.`,
        )
      }
      const repository = createDrizzleProzorroTendersRepository(database, {
        municipalityId: municipality.id,
        createAuditWriter: (transaction) =>
          createTenantAuditEventRepository(transaction, {
            municipalityId: municipality.id,
            organizationId,
          }),
      })
      const enabledFeatureKeys = new Set(
        municipality.enabledFeatures.map((feature) => feature.key),
      )
      const [owners, trackedSourceIds, list] = await Promise.all([
        loadActiveProcurementOwners(
          database,
          procurementOwnerSourceAccess(enabledFeatureKeys),
        ),
        repository.listCurrentSourceIds(),
        repository.listPublic(publicListInput),
      ])
      return {
        municipalityId: municipality.id,
        lastSuccessfulImportAt: list.lastSuccessfulImportAt,
        owners,
        trackedSourceIds,
      }
    })

  const resolveEnabled = async (
    municipalityId: string,
  ): Promise<ReadyMunicipality> => {
    const municipality =
      await runtime.resolveReadyMunicipalityById(municipalityId)
    if (
      !municipality ||
      !isFeatureEnabled(municipality, prozorroTendersFeatureDefinition.key)
    ) {
      throw new Error('Prozorro Tenders feature is no longer enabled.')
    }
    return municipality
  }

  return {
    async findTarget(municipalityId) {
      const municipality =
        await runtime.resolveReadyMunicipalityById(municipalityId)
      if (!municipality) {
        return { kind: 'municipality-not-found', municipalityId }
      }
      if (
        !isFeatureEnabled(municipality, prozorroTendersFeatureDefinition.key)
      ) {
        return { kind: 'feature-disabled', municipalityId }
      }
      return { kind: 'ready', target: await snapshot(municipality) }
    },

    async listTargets() {
      const municipalities = (await runtime.listReadyMunicipalities()).filter(
        (municipality) =>
          isFeatureEnabled(municipality, prozorroTendersFeatureDefinition.key),
      )
      const targets: ProzorroSyncTargetSnapshot[] = []
      // Keeping one tenant lease at a time bounds the fleet worker's pool use.
      for (const municipality of municipalities) {
        targets.push(await snapshot(municipality))
      }
      return targets
    },

    async runTargetImport(input) {
      const municipality = await runtime.resolveReadyMunicipalityById(
        input.target.municipalityId,
      )
      if (!municipality) {
        return {
          kind: 'municipality-not-found',
          municipalityId: input.target.municipalityId,
        }
      }
      if (
        !isFeatureEnabled(municipality, prozorroTendersFeatureDefinition.key)
      ) {
        return {
          kind: 'feature-disabled',
          municipalityId: municipality.id,
        }
      }
      const organizationId = municipality.logtoOrganizationId
      if (!organizationId) {
        throw new Error(
          `Municipality ${municipality.id} has no organization for Prozorro synchronization.`,
        )
      }
      return runtime.withTenantDatabase(municipality, async (database) => {
        const repository = createDrizzleProzorroTendersRepository(database, {
          municipalityId: municipality.id,
          createAuditWriter: (transaction) =>
            createTenantAuditEventRepository(transaction, {
              municipalityId: municipality.id,
              organizationId,
            }),
        })
        const owners: ProzorroTenderOwnerDirectory = {
          listActiveOwners: async () => {
            const latest = await resolveEnabled(municipality.id)
            return loadActiveProcurementOwners(
              database,
              procurementOwnerSourceAccess(
                new Set(latest.enabledFeatures.map((feature) => feature.key)),
              ),
            )
          },
        }
        try {
          const run = await runProzorroTendersImport(
            {
              id: input.runId,
              idempotencyKey: input.idempotencyKey,
              startedAt: input.startedAt,
              mode: 'incremental',
            },
            {
              repository,
              owners,
              upstream: input.upstream,
              assertEnabled: async () => {
                await resolveEnabled(municipality.id)
              },
            },
          )
          return run.state === 'failed'
            ? {
                kind: 'failed',
                municipalityId: municipality.id,
                failureCode: run.failureCode ?? 'import-failed',
              }
            : { kind: 'synchronized', municipalityId: municipality.id, run }
        } catch (error) {
          return {
            kind: 'failed',
            municipalityId: municipality.id,
            failureCode:
              error instanceof ProzorroImportExecutionError
                ? error.code
                : 'target-import-failed',
          }
        }
      })
    },
  }
}

const initialOffsetForTargets = (input: {
  readonly initialLookbackHours: number
  readonly lookbackHours?: number
  readonly now: Date
  readonly overlapMinutes: number
  readonly targets: readonly ProzorroSyncTargetSnapshot[]
}): string => {
  const manualStart =
    input.lookbackHours === undefined
      ? null
      : input.now.getTime() - input.lookbackHours * 60 * 60 * 1_000
  const oldestStart = Math.min(
    ...input.targets.map((target) => {
      if (manualStart !== null) return manualStart
      const lastSuccessful = target.lastSuccessfulImportAt
        ? Date.parse(target.lastSuccessfulImportAt)
        : Number.NaN
      return Number.isNaN(lastSuccessful)
        ? input.now.getTime() - input.initialLookbackHours * 60 * 60 * 1_000
        : lastSuccessful - input.overlapMinutes * 60 * 1_000
    }),
  )
  return `${Math.max(0, Math.floor(oldestStart / 1_000))}.0`
}

const scanRelevantDetails = async (input: {
  readonly maximumDetailConcurrency: number
  readonly targets: readonly ProzorroSyncTargetSnapshot[]
  readonly upstream: ProzorroTendersUpstream
}): Promise<{
  readonly details: ReadonlyMap<
    string,
    Awaited<ReturnType<ProzorroTendersUpstream['fetchTender']>>
  >
  readonly references: readonly ProzorroTenderReference[]
}> => {
  const edrpous = [
    ...new Set(
      input.targets.flatMap((target) =>
        target.owners.map((owner) => owner.edrpou),
      ),
    ),
  ].sort()
  const trackedSourceIds = [
    ...new Set(input.targets.flatMap((target) => target.trackedSourceIds)),
  ].sort()
  const references = new Map<string, ProzorroTenderReference>()
  const usedCursors = new Set<string>()
  let cursor: string | null = null
  do {
    if (cursor !== null) {
      if (usedCursors.has(cursor)) {
        throw new Error('Prozorro fleet discovery returned a cursor cycle.')
      }
      usedCursors.add(cursor)
    }
    const page = await input.upstream.discoverTenderReferences({
      edrpous,
      trackedSourceIds,
      cursor,
    })
    for (const reference of page.items) {
      references.set(reference.sourceId, reference)
    }
    cursor = page.nextCursor
  } while (cursor !== null)

  const sortedReferences = [...references.values()].sort((left, right) =>
    left.sourceId.localeCompare(right.sourceId),
  )
  const details = new Map<
    string,
    Awaited<ReturnType<ProzorroTendersUpstream['fetchTender']>>
  >()
  let nextIndex = 0
  const worker = async (): Promise<void> => {
    while (nextIndex < sortedReferences.length) {
      const reference = sortedReferences[nextIndex]
      nextIndex += 1
      if (!reference) continue
      details.set(
        reference.sourceId,
        await input.upstream.fetchTender(reference.sourceId),
      )
    }
  }
  await Promise.all(
    Array.from(
      {
        length: Math.min(
          input.maximumDetailConcurrency,
          sortedReferences.length,
        ),
      },
      worker,
    ),
  )
  return { details, references: sortedReferences }
}

const bufferedUpstream = (input: {
  readonly details: ReadonlyMap<
    string,
    Awaited<ReturnType<ProzorroTendersUpstream['fetchTender']>>
  >
  readonly references: readonly ProzorroTenderReference[]
}): ProzorroTendersUpstream => ({
  async discoverTenderReferences(request) {
    if (request.cursor !== null) {
      throw new Error('Buffered Prozorro upstream has a single page.')
    }
    const edrpous = new Set(request.edrpous)
    const tracked = new Set(request.trackedSourceIds)
    return {
      items: input.references.filter(
        (reference) =>
          (reference.edrpou !== null && edrpous.has(reference.edrpou)) ||
          tracked.has(reference.sourceId),
      ),
      nextCursor: null,
    }
  },
  async fetchTender(sourceId) {
    if (!input.details.has(sourceId)) {
      throw new Error('Buffered Prozorro detail was not preloaded.')
    }
    return input.details.get(sourceId) ?? null
  },
})

export const createProzorroTendersSyncOperations = (input: {
  readonly createId?: () => string
  readonly dataSource: ProzorroTendersSyncDataSource
  readonly initialLookbackHours?: number
  readonly maximumDetailConcurrency?: number
  readonly now?: () => Date
  readonly overlapMinutes?: number
  readonly upstreamOptions?: Omit<ProzorroHttpsUpstreamOptions, 'initialOffset'>
  readonly createUpstream?: (initialOffset: string) => ProzorroTendersUpstream
}): ProzorroTendersSyncOperations => {
  const createId = input.createId ?? (() => crypto.randomUUID())
  const initialLookbackHours =
    input.initialLookbackHours ?? defaultInitialLookbackHours
  const maximumDetailConcurrency =
    input.maximumDetailConcurrency ?? defaultMaximumDetailConcurrency
  const now = input.now ?? (() => new Date())
  const overlapMinutes = input.overlapMinutes ?? defaultOverlapMinutes
  if (
    !Number.isInteger(initialLookbackHours) ||
    initialLookbackHours < 1 ||
    initialLookbackHours > 24 * 365 ||
    !Number.isInteger(maximumDetailConcurrency) ||
    maximumDetailConcurrency < 1 ||
    maximumDetailConcurrency > 16 ||
    !Number.isInteger(overlapMinutes) ||
    overlapMinutes < 1 ||
    overlapMinutes > 60
  ) {
    throw new TypeError('Invalid Prozorro synchronization bounds.')
  }

  const synchronize = async (synchronization: {
    readonly idempotencyKey: string
    readonly lookbackHours?: number
    readonly targets: readonly ProzorroSyncTargetSnapshot[]
  }): Promise<ProzorroSynchronizationResult> => {
    if (synchronization.targets.length === 0) {
      return { fetchedDetails: 0, scannedReferences: 0, targets: [] }
    }
    const startedAt = now()
    const initialOffset = initialOffsetForTargets({
      initialLookbackHours,
      ...(synchronization.lookbackHours === undefined
        ? {}
        : { lookbackHours: synchronization.lookbackHours }),
      now: startedAt,
      overlapMinutes,
      targets: synchronization.targets,
    })
    const upstream = input.createUpstream
      ? input.createUpstream(initialOffset)
      : createProzorroHttpsUpstream({
          ...input.upstreamOptions,
          initialOffset,
        })
    const scanned = await scanRelevantDetails({
      maximumDetailConcurrency,
      targets: synchronization.targets,
      upstream,
    })
    const results: ProzorroSyncTargetResult[] = []
    for (const target of synchronization.targets) {
      results.push(
        await input.dataSource.runTargetImport({
          idempotencyKey: synchronization.idempotencyKey,
          runId: createId(),
          startedAt,
          target,
          upstream: bufferedUpstream(scanned),
        }),
      )
    }
    return {
      fetchedDetails: scanned.details.size,
      scannedReferences: scanned.references.length,
      targets: results,
    }
  }

  return {
    async synchronizeFleet(request) {
      return synchronize({
        idempotencyKey: request.idempotencyKey,
        targets: await input.dataSource.listTargets(),
      })
    },

    async synchronizeMunicipality(request) {
      if (
        request.lookbackHours !== undefined &&
        (!Number.isInteger(request.lookbackHours) ||
          request.lookbackHours < 1 ||
          request.lookbackHours > 24 * 365)
      ) {
        throw new TypeError('Invalid manual Prozorro lookback.')
      }
      const resolution = await input.dataSource.findTarget(
        request.municipalityId,
      )
      if (resolution.kind !== 'ready') {
        return {
          fetchedDetails: 0,
          scannedReferences: 0,
          targets: [resolution],
        }
      }
      return synchronize({
        idempotencyKey: request.idempotencyKey,
        ...(request.lookbackHours === undefined
          ? {}
          : { lookbackHours: request.lookbackHours }),
        targets: [resolution.target],
      })
    },
  }
}
