import type {
  GenderEqualityAdminSection,
  GenderEqualityPublicContent,
  GenderEqualityRelatedDocument,
  GenderEqualityRelatedNews,
  GenderEqualitySectionKey,
  GenderEqualitySettings,
  GenderEqualitySettingsUpdate,
  GenderEqualityTagOption,
} from '@dosvit/contracts/gender-equality'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'

export type PreparedGenderEqualitySectionUpdate = {
  readonly key: GenderEqualitySectionKey
  readonly body: TiptapDocument
  readonly bodyHtml: string
  readonly isPublished: boolean
  readonly expectedRevision: number
}

export type GenderEqualityMutation = {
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

export type GenderEqualityAuditEvent = {
  readonly actor: GenderEqualityMutation['actor'] & {
    readonly kind: 'authenticated'
  }
  readonly requestId: string
  readonly featureKey: 'gender-equality'
  readonly action:
    | 'gender-equality.section.updated'
    | 'gender-equality.settings.updated'
  readonly target: {
    readonly type: 'gender-equality-section' | 'gender-equality-settings'
    readonly id: string
  }
  readonly details: {
    readonly previousRevision: number
    readonly revision: number
    readonly isPublished: boolean | null
    readonly changedFields: readonly string[]
    readonly newsTagId: string | null
    readonly documentsTagId: string | null
  }
  readonly occurredAt: Date
}

export type GenderEqualityAuditWriter = {
  readonly append: (event: GenderEqualityAuditEvent) => Promise<void>
}

export type GenderEqualityAdminData = {
  readonly sections: readonly GenderEqualityAdminSection[]
  readonly settings: GenderEqualitySettings
  readonly newsTags: readonly GenderEqualityTagOption[]
  readonly documentTags: readonly GenderEqualityTagOption[]
}

export type GenderEqualityMutationResult<Value> =
  | { readonly kind: 'updated'; readonly value: Value }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'revision-conflict' }
  | { readonly kind: 'reference-not-found' }

export type GenderEqualityRepository = {
  readonly publicContent: (now: Date) => Promise<GenderEqualityPublicContent>
  readonly adminData: () => Promise<GenderEqualityAdminData>
  readonly updateSection: (
    input: PreparedGenderEqualitySectionUpdate,
    mutation: GenderEqualityMutation,
  ) => Promise<GenderEqualityMutationResult<GenderEqualityAdminSection>>
  readonly updateSettings: (
    input: GenderEqualitySettingsUpdate,
    mutation: GenderEqualityMutation,
  ) => Promise<GenderEqualityMutationResult<GenderEqualitySettings>>
}

export type GenderEqualityRepositorySeed = {
  readonly sections: readonly GenderEqualityAdminSection[]
  readonly settings: GenderEqualitySettings
  readonly newsTags: readonly GenderEqualityTagOption[]
  readonly documentTags: readonly GenderEqualityTagOption[]
  readonly relatedNews: readonly GenderEqualityRelatedNews[]
  readonly relatedDocuments: readonly GenderEqualityRelatedDocument[]
}

export type InMemoryGenderEqualityRepository = GenderEqualityRepository & {
  readonly listAuditEvents: () => readonly GenderEqualityAuditEvent[]
}
