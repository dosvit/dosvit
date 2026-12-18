import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import { openBudgetFeatureDefinition } from '@dosvit/open-budget/definition'
import {
  createDrizzleOpenBudgetRepository,
  createOpenBudgetHttpsOfficialSource,
  type OfficialBudgetSource,
  type OpenBudgetHttpsOfficialSourceOptions,
  OpenBudgetHttpsSourceError,
  synchronizeOfficialBudgetProjection,
} from '@dosvit/open-budget/server'

export type OpenBudgetSyncTarget = {
  readonly municipalityId: string
  readonly budgetId: string
}

export type OpenBudgetSyncTargetResolution =
  | { readonly kind: 'ready'; readonly target: OpenBudgetSyncTarget }
  | {
      readonly kind:
        | 'feature-disabled'
        | 'municipality-not-found'
        | 'not-configured'
      readonly municipalityId: string
    }

export type OpenBudgetSyncTargetResult =
  | {
      readonly kind: 'synchronized'
      readonly municipalityId: string
      readonly budgetId: string
      readonly fetchedAt: string
    }
  | {
      readonly kind: 'failed'
      readonly municipalityId: string
      readonly failureCode: string
    }
  | {
      readonly kind:
        | 'feature-disabled'
        | 'municipality-not-found'
        | 'not-configured'
      readonly municipalityId: string
    }

export type OpenBudgetSynchronizationResult = {
  readonly targets: readonly OpenBudgetSyncTargetResult[]
}

export type OpenBudgetSyncDataSource = {
  readonly findTarget: (
    municipalityId: string,
  ) => Promise<OpenBudgetSyncTargetResolution>
  readonly listTargets: () => Promise<readonly OpenBudgetSyncTarget[]>
  readonly synchronizeTarget: (input: {
    readonly target: OpenBudgetSyncTarget
    readonly source: OfficialBudgetSource
  }) => Promise<OpenBudgetSyncTargetResult>
}

export type OpenBudgetSyncOperations = {
  readonly synchronizeMunicipality: (input: {
    readonly municipalityId: string
    readonly idempotencyKey: string
  }) => Promise<OpenBudgetSynchronizationResult>
  readonly synchronizeFleet: (input: {
    readonly idempotencyKey: string
  }) => Promise<OpenBudgetSynchronizationResult>
}

const isFeatureEnabled = (
  municipality: ReadyMunicipality,
  featureKey: string,
): boolean =>
  municipality.enabledFeatures.some((feature) => feature.key === featureKey)

export const createRuntimeOpenBudgetSyncDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): OpenBudgetSyncDataSource => {
  const resolveTarget = async (
    municipality: ReadyMunicipality,
  ): Promise<OpenBudgetSyncTargetResolution> => {
    if (!isFeatureEnabled(municipality, openBudgetFeatureDefinition.key)) {
      return { kind: 'feature-disabled', municipalityId: municipality.id }
    }
    return runtime.withTenantDatabase(municipality, async (database) => {
      const repository = createDrizzleOpenBudgetRepository(database, {
        municipalityId: municipality.id,
        createAuditWriter: () => ({
          append: async (): Promise<never> => {
            throw new Error('Synchronization cannot write settings audits.')
          },
        }),
      })
      const settings = (await repository.adminOverview()).settings
      if (
        settings.mode !== 'official' ||
        settings.officialBudgetId === null ||
        !/^\d{10}$/u.test(settings.officialBudgetId)
      ) {
        return { kind: 'not-configured', municipalityId: municipality.id }
      }
      return {
        kind: 'ready',
        target: {
          municipalityId: municipality.id,
          budgetId: settings.officialBudgetId,
        },
      }
    })
  }

  return {
    async findTarget(municipalityId) {
      const municipality =
        await runtime.resolveReadyMunicipalityById(municipalityId)
      return municipality
        ? resolveTarget(municipality)
        : { kind: 'municipality-not-found', municipalityId }
    },

    async listTargets() {
      const targets: OpenBudgetSyncTarget[] = []
      for (const municipality of await runtime.listReadyMunicipalities()) {
        const resolution = await resolveTarget(municipality)
        if (resolution.kind === 'ready') targets.push(resolution.target)
      }
      return targets.sort((left, right) =>
        left.municipalityId.localeCompare(right.municipalityId),
      )
    },

    async synchronizeTarget(input) {
      const municipality = await runtime.resolveReadyMunicipalityById(
        input.target.municipalityId,
      )
      if (!municipality) {
        return {
          kind: 'municipality-not-found',
          municipalityId: input.target.municipalityId,
        }
      }
      const current = await resolveTarget(municipality)
      if (current.kind !== 'ready') return current
      if (current.target.budgetId !== input.target.budgetId) {
        return { kind: 'not-configured', municipalityId: municipality.id }
      }
      return runtime.withTenantDatabase(municipality, async (database) => {
        const repository = createDrizzleOpenBudgetRepository(database, {
          municipalityId: municipality.id,
          createAuditWriter: () => ({
            append: async (): Promise<never> => {
              throw new Error('Synchronization cannot write settings audits.')
            },
          }),
        })
        try {
          const projection = await synchronizeOfficialBudgetProjection(
            input.source,
            repository,
            current.target.budgetId,
          )
          return {
            kind: 'synchronized',
            municipalityId: municipality.id,
            budgetId: projection.budgetId,
            fetchedAt: projection.fetchedAt,
          }
        } catch (error) {
          return {
            kind: 'failed',
            municipalityId: municipality.id,
            failureCode:
              error instanceof OpenBudgetHttpsSourceError
                ? error.code
                : 'target-synchronization-failed',
          }
        }
      })
    },
  }
}

export const createOpenBudgetSyncOperations = (input: {
  readonly dataSource: OpenBudgetSyncDataSource
  readonly source?: OfficialBudgetSource
  readonly sourceOptions?: OpenBudgetHttpsOfficialSourceOptions
}): OpenBudgetSyncOperations => {
  const source =
    input.source ?? createOpenBudgetHttpsOfficialSource(input.sourceOptions)
  return {
    async synchronizeMunicipality(request) {
      const resolution = await input.dataSource.findTarget(
        request.municipalityId,
      )
      if (resolution.kind !== 'ready') return { targets: [resolution] }
      return {
        targets: [
          await input.dataSource.synchronizeTarget({
            target: resolution.target,
            source,
          }),
        ],
      }
    },

    async synchronizeFleet(request) {
      const targets: OpenBudgetSyncTargetResult[] = []
      for (const target of await input.dataSource.listTargets()) {
        targets.push(
          await input.dataSource.synchronizeTarget({ target, source }),
        )
      }
      return { targets }
    },
  }
}
