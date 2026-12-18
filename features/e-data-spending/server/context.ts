import type { EDataSpendingSourceKind } from '@dosvit/contracts/e-data-spending'
import type { EDataSpendingRepository } from './repository'

export type EDataSpendingActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type EDataSpendingMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type EDataSpendingSyncPublisher = {
  readonly requestSync: (input: {
    readonly municipalityId: string
    readonly sourceKind: EDataSpendingSourceKind
    readonly idempotencyKey: string
  }) => Promise<void>
}

/** The API host selects one municipality database before this is constructed. */
export type EDataSpendingServerContext = {
  readonly actor: EDataSpendingActor | null
  readonly municipality: EDataSpendingMunicipality
  readonly requestId: string
  readonly now: Date
  readonly eDataSpendingFreshnessWindowMilliseconds: number | null
  readonly eDataSpendingRepository: EDataSpendingRepository
  readonly eDataSpendingSyncPublisher?: EDataSpendingSyncPublisher
}
