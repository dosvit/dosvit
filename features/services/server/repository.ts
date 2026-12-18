import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type {
  DocumentReference,
  DocumentTag,
} from '@dosvit/contracts/documents'
import type {
  EnterpriseReference,
  EnterpriseSummary,
} from '@dosvit/contracts/enterprises-registry'
import type { NewsArticleCard, NewsTag } from '@dosvit/contracts/news'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import type {
  CitizenServiceAdminDetail,
  CitizenServiceAdminList,
  CitizenServiceAdminListInput,
  CitizenServiceWrite,
  ServiceCatalogSettings,
  ServiceCatalogSettingsWrite,
  ServiceSectionAdminDetail,
  ServiceSectionAdminList,
  ServiceSectionAdminListInput,
  ServiceSectionWrite,
  ServiceStoredObject,
  ServicesAdminReferences,
  ServicesCatalog,
  ServicesLifecycleState,
  ServicesPublicDetail,
  ServicesPublicSection,
} from '@dosvit/contracts/services'

export type PreparedServiceCatalogSettingsWrite = Omit<
  ServiceCatalogSettingsWrite,
  'about'
> & {
  readonly about: TiptapDocument
  readonly aboutHtml: string
}

export type PreparedServiceSectionWrite = Omit<
  ServiceSectionWrite,
  'welcome'
> & {
  readonly welcome: TiptapDocument
  readonly welcomeHtml: string
}

export type PreparedCitizenServiceWrite = Omit<
  CitizenServiceWrite,
  'body' | 'instructions' | 'refusal'
> & {
  readonly body: TiptapDocument
  readonly bodyHtml: string
  readonly instructions: TiptapDocument
  readonly instructionsHtml: string
  readonly refusal: TiptapDocument
  readonly refusalHtml: string
}

export type ServicesMutation = {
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

export type ServicesAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'services'
  readonly action:
    | 'services.settings.updated'
    | 'services.section.created'
    | 'services.section.updated'
    | 'services.section.published'
    | 'services.section.unpublished'
    | 'services.section.archived'
    | 'services.section.restored'
    | 'services.section.removed'
    | 'services.item.created'
    | 'services.item.updated'
    | 'services.item.published'
    | 'services.item.unpublished'
    | 'services.item.archived'
    | 'services.item.restored'
    | 'services.item.removed'
  readonly target: {
    readonly type: 'service-settings' | 'service-section' | 'citizen-service'
    readonly id: string
  }
  readonly details: {
    readonly slug: string | null
    readonly previousState: ServicesLifecycleState | null
    readonly state: ServicesLifecycleState | null
    readonly sectionId: string | null
    readonly providerIds: readonly string[]
    readonly documentIds: readonly string[]
    readonly templateObjectIds: readonly string[]
  }
  readonly occurredAt: Date
}

export type ServicesAuditWriter = {
  readonly append: (event: ServicesAuditEvent) => Promise<unknown>
}

export type ServiceSectionMutationResult =
  | { readonly kind: 'saved'; readonly section: ServiceSectionAdminDetail }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'reference-not-found' }
  | { readonly kind: 'inactive-reference' }
  | { readonly kind: 'invalid-hierarchy' }
  | { readonly kind: 'invalid-state' }
  | { readonly kind: 'in-use' }

export type ServiceSectionRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'invalid-state' }
  | { readonly kind: 'in-use' }

export type CitizenServiceMutationResult =
  | { readonly kind: 'saved'; readonly item: CitizenServiceAdminDetail }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'reference-not-found' }
  | { readonly kind: 'inactive-reference' }
  | { readonly kind: 'object-not-ready' }
  | { readonly kind: 'nested-id-conflict' }
  | { readonly kind: 'invalid-state' }

export type CitizenServiceRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'invalid-state' }

export type ServicesStoredObjectSeed = ServiceStoredObject & {
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly objectKey: string
  readonly sha256: string
  readonly createdAt: string
  readonly readyAt: string | null
  readonly retiredAt: string | null
  readonly deletedAt: string | null
}

export type ServicesRepositorySeed = {
  readonly municipalityId: string
  readonly settings?: ServiceCatalogSettings
  readonly sections?: readonly ServiceSectionAdminDetail[]
  readonly items?: readonly CitizenServiceAdminDetail[]
  readonly communityStructureUnits?: readonly CommunityStructureUnitReference[]
  readonly selectableCommunityStructureUnitIds?: readonly string[]
  readonly enterprises?: readonly EnterpriseSummary[]
  readonly selectableEnterpriseIds?: readonly string[]
  readonly newsTags?: readonly NewsTag[]
  readonly documentTags?: readonly DocumentTag[]
  readonly documents?: readonly DocumentReference[]
  readonly selectableDocumentIds?: readonly string[]
  readonly publicDocumentIds?: readonly string[]
  readonly storedObjects?: readonly ServicesStoredObjectSeed[]
  readonly relatedNewsByTag?: Readonly<
    Record<string, readonly NewsArticleCard[]>
  >
  readonly relatedDocumentsByTag?: Readonly<
    Record<string, readonly DocumentReference[]>
  >
}

export type ServicesPublicTemplateDescriptor = {
  readonly relationId: string
  readonly objectId: string
  readonly objectKey: string
  readonly originalName: string
  readonly mediaType: string
  readonly sizeBytes: number
}

export type ServicesRepository = {
  catalog(): Promise<ServicesCatalog>
  findPublicSection(slug: string): Promise<ServicesPublicSection | null>
  findPublic(
    sectionSlug: string,
    serviceSlug: string,
  ): Promise<ServicesPublicDetail | null>
  findPublicTemplate(
    relationId: string,
  ): Promise<ServicesPublicTemplateDescriptor | null>
  getSettings(): Promise<ServiceCatalogSettings>
  updateSettings(
    input: PreparedServiceCatalogSettingsWrite,
    mutation: ServicesMutation,
  ): Promise<ServiceCatalogSettings>
  adminReferences(): Promise<ServicesAdminReferences>
  listSections(
    query: ServiceSectionAdminListInput,
  ): Promise<ServiceSectionAdminList>
  findSection(id: string): Promise<ServiceSectionAdminDetail | null>
  createSection(
    input: PreparedServiceSectionWrite,
    mutation: ServicesMutation,
  ): Promise<ServiceSectionMutationResult>
  updateSection(
    id: string,
    input: PreparedServiceSectionWrite,
    mutation: ServicesMutation,
  ): Promise<ServiceSectionMutationResult>
  publishSection(
    id: string,
    mutation: ServicesMutation,
  ): Promise<ServiceSectionMutationResult>
  unpublishSection(
    id: string,
    mutation: ServicesMutation,
  ): Promise<ServiceSectionMutationResult>
  archiveSection(
    id: string,
    mutation: ServicesMutation,
  ): Promise<ServiceSectionMutationResult>
  restoreSection(
    id: string,
    mutation: ServicesMutation,
  ): Promise<ServiceSectionMutationResult>
  removeSection(
    id: string,
    mutation: ServicesMutation,
  ): Promise<ServiceSectionRemoveResult>
  listItems(
    query: CitizenServiceAdminListInput,
  ): Promise<CitizenServiceAdminList>
  findItem(id: string): Promise<CitizenServiceAdminDetail | null>
  createItem(
    input: PreparedCitizenServiceWrite,
    mutation: ServicesMutation,
  ): Promise<CitizenServiceMutationResult>
  updateItem(
    id: string,
    input: PreparedCitizenServiceWrite,
    mutation: ServicesMutation,
  ): Promise<CitizenServiceMutationResult>
  publishItem(
    id: string,
    mutation: ServicesMutation,
  ): Promise<CitizenServiceMutationResult>
  unpublishItem(
    id: string,
    mutation: ServicesMutation,
  ): Promise<CitizenServiceMutationResult>
  archiveItem(
    id: string,
    mutation: ServicesMutation,
  ): Promise<CitizenServiceMutationResult>
  restoreItem(
    id: string,
    mutation: ServicesMutation,
  ): Promise<CitizenServiceMutationResult>
  removeItem(
    id: string,
    mutation: ServicesMutation,
  ): Promise<CitizenServiceRemoveResult>
}

export type InMemoryServicesRepository = ServicesRepository & {
  readonly listAuditEvents: () => readonly ServicesAuditEvent[]
}

const itemDocumentIds = (
  item: CitizenServiceAdminDetail,
): readonly string[] => [
  ...item.relatedDocumentIds,
  ...item.rateRegulationDocumentIds,
]

export const createServicesSectionAuditEvent = (
  action: Extract<ServicesAuditEvent['action'], `services.section.${string}`>,
  previous: ServiceSectionAdminDetail | null,
  section: ServiceSectionAdminDetail,
  mutation: ServicesMutation,
): ServicesAuditEvent => ({
  actor: { kind: 'authenticated', ...mutation.actor },
  requestId: mutation.requestId,
  featureKey: 'services',
  action,
  target: { type: 'service-section', id: section.id },
  details: {
    slug: section.slug,
    previousState: previous?.state ?? null,
    state: section.state,
    sectionId: section.parentId,
    providerIds: [],
    documentIds: [
      ...(section.documentTagId ? [section.documentTagId] : []),
      ...(section.newsTagId ? [section.newsTagId] : []),
    ],
    templateObjectIds: [],
  },
  occurredAt: mutation.occurredAt,
})

export const createCitizenServiceAuditEvent = (
  action: Extract<ServicesAuditEvent['action'], `services.item.${string}`>,
  previous: CitizenServiceAdminDetail | null,
  item: CitizenServiceAdminDetail,
  mutation: ServicesMutation,
): ServicesAuditEvent => ({
  actor: { kind: 'authenticated', ...mutation.actor },
  requestId: mutation.requestId,
  featureKey: 'services',
  action,
  target: { type: 'citizen-service', id: item.id },
  details: {
    slug: item.slug,
    previousState: previous?.state ?? null,
    state: item.state,
    sectionId: item.section.id,
    providerIds: [...item.providerIds],
    documentIds: [...itemDocumentIds(item)],
    templateObjectIds: item.templates.map((template) => template.objectId),
  },
  occurredAt: mutation.occurredAt,
})

export const createServicesSettingsAuditEvent = (
  mutation: ServicesMutation,
): ServicesAuditEvent => ({
  actor: { kind: 'authenticated', ...mutation.actor },
  requestId: mutation.requestId,
  featureKey: 'services',
  action: 'services.settings.updated',
  target: { type: 'service-settings', id: 'default' },
  details: {
    slug: null,
    previousState: null,
    state: null,
    sectionId: null,
    providerIds: [],
    documentIds: [],
    templateObjectIds: [],
  },
  occurredAt: mutation.occurredAt,
})

export const toEnterpriseReference = (
  enterprise: EnterpriseSummary,
): EnterpriseReference => ({
  id: enterprise.id,
  slug: enterprise.slug,
  title: enterprise.title,
  status: enterprise.status,
  publicPath: enterprise.publicPath,
})

export const toEnterpriseSummary = (
  enterprise: EnterpriseSummary,
): EnterpriseSummary => ({
  ...toEnterpriseReference(enterprise),
  sector: { ...enterprise.sector },
  ownershipType: { ...enterprise.ownershipType },
  propertyType: enterprise.propertyType,
  edrpou: enterprise.edrpou,
  employeeCount: enterprise.employeeCount,
  managerName: enterprise.managerName,
  locality: enterprise.locality,
  territorialUnitId: enterprise.territorialUnitId,
  latitude: enterprise.latitude,
  longitude: enterprise.longitude,
  mainImage: enterprise.mainImage
    ? { ...enterprise.mainImage, object: { ...enterprise.mainImage.object } }
    : null,
  updatedAt: enterprise.updatedAt,
})
