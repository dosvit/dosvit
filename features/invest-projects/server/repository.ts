import type {
  InvestmentProjectAdminDetail,
  InvestmentProjectAdminList,
  InvestmentProjectAdminListInput,
  InvestmentProjectCategory,
  InvestmentProjectCategoryCreate,
  InvestmentProjectCategoryUpdate,
  InvestmentProjectDateOnly,
  InvestmentProjectFacetInput,
  InvestmentProjectFacets,
  InvestmentProjectFundingSource,
  InvestmentProjectFundingSourceCreate,
  InvestmentProjectFundingSourceUpdate,
  InvestmentProjectLifecycle,
  InvestmentProjectPublicDetail,
  InvestmentProjectPublicList,
  InvestmentProjectPublicListInput,
  InvestmentProjectStatistics,
  InvestmentProjectStoredObject,
  InvestmentProjectTag,
  InvestmentProjectTagCreate,
  InvestmentProjectTagUpdate,
} from '@dosvit/contracts/invest-projects'

import type { PreparedInvestmentProjectWrite } from './rich-text-policy'

export type InvestmentProjectRecord = Omit<
  InvestmentProjectAdminDetail,
  'progress'
>

export type InvestmentProjectMutation = {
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

export type InvestmentProjectAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'invest-projects'
  readonly action:
    | 'invest-projects.project.created'
    | 'invest-projects.project.updated'
    | 'invest-projects.project.published'
    | 'invest-projects.project.unpublished'
    | 'invest-projects.project.archived'
    | 'invest-projects.project.restored'
    | 'invest-projects.category.created'
    | 'invest-projects.category.updated'
    | 'invest-projects.category.deactivated'
    | 'invest-projects.category.reactivated'
    | 'invest-projects.funding-source.created'
    | 'invest-projects.funding-source.updated'
    | 'invest-projects.funding-source.deactivated'
    | 'invest-projects.funding-source.reactivated'
    | 'invest-projects.tag.created'
    | 'invest-projects.tag.updated'
  readonly target: {
    readonly type:
      | 'investment-project'
      | 'investment-project-category'
      | 'investment-project-funding-source'
      | 'investment-project-tag'
    readonly id: string
  }
  readonly details: {
    readonly previousRevision: number | null
    readonly revision: number
    readonly previousLifecycle: InvestmentProjectLifecycle | null
    readonly lifecycle: InvestmentProjectLifecycle | null
    readonly affectedPublishedProjects: number
  }
  readonly occurredAt: Date
}

export type InvestmentProjectAuditWriter = {
  readonly append: (event: InvestmentProjectAuditEvent) => Promise<unknown>
}

export type InvestmentProjectMutationResult =
  | {
      readonly kind: 'saved'
      readonly project: InvestmentProjectAdminDetail
    }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'revision-conflict' }
  | { readonly kind: 'reference-not-found' }
  | { readonly kind: 'object-not-ready' }
  | { readonly kind: 'inactive-reference' }
  | { readonly kind: 'nested-id-conflict' }
  | { readonly kind: 'invalid-state' }

export type InvestmentProjectDictionaryMutationResult<
  Item extends InvestmentProjectCategory | InvestmentProjectFundingSource,
> =
  | {
      readonly kind: 'saved'
      readonly item: Item
      readonly affectedPublishedProjects: number
    }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'name-conflict' }
  | { readonly kind: 'revision-conflict' }
  | { readonly kind: 'invalid-state' }

export type InvestmentProjectTagMutationResult =
  | { readonly kind: 'saved'; readonly item: InvestmentProjectTag }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'name-conflict' }
  | { readonly kind: 'revision-conflict' }

export type InvestmentProjectStoredObjectSeed =
  InvestmentProjectStoredObject & {
    readonly municipalityId: string
    readonly ownerFeature: string
    readonly isReady: boolean
  }

export type InvestmentProjectsRepositorySeed = {
  readonly municipalityId: string
  readonly territorialUnitIds?: readonly string[]
  readonly categories?: readonly InvestmentProjectCategory[]
  readonly fundingSources?: readonly InvestmentProjectFundingSource[]
  readonly tags?: readonly InvestmentProjectTag[]
  readonly storedObjects?: readonly InvestmentProjectStoredObjectSeed[]
  readonly projects?: readonly InvestmentProjectRecord[]
}

export type InvestmentProjectsRepository = {
  listPublic(
    query: InvestmentProjectPublicListInput,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectPublicList>
  findPublic(
    slug: string,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectPublicDetail | null>
  facets(
    query: InvestmentProjectFacetInput,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectFacets>
  listAdmin(
    query: InvestmentProjectAdminListInput,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectAdminList>
  findAdmin(
    id: string,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectAdminDetail | null>
  createProject(
    input: PreparedInvestmentProjectWrite,
    mutation: InvestmentProjectMutation,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectMutationResult>
  updateProject(
    id: string,
    expectedRevision: number,
    input: PreparedInvestmentProjectWrite,
    mutation: InvestmentProjectMutation,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectMutationResult>
  publishProject(
    id: string,
    expectedRevision: number,
    mutation: InvestmentProjectMutation,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectMutationResult>
  unpublishProject(
    id: string,
    expectedRevision: number,
    mutation: InvestmentProjectMutation,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectMutationResult>
  archiveProject(
    id: string,
    expectedRevision: number,
    mutation: InvestmentProjectMutation,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectMutationResult>
  restoreProject(
    id: string,
    expectedRevision: number,
    mutation: InvestmentProjectMutation,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectMutationResult>
  listCategories(includeInactive: boolean): Promise<InvestmentProjectCategory[]>
  createCategory(
    input: InvestmentProjectCategoryCreate,
    mutation: InvestmentProjectMutation,
  ): Promise<
    InvestmentProjectDictionaryMutationResult<InvestmentProjectCategory>
  >
  updateCategory(
    input: InvestmentProjectCategoryUpdate,
    mutation: InvestmentProjectMutation,
  ): Promise<
    InvestmentProjectDictionaryMutationResult<InvestmentProjectCategory>
  >
  deactivateCategory(
    id: string,
    expectedRevision: number,
    mutation: InvestmentProjectMutation,
  ): Promise<
    InvestmentProjectDictionaryMutationResult<InvestmentProjectCategory>
  >
  reactivateCategory(
    id: string,
    expectedRevision: number,
    mutation: InvestmentProjectMutation,
  ): Promise<
    InvestmentProjectDictionaryMutationResult<InvestmentProjectCategory>
  >
  listFundingSources(
    includeInactive: boolean,
  ): Promise<InvestmentProjectFundingSource[]>
  createFundingSource(
    input: InvestmentProjectFundingSourceCreate,
    mutation: InvestmentProjectMutation,
  ): Promise<
    InvestmentProjectDictionaryMutationResult<InvestmentProjectFundingSource>
  >
  updateFundingSource(
    input: InvestmentProjectFundingSourceUpdate,
    mutation: InvestmentProjectMutation,
  ): Promise<
    InvestmentProjectDictionaryMutationResult<InvestmentProjectFundingSource>
  >
  deactivateFundingSource(
    id: string,
    expectedRevision: number,
    mutation: InvestmentProjectMutation,
  ): Promise<
    InvestmentProjectDictionaryMutationResult<InvestmentProjectFundingSource>
  >
  reactivateFundingSource(
    id: string,
    expectedRevision: number,
    mutation: InvestmentProjectMutation,
  ): Promise<
    InvestmentProjectDictionaryMutationResult<InvestmentProjectFundingSource>
  >
  searchTags(query: string, limit: number): Promise<InvestmentProjectTag[]>
  createTag(
    input: InvestmentProjectTagCreate,
    mutation: InvestmentProjectMutation,
  ): Promise<InvestmentProjectTagMutationResult>
  updateTag(
    input: InvestmentProjectTagUpdate,
    mutation: InvestmentProjectMutation,
  ): Promise<InvestmentProjectTagMutationResult>
  statistics(
    includeZeroCountActiveDictionaries: boolean,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectStatistics>
}

export type InMemoryInvestmentProjectsRepository =
  InvestmentProjectsRepository & {
    readonly listAuditEvents: () => readonly InvestmentProjectAuditEvent[]
  }
