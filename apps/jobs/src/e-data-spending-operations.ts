import { createHash, randomUUID } from 'node:crypto'
import type {
  EDataSpendingImportRun,
  EDataSpendingSourceKind,
} from '@dosvit/contracts/e-data-spending'
import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { eDataSpendingFeatureDefinition } from '@dosvit/e-data-spending/definition'
import {
  createDrizzleEDataSpendingRepository,
  createEDataSpendingHttpsUpstream,
  type EDataSpendingHttpsUpstreamOptions,
  EDataSpendingImportExecutionError,
  type EDataSpendingOwnerDirectory,
  type EDataSpendingUpstream,
  runEDataSpendingImport,
} from '@dosvit/e-data-spending/server'

import {
  loadActiveProcurementOwners,
  procurementOwnerSourceAccess,
} from './procurement-owner-directory'

const millisecondsPerDay = 86_400_000
const defaultTransactionLookbackDays = 31

export type EDataSpendingSyncTargetResolution =
  | { readonly kind: 'ready'; readonly municipalityId: string }
  | { readonly kind: 'feature-disabled'; readonly municipalityId: string }
  | { readonly kind: 'municipality-not-found'; readonly municipalityId: string }

export type EDataSpendingSyncTargetResult =
  | {
      readonly kind: 'synchronized'
      readonly municipalityId: string
      readonly sourceKind: EDataSpendingSourceKind
      readonly run: EDataSpendingImportRun
    }
  | {
      readonly kind: 'failed'
      readonly municipalityId: string
      readonly sourceKind: EDataSpendingSourceKind
      readonly failureCode: string
    }
  | {
      readonly kind: 'feature-disabled' | 'municipality-not-found'
      readonly municipalityId: string
      readonly sourceKind: EDataSpendingSourceKind
    }

export type EDataSpendingSynchronizationResult = {
  readonly targets: readonly EDataSpendingSyncTargetResult[]
}

export type EDataSpendingSyncDataSource = {
  readonly findTarget: (
    municipalityId: string,
  ) => Promise<EDataSpendingSyncTargetResolution>
  readonly listTargets: () => Promise<readonly string[]>
  readonly runTargetImport: (input: {
    readonly municipalityId: string
    readonly sourceKind: EDataSpendingSourceKind
    readonly idempotencyKey: string
    readonly runId: string
    readonly startedAt: Date
    readonly dateFrom: string
    readonly dateTo: string
    readonly trigger: 'manual' | 'scheduled'
    readonly upstream: EDataSpendingUpstream
  }) => Promise<EDataSpendingSyncTargetResult>
}

export type EDataSpendingSyncOperations = {
  readonly synchronizeMunicipality: (input: {
    readonly municipalityId: string
    readonly sourceKind: EDataSpendingSourceKind
    readonly idempotencyKey: string
  }) => Promise<EDataSpendingSynchronizationResult>
  readonly synchronizeFleet: (input: {
    readonly idempotencyKey: string
  }) => Promise<EDataSpendingSynchronizationResult>
}

const isFeatureEnabled = (
  municipality: ReadyMunicipality,
  featureKey: string,
): boolean =>
  municipality.enabledFeatures.some((feature) => feature.key === featureKey)

export const createRuntimeEDataSpendingSyncDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): EDataSpendingSyncDataSource => {
  const resolveEnabled = async (
    municipalityId: string,
  ): Promise<ReadyMunicipality> => {
    const municipality =
      await runtime.resolveReadyMunicipalityById(municipalityId)
    if (
      !municipality ||
      !isFeatureEnabled(municipality, eDataSpendingFeatureDefinition.key)
    ) {
      throw new Error('E-data Spending is no longer enabled.')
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
      if (!isFeatureEnabled(municipality, eDataSpendingFeatureDefinition.key)) {
        return { kind: 'feature-disabled', municipalityId }
      }
      return { kind: 'ready', municipalityId }
    },

    async listTargets() {
      return (await runtime.listReadyMunicipalities())
        .filter((municipality) =>
          isFeatureEnabled(municipality, eDataSpendingFeatureDefinition.key),
        )
        .map((municipality) => municipality.id)
        .sort()
    },

    async runTargetImport(input) {
      let municipality: ReadyMunicipality
      try {
        municipality = await resolveEnabled(input.municipalityId)
      } catch {
        return {
          kind: 'feature-disabled',
          municipalityId: input.municipalityId,
          sourceKind: input.sourceKind,
        }
      }
      return runtime.withTenantDatabase(municipality, async (database) => {
        const repository = createDrizzleEDataSpendingRepository(database, {
          municipalityId: municipality.id,
          createAuditWriter: () => ({
            append: async (): Promise<never> => {
              throw new Error('Synchronization cannot write About audits.')
            },
          }),
        })
        const owners: EDataSpendingOwnerDirectory = {
          loadActiveOwners: async () => {
            const latest = await resolveEnabled(municipality.id)
            const enabledFeatureKeys = new Set(
              latest.enabledFeatures.map((feature) => feature.key),
            )
            return {
              state: 'available',
              owners: await loadActiveProcurementOwners(
                database,
                procurementOwnerSourceAccess(enabledFeatureKeys),
              ),
            }
          },
        }
        try {
          const run = await runEDataSpendingImport(
            input.sourceKind === 'transaction'
              ? {
                  id: input.runId,
                  idempotencyKey: input.idempotencyKey,
                  trigger: input.trigger,
                  startedAt: input.startedAt,
                  sourceKind: input.sourceKind,
                  dateFrom: input.dateFrom,
                  dateTo: input.dateTo,
                }
              : {
                  id: input.runId,
                  idempotencyKey: input.idempotencyKey,
                  trigger: input.trigger,
                  startedAt: input.startedAt,
                  sourceKind: input.sourceKind,
                },
            { repository, owners, upstream: input.upstream },
          )
          return {
            kind: 'synchronized',
            municipalityId: municipality.id,
            sourceKind: input.sourceKind,
            run,
          }
        } catch (error) {
          return {
            kind: 'failed',
            municipalityId: municipality.id,
            sourceKind: input.sourceKind,
            failureCode:
              error instanceof EDataSpendingImportExecutionError
                ? error.code
                : 'target-import-failed',
          }
        }
      })
    },
  }
}

const dateOnly = (value: Date): string => value.toISOString().slice(0, 10)

const scopedIdempotencyKey = (
  base: string,
  municipalityId: string,
  sourceKind: EDataSpendingSourceKind,
): string =>
  `sync:${createHash('sha256')
    .update(base)
    .update('\0')
    .update(municipalityId)
    .update('\0')
    .update(sourceKind)
    .digest('hex')}`

export const createEDataSpendingSyncOperations = (input: {
  readonly dataSource: EDataSpendingSyncDataSource
  readonly upstream?: EDataSpendingUpstream
  readonly upstreamOptions?: EDataSpendingHttpsUpstreamOptions
  readonly transactionLookbackDays?: number
  readonly now?: () => Date
  readonly createRunId?: () => string
}): EDataSpendingSyncOperations => {
  const transactionLookbackDays =
    input.transactionLookbackDays ?? defaultTransactionLookbackDays
  if (
    !Number.isInteger(transactionLookbackDays) ||
    transactionLookbackDays < 1 ||
    transactionLookbackDays > 31
  ) {
    throw new TypeError('Transaction lookback must be between 1 and 31 days.')
  }
  const now = input.now ?? (() => new Date())
  const createRunId = input.createRunId ?? randomUUID
  const upstream =
    input.upstream ?? createEDataSpendingHttpsUpstream(input.upstreamOptions)

  const synchronize = async (
    municipalityId: string,
    sourceKind: EDataSpendingSourceKind,
    idempotencyKey: string,
    trigger: 'manual' | 'scheduled',
  ): Promise<EDataSpendingSyncTargetResult> => {
    const startedAt = now()
    const dateTo = dateOnly(startedAt)
    const dateFrom = dateOnly(
      new Date(
        startedAt.getTime() -
          (transactionLookbackDays - 1) * millisecondsPerDay,
      ),
    )
    return input.dataSource.runTargetImport({
      municipalityId,
      sourceKind,
      idempotencyKey,
      runId: createRunId(),
      startedAt,
      dateFrom,
      dateTo,
      trigger,
      upstream,
    })
  }

  return {
    async synchronizeMunicipality(request) {
      const target = await input.dataSource.findTarget(request.municipalityId)
      if (target.kind !== 'ready') {
        return {
          targets: [
            {
              kind: target.kind,
              municipalityId: target.municipalityId,
              sourceKind: request.sourceKind,
            },
          ],
        }
      }
      return {
        targets: [
          await synchronize(
            target.municipalityId,
            request.sourceKind,
            request.idempotencyKey,
            'manual',
          ),
        ],
      }
    },

    async synchronizeFleet(request) {
      const targets: EDataSpendingSyncTargetResult[] = []
      for (const municipalityId of await input.dataSource.listTargets()) {
        for (const sourceKind of ['transaction', 'contract'] as const) {
          targets.push(
            await synchronize(
              municipalityId,
              sourceKind,
              scopedIdempotencyKey(
                request.idempotencyKey,
                municipalityId,
                sourceKind,
              ),
              'scheduled',
            ),
          )
        }
      }
      return { targets }
    },
  }
}
