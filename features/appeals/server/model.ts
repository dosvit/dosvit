import type {
  AppealAddress,
  AppealAdminDetail,
  AppealResponsible,
  AppealSettings,
  AppealSource,
  AppealStatus,
  AppealStatusBehavior,
  AppealTopic,
  AppealType,
  appealAdminListInputSchema,
  appealDownloadSchema,
  appealExportInputSchema,
  appealNotificationDeliverySchema,
  appealNotificationListInputSchema,
  appealPublicListInputSchema,
  appealStoredFileSchema,
  appealTransitionInputSchema,
  appealTransitionRuleSchema,
  appealTransitionRuleWriteSchema,
} from '@dosvit/contracts/appeals'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import type { z } from 'zod'

export type AppealAdminListInput = z.infer<typeof appealAdminListInputSchema>
export type AppealPublicListInput = z.infer<typeof appealPublicListInputSchema>
export type AppealTransitionInput = z.infer<typeof appealTransitionInputSchema>
export type AppealTransitionRule = z.infer<typeof appealTransitionRuleSchema>
export type AppealTransitionRuleWrite = z.infer<
  typeof appealTransitionRuleWriteSchema
>
export type AppealStoredFile = z.infer<typeof appealStoredFileSchema>
export type AppealDownload = z.infer<typeof appealDownloadSchema>
export type AppealExportInput = z.infer<typeof appealExportInputSchema>
export type AppealNotificationDelivery = z.infer<
  typeof appealNotificationDeliverySchema
>
export type AppealNotificationListInput = z.infer<
  typeof appealNotificationListInputSchema
>

export type AppealActorSnapshot = AppealAdminDetail['author']
export type AppealStatusEvent = AppealAdminDetail['history'][number]
export type AppealMedia = AppealAdminDetail['media']

export type AppealFileLinkRecord = AppealStoredFile & {
  readonly objectId: string
}

export type AppealResponsibleRecord = {
  readonly kind: AppealResponsible['kind']
  readonly referenceId: string
  readonly title: string
  readonly publicPath: string | null
  readonly isHistorical: boolean
}

/** Persisted feature-owned row, before public/owner/admin projections. */
export type AppealRecord = {
  readonly id: string
  readonly number: string
  readonly source: AppealSource
  readonly type: AppealType
  readonly isPublic: boolean
  readonly topicId: string
  readonly statusId: string
  readonly author: AppealActorSnapshot
  readonly submittedBy: AppealActorSnapshot
  readonly body: TiptapDocument
  readonly bodyHtml: string
  readonly bodyText: string
  readonly response: TiptapDocument | null
  readonly responseHtml: string | null
  readonly responseText: string | null
  readonly address: AppealAddress | null
  readonly responsible: AppealResponsibleRecord | null
  readonly files: readonly AppealFileLinkRecord[]
  readonly history: readonly AppealStatusEvent[]
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
}

export type AppealMemberProfile = {
  /** Municipality-local application profile identifier; never a Logto subject. */
  readonly profileId: string
  readonly actor: AppealActorSnapshot
  readonly registrationAddress: AppealAddress | null
  readonly livingAddress: AppealAddress | null
  readonly birthDate: string | null
  readonly socialStatus: string | null
  readonly preferentialCategory: string | null
}

export type AppealStoredObjectRecord = {
  readonly id: string
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly objectKey: string
  readonly originalName: string
  readonly mediaType: string
  readonly byteSize: number
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
}

export type AppealSettingsRecord = Omit<AppealSettings, 'relatedDocuments'> & {
  readonly relatedDocumentIds: readonly string[]
}

export type AppealsRepositorySeed = {
  readonly municipalityId: string
  readonly numberSequence: number
  readonly workflowRevision: number
  readonly settings: AppealSettingsRecord
  readonly topics: readonly AppealTopic[]
  readonly statuses: readonly AppealStatus[]
  readonly transitionRules: readonly AppealTransitionRule[]
  readonly appeals: readonly AppealRecord[]
  readonly members: readonly AppealMemberProfile[]
  readonly storedObjects: readonly AppealStoredObjectRecord[]
  readonly communityStructureUnits: readonly CommunityStructureUnitReference[]
  readonly enterprises: readonly EnterpriseReference[]
  readonly documents: readonly DocumentReference[]
  readonly notifications: readonly AppealNotificationDelivery[]
  readonly hotline: {
    readonly label: string
    readonly phone: string | null
    readonly email: string | null
  } | null
}

export type AppealDictionaryKind = 'topic' | 'status'
export type AppealDictionaryValue = AppealTopic | AppealStatus
export type AppealDictionaryBehavior = AppealStatusBehavior
