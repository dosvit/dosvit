import type { DocumentReference } from '@dosvit/contracts/documents'

import type { EnterprisesRegistryRepository } from './repository'

export type EnterprisesRegistryActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type EnterprisesRegistryMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type EnterprisesRegistrySearchAction =
  | 'archive-enterprise'
  | 'create-enterprise'
  | 'create-ownership-type'
  | 'create-sector'
  | 'set-enterprise-status'
  | 'set-ownership-type-state'
  | 'set-sector-state'
  | 'update-enterprise'
  | 'update-ownership-type'
  | 'update-sector'

export type EnterprisesRegistrySearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: EnterprisesRegistrySearchAction
  readonly targetId: string
}

export type EnterprisesRegistrySearchPublisher = {
  readonly requestEnterpriseProjection: (
    mutation: EnterprisesRegistrySearchMutation,
  ) => Promise<void>
  readonly requestEnterprisesRegistryRebuild: (
    mutation: EnterprisesRegistrySearchMutation,
  ) => Promise<void>
}

/** Documents remain authoritative in their owning feature repository. */
export type EnterprisesRegistryDocumentResolver = {
  readonly resolvePublicReferences: (
    ids: readonly string[],
  ) => Promise<DocumentReference[]>
  readonly resolveAdminReferences: (
    ids: readonly string[],
  ) => Promise<DocumentReference[]>
}

/**
 * The host resolves the municipality, actor, and clock. The feature receives
 * a repository already bound to exactly one municipality database.
 */
export type EnterprisesRegistryServerContext = {
  readonly actor: EnterprisesRegistryActor | null
  readonly municipality: EnterprisesRegistryMunicipality
  readonly requestId: string
  readonly now: Date
  readonly enterprisesRegistryRepository: EnterprisesRegistryRepository
  readonly enterprisesRegistryDocumentResolver?: EnterprisesRegistryDocumentResolver
  readonly enterprisesRegistrySearchPublisher?: EnterprisesRegistrySearchPublisher
}
