import type {
  LandingAdminAppearance,
  LandingAdminGalleryItem,
  LandingAdminInformer,
  LandingAdminPartner,
  LandingAdminSection,
  LandingAdminShortcut,
  LandingAdminUsefulLink,
  LandingAppearanceWrite,
  LandingCommunityHead,
  LandingContributionKey,
  LandingEditor,
  LandingGalleryItemWrite,
  LandingImage,
  LandingInformerCreate,
  LandingInformerUpdate,
  LandingPage,
  LandingPartnerCreate,
  LandingPartnerUpdate,
  LandingUsefulLinkCreate,
  LandingUsefulLinkUpdate,
} from '@dosvit/contracts/landing'

export type LandingMutation = {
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

export type LandingAuditAction =
  | 'landing.appearance.updated'
  | 'landing.gallery.replaced'
  | 'landing.informer.created'
  | 'landing.informer.updated'
  | 'landing.informer.removed'
  | 'landing.informers.reordered'
  | 'landing.shortcuts.replaced'
  | 'landing.sections.replaced'
  | 'landing.partner.created'
  | 'landing.partner.updated'
  | 'landing.partner.activation-changed'
  | 'landing.partner.removed'
  | 'landing.partners.reordered'
  | 'landing.useful-link.created'
  | 'landing.useful-link.updated'
  | 'landing.useful-link.activation-changed'
  | 'landing.useful-link.removed'
  | 'landing.useful-links.reordered'

export type LandingAuditTargetType =
  | 'appearance'
  | 'gallery'
  | 'informer'
  | 'shortcuts'
  | 'sections'
  | 'partner'
  | 'useful-link'

export type LandingAuditValue =
  | string
  | number
  | boolean
  | null
  | readonly string[]

export type LandingAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'landing'
  readonly action: LandingAuditAction
  readonly target: {
    readonly type: LandingAuditTargetType
    readonly id: string
  }
  readonly details: Readonly<Record<string, LandingAuditValue>>
  readonly occurredAt: Date
}

export type LandingAuditWriter = {
  readonly append: (event: LandingAuditEvent) => Promise<unknown>
}

export type LandingStoredObjectSeed = LandingImage & {
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
  readonly objectKey: string
  readonly sha256: string
  readonly createdAt: string
  readonly readyAt: string | null
  readonly retiredAt: string | null
  readonly deletedAt: string | null
}

export type LandingAppearanceSeed = LandingAppearanceWrite & {
  readonly createdAt: string
  readonly updatedAt: string
}

export type LandingGalleryItemSeed = Omit<LandingAdminGalleryItem, 'object'> & {
  readonly objectId: string
}

export type LandingPartnerSeed = Omit<LandingAdminPartner, 'logo'> & {
  readonly logoObjectId: string
}

export type LandingRepositorySeed = {
  readonly municipalityId: string
  readonly storedObjects: readonly LandingStoredObjectSeed[]
  readonly appearance: LandingAppearanceSeed
  readonly gallery: readonly LandingGalleryItemSeed[]
  readonly informers: readonly LandingAdminInformer[]
  readonly shortcuts: readonly LandingAdminShortcut[]
  readonly sections: readonly LandingAdminSection[]
  readonly partners: readonly LandingPartnerSeed[]
  readonly usefulLinks: readonly LandingAdminUsefulLink[]
}

export type LandingPageContent = Omit<LandingPage, 'communityHead'>

export type LandingWriteResult<Value> =
  | { readonly kind: 'saved'; readonly value: Value }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'object-not-ready' }
  | { readonly kind: 'limit-reached' }
  | { readonly kind: 'incomplete-order' }

export type LandingRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }

export type LandingRepository = {
  getPage(enabledFeatureKeys: readonly string[]): Promise<LandingPageContent>
  getEditor(): Promise<LandingEditor>
  updateAppearance(
    input: LandingAppearanceWrite,
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminAppearance>>
  replaceGallery(
    items: readonly LandingGalleryItemWrite[],
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminGalleryItem[]>>
  createInformer(
    input: LandingInformerCreate,
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminInformer>>
  updateInformer(
    input: LandingInformerUpdate,
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminInformer>>
  removeInformer(
    id: string,
    mutation: LandingMutation,
  ): Promise<LandingRemoveResult>
  reorderInformers(
    orderedIds: readonly string[],
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminInformer[]>>
  replaceShortcuts(
    featureKeys: readonly string[],
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminShortcut[]>>
  replaceSections(
    contributionKeys: readonly LandingContributionKey[],
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminSection[]>>
  createPartner(
    input: LandingPartnerCreate,
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminPartner>>
  updatePartner(
    input: LandingPartnerUpdate,
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminPartner>>
  setPartnerActive(
    id: string,
    isActive: boolean,
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminPartner>>
  removePartner(
    id: string,
    mutation: LandingMutation,
  ): Promise<LandingRemoveResult>
  reorderPartners(
    orderedIds: readonly string[],
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminPartner[]>>
  createUsefulLink(
    input: LandingUsefulLinkCreate,
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminUsefulLink>>
  updateUsefulLink(
    input: LandingUsefulLinkUpdate,
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminUsefulLink>>
  setUsefulLinkActive(
    id: string,
    isActive: boolean,
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminUsefulLink>>
  removeUsefulLink(
    id: string,
    mutation: LandingMutation,
  ): Promise<LandingRemoveResult>
  reorderUsefulLinks(
    orderedIds: readonly string[],
    mutation: LandingMutation,
  ): Promise<LandingWriteResult<LandingAdminUsefulLink[]>>
}

export type InMemoryLandingRepository = LandingRepository & {
  readonly listAuditEvents: () => readonly LandingAuditEvent[]
}

export type LandingCurrentHeadProvider = {
  readonly getCurrentHead: () => Promise<LandingCommunityHead | null>
}

export const createLandingAuditEvent = (
  action: LandingAuditAction,
  target: LandingAuditEvent['target'],
  details: LandingAuditEvent['details'],
  mutation: LandingMutation,
): LandingAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'landing',
  action,
  target,
  details,
  occurredAt: mutation.occurredAt,
})

export const cloneLandingEditor = (editor: LandingEditor): LandingEditor =>
  structuredClone(editor)
