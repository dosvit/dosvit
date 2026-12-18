import type { DocumentReference } from '@dosvit/contracts/documents'

import type { CommunityStructureRepository } from './repository'

export type CommunityStructureActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type CommunityStructureMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

/** Authoritative Documents stay behind their owning repository. */
export type CommunityStructureDocumentResolver = {
  readonly resolvePublicReferences: (
    ids: readonly string[],
  ) => Promise<DocumentReference[]>
  readonly resolveAdminReferences: (
    ids: readonly string[],
  ) => Promise<DocumentReference[]>
}

/**
 * The host resolves tenant identity and binds the repository to exactly one
 * municipality database before any feature procedure runs.
 */
export type CommunityStructureServerContext = {
  readonly actor: CommunityStructureActor | null
  readonly municipality: CommunityStructureMunicipality
  readonly requestId: string
  readonly now: Date
  readonly communityStructureRepository: CommunityStructureRepository
  readonly communityStructureDocumentResolver?: CommunityStructureDocumentResolver
}
