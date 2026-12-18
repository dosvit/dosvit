import type {
  EconomicProfileAdminSection,
  EconomicProfileAsset,
  EconomicProfileCategory,
  EconomicProfileCoreProjection,
  EconomicProfilePublicCategory,
  EconomicProfileSaveSectionInput,
  EconomicProfileSectionKey,
  EconomicProfileSectionPayload,
  EconomicProfileSectionSummary,
} from '@dosvit/contracts/economic-profile'

export type EconomicProfileMutation = {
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

export type EconomicProfileAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'economic-profile'
  readonly action:
    | 'economic-profile.section.saved'
    | 'economic-profile.section.visibility-changed'
    | 'economic-profile.asset.attached'
    | 'economic-profile.asset.removed'
    | 'economic-profile.asset.reordered'
    | 'economic-profile.asset.metadata-updated'
  readonly target: {
    readonly type: 'economic-profile-section' | 'economic-profile-asset'
    readonly id: string
  }
  readonly details: {
    readonly sectionKey: EconomicProfileSectionKey
    readonly previousRevision: number
    readonly revision: number
    readonly previousVisibility: boolean
    readonly visibility: boolean
    readonly assetId: string | null
    readonly changedFields: readonly string[]
  }
  readonly occurredAt: Date
}

export type EconomicProfileAuditWriter = {
  readonly append: (event: EconomicProfileAuditEvent) => Promise<unknown>
}

export type EconomicProfileSectionSeed = {
  readonly key: EconomicProfileSectionKey
  readonly payloadVersion: 1
  readonly payload: EconomicProfileSectionPayload
  readonly isVisible: boolean
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
}

export type EconomicProfileAssetSeed = Omit<EconomicProfileAsset, 'object'> & {
  readonly storedObjectId: string
}

export type EconomicProfileStoredObjectSeed = {
  readonly id: string
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly objectKey: string
  readonly originalName: string
  readonly mediaType: string
  readonly sizeBytes: number
  readonly sha256: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
  readonly downloadUrl: string | null
  readonly imageUrl: string | null
  readonly createdAt: string
  readonly readyAt: string | null
  readonly retiredAt?: string | null
  readonly deletedAt?: string | null
}

export type EconomicProfileRepositorySeed = {
  readonly municipalityId: string
  readonly territorialUnitIds: readonly string[]
  readonly sections: readonly EconomicProfileSectionSeed[]
  readonly assets: readonly EconomicProfileAssetSeed[]
  readonly storedObjects: readonly EconomicProfileStoredObjectSeed[]
}

export type EconomicProfileSetVisibilityInput = {
  readonly key: EconomicProfileSectionKey
  readonly isVisible: boolean
  readonly expectedRevision: number
}

export type EconomicProfileAssetTarget = Pick<
  EconomicProfileAsset,
  'sectionKey' | 'itemKey' | 'role'
>

export type EconomicProfileAssetAttachInput = EconomicProfileAssetTarget & {
  readonly objectId: string
  readonly position: number
  readonly alt: string | null
  readonly caption: string | null
  readonly expectedRevision: number
}

export type EconomicProfileAssetRemoveInput = {
  readonly sectionKey: EconomicProfileSectionKey
  readonly id: string
  readonly expectedRevision: number
}

export type EconomicProfileAssetReorderInput = EconomicProfileAssetTarget & {
  readonly orderedAssetIds: readonly string[]
  readonly expectedRevision: number
}

export type EconomicProfileAssetUpdateMetadataInput = {
  readonly sectionKey: EconomicProfileSectionKey
  readonly id: string
  readonly alt: string | null
  readonly caption: string | null
  readonly expectedRevision: number
}

export type EconomicProfileSectionMutationResult =
  | {
      readonly kind: 'saved'
      readonly section: EconomicProfileAdminSection
    }
  | { readonly kind: 'not-found' }
  | {
      readonly kind: 'revision-conflict'
      readonly currentRevision: number
    }
  | { readonly kind: 'invalid-payload' }
  | { readonly kind: 'invalid-reference' }
  | { readonly kind: 'unsupported-payload-version' }

export type EconomicProfileAssetMutationResult =
  | {
      readonly kind: 'saved'
      readonly asset: EconomicProfileAsset
      readonly revision: number
    }
  | { readonly kind: 'not-found' }
  | {
      readonly kind: 'revision-conflict'
      readonly currentRevision: number
    }
  | { readonly kind: 'invalid-target' }
  | { readonly kind: 'object-not-ready' }
  | { readonly kind: 'unsupported-media-type' }

export type EconomicProfileAssetRemoveResult =
  | { readonly kind: 'removed'; readonly id: string; readonly revision: number }
  | { readonly kind: 'not-found' }
  | {
      readonly kind: 'revision-conflict'
      readonly currentRevision: number
    }
  | { readonly kind: 'invalid-target' }
  | { readonly kind: 'asset-in-use' }

export type EconomicProfileAssetReorderResult =
  | {
      readonly kind: 'saved'
      readonly assets: readonly EconomicProfileAsset[]
      readonly revision: number
    }
  | { readonly kind: 'not-found' }
  | {
      readonly kind: 'revision-conflict'
      readonly currentRevision: number
    }
  | { readonly kind: 'invalid-target' }

export type EconomicProfileRepository = {
  getCategory(
    category: EconomicProfileCategory,
    core: EconomicProfileCoreProjection,
  ): Promise<EconomicProfilePublicCategory | null>
  listSections(): Promise<EconomicProfileSectionSummary[]>
  findSection(
    key: EconomicProfileSectionKey,
  ): Promise<EconomicProfileAdminSection | null>
  saveSection(
    input: EconomicProfileSaveSectionInput,
    mutation: EconomicProfileMutation,
  ): Promise<EconomicProfileSectionMutationResult>
  setSectionVisibility(
    input: EconomicProfileSetVisibilityInput,
    mutation: EconomicProfileMutation,
  ): Promise<EconomicProfileSectionMutationResult>
  attachAsset(
    input: EconomicProfileAssetAttachInput,
    mutation: EconomicProfileMutation,
  ): Promise<EconomicProfileAssetMutationResult>
  removeAsset(
    input: EconomicProfileAssetRemoveInput,
    mutation: EconomicProfileMutation,
  ): Promise<EconomicProfileAssetRemoveResult>
  reorderAssets(
    input: EconomicProfileAssetReorderInput,
    mutation: EconomicProfileMutation,
  ): Promise<EconomicProfileAssetReorderResult>
  updateAssetMetadata(
    input: EconomicProfileAssetUpdateMetadataInput,
    mutation: EconomicProfileMutation,
  ): Promise<EconomicProfileAssetMutationResult>
}

export type InMemoryEconomicProfileRepository = EconomicProfileRepository & {
  readonly listAuditEvents: () => readonly EconomicProfileAuditEvent[]
}

export const cloneEconomicProfileAsset = (
  asset: EconomicProfileAsset,
): EconomicProfileAsset => ({
  ...asset,
  object: { ...asset.object },
})

export const cloneEconomicProfileAdminSection = (
  section: EconomicProfileAdminSection,
): EconomicProfileAdminSection => structuredClone(section)
