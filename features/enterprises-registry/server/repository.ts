import type {
  EnterpriseDetail,
  EnterpriseDictionaryEntry,
  EnterpriseDictionaryWrite,
  EnterpriseFacets,
  EnterpriseOwnershipType,
  EnterpriseOwnershipTypeWrite,
  EnterpriseReference,
  EnterpriseSelectableStatus,
  EnterpriseStatistics,
  EnterpriseStatus,
  EnterpriseStoredObject,
  EnterpriseSummary,
  EnterpriseWrite,
} from '@dosvit/contracts/enterprises-registry'

export type EnterpriseListQuery = {
  readonly page: number
  readonly pageSize: number
  readonly search?: string | undefined
  readonly sectorIds: readonly string[]
  readonly ownershipTypeIds: readonly string[]
  readonly territorialUnitIds: readonly string[]
}

export type EnterpriseAdminListQuery = EnterpriseListQuery & {
  readonly statuses: readonly EnterpriseStatus[]
}

export type EnterpriseList = {
  readonly items: EnterpriseSummary[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}

export type EnterpriseAdminList = EnterpriseList & {
  readonly statistics: EnterpriseStatistics
}

export type EnterprisesRegistryMutation = {
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type EnterprisesRegistryAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'enterprises-registry'
  readonly action:
    | 'enterprises-registry.enterprise.created'
    | 'enterprises-registry.enterprise.updated'
    | 'enterprises-registry.enterprise.activated'
    | 'enterprises-registry.enterprise.deactivated'
    | 'enterprises-registry.enterprise.archived'
    | 'enterprises-registry.sector.created'
    | 'enterprises-registry.sector.updated'
    | 'enterprises-registry.sector.activated'
    | 'enterprises-registry.sector.deactivated'
    | 'enterprises-registry.sectors.reordered'
    | 'enterprises-registry.ownership-type.created'
    | 'enterprises-registry.ownership-type.updated'
    | 'enterprises-registry.ownership-type.activated'
    | 'enterprises-registry.ownership-type.deactivated'
    | 'enterprises-registry.ownership-types.reordered'
  readonly target: {
    readonly type:
      | 'enterprise'
      | 'enterprise-sector'
      | 'enterprise-sectors'
      | 'enterprise-ownership-type'
      | 'enterprise-ownership-types'
    readonly id: string
  }
  readonly details: Readonly<
    Record<string, string | boolean | number | readonly string[]>
  >
  readonly occurredAt: Date
}

export type EnterprisesRegistryAuditWriter = {
  readonly append: (event: EnterprisesRegistryAuditEvent) => Promise<unknown>
}

export type EnterpriseMutationResult =
  | { readonly kind: 'saved'; readonly enterprise: EnterpriseDetail }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'territorial-unit-not-found' }
  | { readonly kind: 'dictionary-not-found' }
  | { readonly kind: 'dictionary-inactive' }
  | { readonly kind: 'object-not-ready' }
  | { readonly kind: 'invalid-state' }

export type SectorMutationResult =
  | { readonly kind: 'saved'; readonly sector: EnterpriseDictionaryEntry }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'title-conflict' }
  | { readonly kind: 'order-conflict' }

export type OwnershipTypeMutationResult =
  | {
      readonly kind: 'saved'
      readonly ownershipType: EnterpriseOwnershipType
    }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'title-conflict' }
  | { readonly kind: 'order-conflict' }

export type SectorReorderResult =
  | {
      readonly kind: 'saved'
      readonly sectors: readonly EnterpriseDictionaryEntry[]
    }
  | { readonly kind: 'order-conflict' }

export type OwnershipTypeReorderResult =
  | {
      readonly kind: 'saved'
      readonly ownershipTypes: readonly EnterpriseOwnershipType[]
    }
  | { readonly kind: 'order-conflict' }

export type EnterprisesRegistryRepository = {
  listPublic(query: EnterpriseListQuery): Promise<EnterpriseList>
  findPublic(slug: string): Promise<EnterpriseDetail | null>
  publicFacets(): Promise<EnterpriseFacets>
  resolveReferences(ids: readonly string[]): Promise<EnterpriseReference[]>
  listAdmin(query: EnterpriseAdminListQuery): Promise<EnterpriseAdminList>
  findAdmin(id: string): Promise<EnterpriseDetail | null>
  statistics(): Promise<EnterpriseStatistics>
  create(
    status: EnterpriseSelectableStatus,
    input: EnterpriseWrite,
    mutation: EnterprisesRegistryMutation,
  ): Promise<EnterpriseMutationResult>
  update(
    id: string,
    input: EnterpriseWrite,
    mutation: EnterprisesRegistryMutation,
  ): Promise<EnterpriseMutationResult>
  setStatus(
    id: string,
    status: EnterpriseSelectableStatus,
    mutation: EnterprisesRegistryMutation,
  ): Promise<EnterpriseMutationResult>
  archive(
    id: string,
    mutation: EnterprisesRegistryMutation,
  ): Promise<EnterpriseMutationResult>
  listSectors(): Promise<EnterpriseDictionaryEntry[]>
  createSector(
    input: EnterpriseDictionaryWrite,
    mutation: EnterprisesRegistryMutation,
  ): Promise<SectorMutationResult>
  updateSector(
    id: string,
    input: EnterpriseDictionaryWrite,
    mutation: EnterprisesRegistryMutation,
  ): Promise<SectorMutationResult>
  setSectorState(
    id: string,
    isActive: boolean,
    mutation: EnterprisesRegistryMutation,
  ): Promise<SectorMutationResult>
  reorderSectors(
    orderedIds: readonly string[],
    mutation: EnterprisesRegistryMutation,
  ): Promise<SectorReorderResult>
  listOwnershipTypes(): Promise<EnterpriseOwnershipType[]>
  createOwnershipType(
    input: EnterpriseOwnershipTypeWrite,
    mutation: EnterprisesRegistryMutation,
  ): Promise<OwnershipTypeMutationResult>
  updateOwnershipType(
    id: string,
    input: EnterpriseOwnershipTypeWrite,
    mutation: EnterprisesRegistryMutation,
  ): Promise<OwnershipTypeMutationResult>
  setOwnershipTypeState(
    id: string,
    isActive: boolean,
    mutation: EnterprisesRegistryMutation,
  ): Promise<OwnershipTypeMutationResult>
  reorderOwnershipTypes(
    orderedIds: readonly string[],
    mutation: EnterprisesRegistryMutation,
  ): Promise<OwnershipTypeReorderResult>
}

export type EnterprisesRegistryRepositorySeed = {
  readonly municipalityId?: string
  readonly sectors?: readonly EnterpriseDictionaryEntry[]
  readonly ownershipTypes?: readonly EnterpriseOwnershipType[]
  readonly enterprises?: readonly EnterpriseDetail[]
  readonly storedObjects?: readonly EnterpriseStoredObjectSeed[]
}

export type EnterpriseStoredObjectSeed = EnterpriseStoredObject & {
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
}

export type InMemoryEnterprisesRegistryRepository =
  EnterprisesRegistryRepository & {
    readonly listAuditEvents: () => readonly EnterprisesRegistryAuditEvent[]
  }

const auditActor = (mutation: EnterprisesRegistryMutation) => ({
  kind: 'authenticated' as const,
  ...mutation.actor,
})

export const createEnterpriseAuditEvent = (
  action: Extract<
    EnterprisesRegistryAuditEvent['action'],
    `enterprises-registry.enterprise.${string}`
  >,
  enterprise: EnterpriseDetail,
  mutation: EnterprisesRegistryMutation,
): EnterprisesRegistryAuditEvent => ({
  actor: auditActor(mutation),
  requestId: mutation.requestId,
  featureKey: 'enterprises-registry',
  action,
  target: { type: 'enterprise', id: enterprise.id },
  details: {
    slug: enterprise.slug,
    status: enterprise.status,
    sectorId: enterprise.sector.id,
    ownershipTypeId: enterprise.ownershipType.id,
    galleryCount: enterprise.gallery.length,
    attachmentCount: enterprise.attachments.length,
    relatedDocumentCount: enterprise.relatedDocumentIds.length,
  },
  occurredAt: mutation.occurredAt,
})

export const createSectorAuditEvent = (
  action: Extract<
    EnterprisesRegistryAuditEvent['action'],
    `enterprises-registry.sector.${string}`
  >,
  sector: EnterpriseDictionaryEntry,
  mutation: EnterprisesRegistryMutation,
): EnterprisesRegistryAuditEvent => ({
  actor: auditActor(mutation),
  requestId: mutation.requestId,
  featureKey: 'enterprises-registry',
  action,
  target: { type: 'enterprise-sector', id: sector.id },
  details: {
    title: sector.title,
    isActive: sector.isActive,
  },
  occurredAt: mutation.occurredAt,
})

export const createOwnershipTypeAuditEvent = (
  action: Extract<
    EnterprisesRegistryAuditEvent['action'],
    `enterprises-registry.ownership-type.${string}`
  >,
  ownershipType: EnterpriseOwnershipType,
  mutation: EnterprisesRegistryMutation,
): EnterprisesRegistryAuditEvent => ({
  actor: auditActor(mutation),
  requestId: mutation.requestId,
  featureKey: 'enterprises-registry',
  action,
  target: {
    type: 'enterprise-ownership-type',
    id: ownershipType.id,
  },
  details: {
    title: ownershipType.title,
    isActive: ownershipType.isActive,
  },
  occurredAt: mutation.occurredAt,
})

export const createDictionaryReorderAuditEvent = (
  dictionary: 'sectors' | 'ownership-types',
  orderedIds: readonly string[],
  mutation: EnterprisesRegistryMutation,
): EnterprisesRegistryAuditEvent => ({
  actor: auditActor(mutation),
  requestId: mutation.requestId,
  featureKey: 'enterprises-registry',
  action:
    dictionary === 'sectors'
      ? 'enterprises-registry.sectors.reordered'
      : 'enterprises-registry.ownership-types.reordered',
  target: {
    type:
      dictionary === 'sectors'
        ? 'enterprise-sectors'
        : 'enterprise-ownership-types',
    id: mutation.actor.municipalityId,
  },
  details: { orderedIds },
  occurredAt: mutation.occurredAt,
})
