import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type { NewsArticleCard } from '@dosvit/contracts/news'
import type {
  PetitionAddress,
  PetitionAdminDetail,
  PetitionCategory,
  PetitionLifecycle,
  PetitionMineDetail,
  PetitionReceptionPoint,
  PetitionResponsible,
  PetitionSettings,
  PetitionSettingsWrite,
  PetitionSource,
  petitionsContract,
} from '@dosvit/contracts/petitions'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import type {
  InferContractRouterInputs,
  InferContractRouterOutputs,
} from '@orpc/contract'

type ContractInputs = InferContractRouterInputs<typeof petitionsContract>
type ContractOutputs = InferContractRouterOutputs<typeof petitionsContract>

export type PetitionPublicListInput = ContractInputs['public']['list']
export type PetitionMemberListInput = ContractInputs['member']['listMine']
export type PetitionAdminListInput = ContractInputs['admin']['list']
export type PetitionCategoryWrite =
  ContractInputs['admin']['categories']['create']
export type PetitionCategoryUpdate =
  ContractInputs['admin']['categories']['update']
export type PetitionReceptionPointWrite =
  ContractInputs['admin']['receptionPoints']['create']
export type PetitionReceptionPointUpdate =
  ContractInputs['admin']['receptionPoints']['update']
export type PetitionAnswerInput = ContractInputs['admin']['answer']
export type PetitionSignerListInput = ContractInputs['admin']['signers']['list']
export type PetitionNotificationListInput =
  ContractInputs['admin']['notifications']['list']

export type PetitionOverview = ContractOutputs['public']['overview']
export type PetitionActiveCategories =
  ContractOutputs['public']['activeCategories']
export type PetitionSummaryList = ContractOutputs['public']['list']
export type PetitionMineSummaryList = ContractOutputs['member']['listMine']
export type PetitionAdminList = ContractOutputs['admin']['list']
export type PetitionAdminReferences = ContractOutputs['admin']['references']
export type PetitionHelp = ContractOutputs['admin']['help']['get']
export type PetitionSignerList = ContractOutputs['admin']['signers']['list']
export type PetitionExport = ContractOutputs['admin']['signers']['export']
export type PetitionAdminStatistics = ContractOutputs['admin']['statistics']
export type PetitionNotificationDelivery =
  ContractOutputs['admin']['notifications']['retry']
export type PetitionNotificationList =
  ContractOutputs['admin']['notifications']['list']
export type PetitionDownload = ContractOutputs['public']['download']
export type PetitionSignatureState = ContractOutputs['member']['signatureState']
export type PetitionSignResult = ContractOutputs['member']['sign']
export type PetitionActorSnapshot = PetitionAdminDetail['author']
export type PetitionLifecycleEvent = PetitionAdminDetail['history'][number]
export type PetitionStoredFile = PetitionAdminDetail['media']['gallery'][number]

export type PetitionFileLinkRecord = PetitionStoredFile & {
  readonly objectId: string
}

export type PetitionResponsibleRecord = {
  readonly kind: PetitionResponsible['kind']
  readonly referenceId: string
  readonly title: string
  readonly publicPath: string | null
  readonly isHistorical: boolean
}

export type PetitionVoteRecord = {
  readonly actor: PetitionActorSnapshot
  readonly signedAt: string
  readonly consentVersion: string | null
  readonly imported: boolean
}

/** Feature-owned persisted row before public, owner, and staff projections. */
export type PetitionRecord = {
  readonly id: string
  readonly number: number
  readonly source: PetitionSource
  readonly lifecycle: PetitionLifecycle
  readonly categoryId: string
  readonly title: string
  readonly author: PetitionActorSnapshot
  readonly submittedBy: PetitionActorSnapshot
  readonly body: TiptapDocument
  readonly bodyHtml: string
  readonly bodyText: string
  readonly response: TiptapDocument | null
  readonly responseHtml: string | null
  readonly responseText: string | null
  readonly responsible: PetitionResponsibleRecord | null
  readonly files: readonly PetitionFileLinkRecord[]
  readonly votes: readonly PetitionVoteRecord[]
  readonly history: readonly PetitionLifecycleEvent[]
  readonly requiredSignatureCount: number
  readonly signatureDurationDays: number
  readonly publishedAt: string | null
  readonly signatureDeadlineAt: string | null
  readonly answeredAt: string | null
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
}

export type PetitionMemberProfile = {
  /** Municipality-local application profile identifier; never a Logto subject. */
  readonly profileId: string
  readonly actor: PetitionActorSnapshot
  readonly registrationAddress: PetitionAddress | null
  readonly livingAddress: PetitionAddress | null
  readonly birthDate: string | null
}

export type PetitionStoredObjectRecord = {
  readonly id: string
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly objectKey: string
  readonly originalName: string
  readonly mediaType: string
  readonly byteSize: number
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
}

export type PetitionSettingsRecord = Omit<
  PetitionSettings,
  'relatedNews' | 'relatedDocuments'
> & {
  readonly relatedNewsIds: readonly string[]
  readonly relatedDocumentIds: readonly string[]
}

export type PetitionOutboxIntent = {
  readonly id: string
  readonly petitionId: string
  readonly kind: 'notification' | 'deadline-evaluation'
  readonly templateKey: string
  readonly recipientActorId: string | null
  readonly lifecycleEventId: string | null
  readonly availableAt: string
  readonly processedAt: string | null
  readonly createdAt: string
}

export type PetitionAuditAction =
  | 'petitions.created'
  | 'petitions.content-updated'
  | 'petitions.published'
  | 'petitions.rejected'
  | 'petitions.collection-completed'
  | 'petitions.answered'
  | 'petitions.signed'
  | 'petitions.category.created'
  | 'petitions.category.updated'
  | 'petitions.category.deactivated'
  | 'petitions.category.reactivated'
  | 'petitions.reception-point.created'
  | 'petitions.reception-point.updated'
  | 'petitions.reception-point.deactivated'
  | 'petitions.reception-point.reactivated'
  | 'petitions.settings.updated'
  | 'petitions.help.updated'
  | 'petitions.signers.exported'
  | 'petitions.notification-retried'

export type PetitionAuditEvent = {
  readonly id: string
  readonly featureKey: 'petitions'
  readonly action: PetitionAuditAction
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
  }
  readonly requestId: string
  readonly target: {
    readonly type:
      | 'petition'
      | 'category'
      | 'reception-point'
      | 'settings'
      | 'help'
      | 'export'
      | 'notification'
    readonly id: string
  }
  readonly details: {
    readonly previousRevision: number | null
    readonly revision: number | null
    readonly fromLifecycle: PetitionLifecycle | null
    readonly toLifecycle: PetitionLifecycle | null
    readonly representedActorId: string | null
    readonly consentVersion: string | null
    readonly format: 'csv' | 'xlsx' | null
    readonly rowCount: number | null
  }
  readonly occurredAt: string
}

export type PetitionsRepositorySeed = {
  readonly municipalityId: string
  readonly numberSequence: number
  readonly settings: PetitionSettingsRecord
  readonly help: PetitionHelp
  readonly categories: readonly PetitionCategory[]
  readonly receptionPoints: readonly PetitionReceptionPoint[]
  readonly petitions: readonly PetitionRecord[]
  readonly members: readonly PetitionMemberProfile[]
  readonly storedObjects: readonly PetitionStoredObjectRecord[]
  readonly communityStructureUnits: readonly CommunityStructureUnitReference[]
  readonly enterprises: readonly EnterpriseReference[]
  readonly news: readonly NewsArticleCard[]
  readonly documents: readonly DocumentReference[]
  readonly notifications: readonly PetitionNotificationDelivery[]
  readonly auditEvents?: readonly PetitionAuditEvent[]
  readonly outboxIntents?: readonly PetitionOutboxIntent[]
}

export type PreparedPetitionContent = {
  readonly title: string
  readonly categoryId: string
  readonly body: TiptapDocument
  readonly bodyHtml: string
  readonly bodyText: string
  readonly coverObjectId: string | null
  readonly gallery: readonly {
    readonly objectId: string
    readonly title: string | null
    readonly position: number
  }[]
  readonly documents: readonly {
    readonly objectId: string
    readonly title: string | null
    readonly position: number
  }[]
}

export type PreparedPetitionSettings = Omit<
  PetitionSettingsWrite,
  'consent'
> & {
  readonly consent: PetitionSettingsWrite['consent'] & {
    readonly contentHtml: string
  }
}

export type PreparedPetitionHelp = {
  readonly content: TiptapDocument
  readonly contentHtml: string
  readonly version: string
  readonly effectiveAt: string
}

export type PreparedPetitionAnswer = Omit<PetitionAnswerInput, 'response'> & {
  readonly response: TiptapDocument
  readonly responseHtml: string
  readonly responseText: string
}

export type PetitionOwnerDetail = PetitionMineDetail
