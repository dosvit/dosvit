import type {
  CommunityStructureAdminDetail,
  CommunityStructureAdminItem,
  CommunityStructureDictionary,
  CommunityStructureDictionaryKind,
  CommunityStructureDictionaryWrite,
  CommunityStructurePublicDetail,
  CommunityStructureStatistics,
  CommunityStructureStoredObject,
  CommunityStructureTreeNode,
  CommunityStructureUnitKind,
  CommunityStructureUnitReference,
  CommunityStructureUnitStatus,
  CommunityStructureUnitWrite,
} from '@dosvit/contracts/community-structure'

import type {
  StoredCommunityStructureUnit,
  StoredElectedTerm,
} from './unit-model'

export type CommunityStructureAdminListQuery = {
  readonly page: number
  readonly pageSize: number
  readonly search?: string | undefined
  readonly kind?: CommunityStructureUnitKind | undefined
  readonly status?: CommunityStructureUnitStatus | undefined
}

export type CommunityStructureAdminList = {
  readonly items: CommunityStructureAdminItem[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
  readonly statistics: CommunityStructureStatistics
}

export type CommunityStructurePublicTree = {
  readonly roots: CommunityStructureTreeNode[]
  readonly total: number
}

export type CommunityStructureMutationResult =
  | {
      readonly kind: 'saved'
      readonly unit: CommunityStructureAdminDetail
    }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'hierarchy-conflict' }
  | { readonly kind: 'kind-conflict' }
  | { readonly kind: 'term-conflict' }
  | { readonly kind: 'reference-not-found' }
  | { readonly kind: 'object-not-ready' }
  | { readonly kind: 'nested-id-conflict' }

export type CommunityStructureDictionaryMutationResult =
  | { readonly kind: 'saved'; readonly value: CommunityStructureDictionary }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'title-conflict' }
  | { readonly kind: 'in-use' }

export type CommunityStructureDictionaryRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'in-use' }

export type CommunityStructureMutation = {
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

export type CommunityStructureAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'community-structure'
  readonly action:
    | 'community-structure.unit.created'
    | 'community-structure.unit.updated'
    | 'community-structure.party.created'
    | 'community-structure.party.updated'
    | 'community-structure.party.removed'
    | 'community-structure.commission.created'
    | 'community-structure.commission.updated'
    | 'community-structure.commission.removed'
  readonly target: {
    readonly type:
      | 'community-structure-unit'
      | 'community-structure-party'
      | 'community-structure-commission'
    readonly id: string
  }
  readonly details: {
    readonly slug: string | null
    readonly kind: CommunityStructureUnitKind | null
    readonly status: CommunityStructureUnitStatus | null
    readonly title: string | null
  }
  readonly occurredAt: Date
}

export type CommunityStructureAuditWriter = {
  readonly append: (event: CommunityStructureAuditEvent) => Promise<unknown>
}

export type CommunityStructureRepository = {
  listPublic(
    search: string | undefined,
    now: Date,
  ): Promise<CommunityStructurePublicTree>
  findPublic(
    slug: string,
    now: Date,
  ): Promise<CommunityStructurePublicDetail | null>
  listAdmin(
    query: CommunityStructureAdminListQuery,
  ): Promise<CommunityStructureAdminList>
  findAdmin(
    id: string,
    now: Date,
  ): Promise<CommunityStructureAdminDetail | null>
  listReferences(): Promise<CommunityStructureUnitReference[]>
  listRelatedDocumentIds(unitId: string): Promise<string[]>
  create(
    input: CommunityStructureUnitWrite,
    mutation: CommunityStructureMutation,
  ): Promise<CommunityStructureMutationResult>
  update(
    id: string,
    input: CommunityStructureUnitWrite,
    mutation: CommunityStructureMutation,
  ): Promise<CommunityStructureMutationResult>
  listDictionaries(
    kind: CommunityStructureDictionaryKind,
  ): Promise<CommunityStructureDictionary[]>
  createDictionary(
    kind: CommunityStructureDictionaryKind,
    input: CommunityStructureDictionaryWrite,
    mutation: CommunityStructureMutation,
  ): Promise<CommunityStructureDictionaryMutationResult>
  updateDictionary(
    kind: CommunityStructureDictionaryKind,
    id: string,
    input: CommunityStructureDictionaryWrite,
    mutation: CommunityStructureMutation,
  ): Promise<CommunityStructureDictionaryMutationResult>
  removeDictionary(
    kind: CommunityStructureDictionaryKind,
    id: string,
    mutation: CommunityStructureMutation,
  ): Promise<CommunityStructureDictionaryRemoveResult>
}

export type CommunityStructureStoredObjectSeed =
  CommunityStructureStoredObject & {
    readonly municipalityId: string
    readonly ownerFeature: string
    readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
  }

export type CommunityStructureRepositorySeed = {
  readonly municipalityId?: string
  readonly units?: readonly StoredCommunityStructureUnit[]
  readonly parties?: readonly CommunityStructureDictionary[]
  readonly commissions?: readonly CommunityStructureDictionary[]
  readonly storedObjects?: readonly CommunityStructureStoredObjectSeed[]
}

export type InMemoryCommunityStructureRepository =
  CommunityStructureRepository & {
    readonly listAuditEvents: () => readonly CommunityStructureAuditEvent[]
  }

export const createCommunityStructureAuditEvent = (
  action: CommunityStructureAuditEvent['action'],
  unit: CommunityStructureAdminDetail,
  mutation: CommunityStructureMutation,
): CommunityStructureAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'community-structure',
  action,
  target: {
    type: 'community-structure-unit',
    id: unit.id,
  },
  details: {
    slug: unit.slug,
    kind: unit.kind,
    status: unit.status,
    title: null,
  },
  occurredAt: mutation.occurredAt,
})

export const createCommunityStructureDictionaryAuditEvent = (
  action: Extract<
    CommunityStructureAuditEvent['action'],
    | `community-structure.party.${string}`
    | `community-structure.commission.${string}`
  >,
  kind: CommunityStructureDictionaryKind,
  value: CommunityStructureDictionary,
  mutation: CommunityStructureMutation,
): CommunityStructureAuditEvent => ({
  actor: { kind: 'authenticated', ...mutation.actor },
  requestId: mutation.requestId,
  featureKey: 'community-structure',
  action,
  target: {
    type:
      kind === 'party'
        ? 'community-structure-party'
        : 'community-structure-commission',
    id: value.id,
  },
  details: {
    slug: null,
    kind: null,
    status: null,
    title: value.title,
  },
  occurredAt: mutation.occurredAt,
})

export const copyStoredElectedTerm = (
  term: StoredElectedTerm,
): StoredElectedTerm => ({
  ...term,
  districtAddresses: [...term.districtAddresses],
})

export const copyStoredCommunityStructureUnit = (
  unit: StoredCommunityStructureUnit,
): StoredCommunityStructureUnit => {
  if (unit.kind === 'department') {
    return {
      ...unit,
      phones: [...unit.phones],
      emails: [...unit.emails],
      websites: [...unit.websites],
      addressData: unit.addressData ? { ...unit.addressData } : null,
      schedule: unit.schedule.map((entry) => ({ ...entry })),
      photo: unit.photo ? { ...unit.photo } : null,
      files: unit.files.map((file) => ({
        ...file,
        object: { ...file.object },
      })),
      reports: unit.reports.map((file) => ({
        ...file,
        object: { ...file.object },
      })),
      relatedDocumentIds: [...unit.relatedDocumentIds],
    }
  }
  return {
    ...unit,
    phones: [...unit.phones],
    emails: [...unit.emails],
    websites: [...unit.websites],
    addressData: unit.addressData ? { ...unit.addressData } : null,
    schedule: unit.schedule.map((entry) => ({ ...entry })),
    photo: unit.photo ? { ...unit.photo } : null,
    files: unit.files.map((file) => ({ ...file, object: { ...file.object } })),
    reports: unit.reports.map((file) => ({
      ...file,
      object: { ...file.object },
    })),
    relatedDocumentIds: [...unit.relatedDocumentIds],
    activities: unit.activities.map((activity) => ({ ...activity })),
    authorities: [...unit.authorities],
    electedTerms: unit.electedTerms.map(copyStoredElectedTerm),
  }
}
