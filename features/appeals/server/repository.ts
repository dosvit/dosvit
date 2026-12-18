import type {
  AppealAdminDetail,
  AppealCreateForMember,
  AppealCreateMine,
  AppealMineDetail,
  AppealPublicDetail,
  AppealSettings,
  AppealSettingsWrite,
  AppealStatus,
  AppealSummary,
  AppealTopic,
  AppealUpdateContent,
} from '@dosvit/contracts/appeals'

import type {
  AppealActorSnapshot,
  AppealAdminListInput,
  AppealDictionaryKind,
  AppealDictionaryValue,
  AppealDownload,
  AppealExportInput,
  AppealNotificationDelivery,
  AppealNotificationListInput,
  AppealPublicListInput,
  AppealTransitionInput,
  AppealTransitionRule,
  AppealTransitionRuleWrite,
} from './model'

export type AppealsMutation = {
  readonly actor: AppealActorSnapshot & {
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type AppealsAuditEvent = {
  readonly featureKey: 'appeals'
  readonly action:
    | 'appeals.created'
    | 'appeals.content-updated'
    | 'appeals.transitioned'
    | 'appeals.topic.created'
    | 'appeals.topic.updated'
    | 'appeals.topic.deactivated'
    | 'appeals.topic.reactivated'
    | 'appeals.status.created'
    | 'appeals.status.updated'
    | 'appeals.status.deactivated'
    | 'appeals.status.reactivated'
    | 'appeals.workflow.replaced'
    | 'appeals.settings.updated'
    | 'appeals.exported'
    | 'appeals.notification-retried'
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
  }
  readonly requestId: string
  readonly target: {
    readonly type:
      | 'appeal'
      | AppealDictionaryKind
      | 'workflow'
      | 'settings'
      | 'export'
      | 'notification'
    readonly id: string
  }
  readonly details: {
    readonly previousRevision: number | null
    readonly revision: number | null
    readonly fromStatusId: string | null
    readonly toStatusId: string | null
    readonly representedActorId: string | null
    readonly format: 'csv' | 'xlsx' | null
    readonly rowCount: number | null
  }
  readonly occurredAt: Date
}

export type AppealsAuditWriter = {
  readonly append: (event: AppealsAuditEvent) => Promise<unknown>
}

export type AppealsFailure = {
  readonly kind:
    | 'not-found'
    | 'forbidden'
    | 'revision-conflict'
    | 'invalid-state'
    | 'profile-incomplete'
    | 'dictionary-conflict'
    | 'dictionary-in-use'
    | 'reference-not-found'
    | 'inactive-reference'
    | 'file-invalid'
    | 'body-empty'
    | 'export-limit'
    | 'export-unavailable'
}

export type AppealsResult<T> =
  | { readonly kind: 'ok'; readonly value: T }
  | AppealsFailure

export type AppealContentCommand = Omit<
  AppealCreateMine,
  'body' | 'address'
> & {
  readonly body: AppealCreateMine['body']
  readonly bodyHtml: string
  readonly bodyText: string
  readonly address: AppealCreateMine['address']
}

export type AppealTransitionCommand = Omit<
  AppealTransitionInput,
  'response'
> & {
  readonly response: AppealTransitionInput['response']
  readonly responseHtml: string | null
  readonly responseText: string | null
}

export type AppealsOverviewData = {
  readonly settings: AppealSettings
  readonly hotline: {
    readonly label: string
    readonly phone: string | null
    readonly email: string | null
  } | null
  readonly publicAppeals: number
  readonly resolvedAppeals: number
  readonly latest: AppealSummary[]
}

export type AppealDictionaryWrite = {
  readonly code: string
  readonly label: string
  readonly color: string | null
  readonly position: number
  readonly behavior?: AppealStatus['behavior']
  readonly isPublic?: boolean
  readonly isInitial?: boolean
  readonly isTerminal?: boolean
}

export type AppealDictionaryUpdate = AppealDictionaryWrite & {
  readonly id: string
  readonly expectedRevision: number
}

export type AppealsRepository = {
  overview(): Promise<AppealsOverviewData>
  listPublic(input: AppealPublicListInput): Promise<{
    readonly items: AppealSummary[]
    readonly page: number
    readonly pageSize: number
    readonly total: number
  }>
  findPublic(id: string): Promise<AppealPublicDetail | null>
  listMine(
    actorId: string,
    input: {
      readonly statusIds: readonly string[]
      readonly page: number
      readonly pageSize: number
    },
  ): Promise<{
    readonly items: AppealSummary[]
    readonly page: number
    readonly pageSize: number
    readonly total: number
  }>
  findMine(
    actorId: string,
    id: string,
  ): Promise<AppealsResult<AppealMineDetail>>
  createMine(
    authorActorId: string,
    input: AppealContentCommand,
    mutation: AppealsMutation,
  ): Promise<AppealsResult<AppealMineDetail>>
  createForMember(
    memberProfileId: AppealCreateForMember['memberProfileId'],
    input: AppealContentCommand,
    mutation: AppealsMutation,
  ): Promise<AppealsResult<AppealAdminDetail>>
  adminReferences(): Promise<{
    readonly workflowRevision: number
    readonly topics: AppealTopic[]
    readonly statuses: AppealStatus[]
    readonly transitionRules: AppealTransitionRule[]
    readonly communityStructureUnits: import('@dosvit/contracts/community-structure').CommunityStructureUnitReference[]
    readonly enterprises: import('@dosvit/contracts/enterprises-registry').EnterpriseReference[]
    readonly documents: import('@dosvit/contracts/documents').DocumentReference[]
  }>
  listAdmin(input: AppealAdminListInput): Promise<{
    readonly items: AppealAdminDetail[]
    readonly page: number
    readonly pageSize: number
    readonly total: number
  }>
  findAdmin(id: string): Promise<AppealAdminDetail | null>
  updateContent(
    input: AppealUpdateContent & {
      readonly bodyHtml: string
      readonly bodyText: string
    },
    mutation: AppealsMutation,
  ): Promise<AppealsResult<AppealAdminDetail>>
  transition(
    input: AppealTransitionCommand,
    mutation: AppealsMutation,
  ): Promise<AppealsResult<AppealAdminDetail>>
  downloadPublic(relationId: string, now: Date): Promise<AppealDownload | null>
  downloadMine(
    actorId: string,
    relationId: string,
    now: Date,
  ): Promise<AppealsResult<AppealDownload>>
  downloadAdmin(relationId: string, now: Date): Promise<AppealDownload | null>
  listDictionary(
    kind: AppealDictionaryKind,
    includeInactive: boolean,
  ): Promise<AppealDictionaryValue[]>
  createDictionary(
    kind: AppealDictionaryKind,
    input: AppealDictionaryWrite,
    mutation: AppealsMutation,
  ): Promise<AppealsResult<AppealDictionaryValue>>
  updateDictionary(
    kind: AppealDictionaryKind,
    input: AppealDictionaryUpdate,
    mutation: AppealsMutation,
  ): Promise<AppealsResult<AppealDictionaryValue>>
  setDictionaryActive(
    kind: AppealDictionaryKind,
    id: string,
    expectedRevision: number,
    active: boolean,
    mutation: AppealsMutation,
  ): Promise<AppealsResult<AppealDictionaryValue>>
  replaceWorkflow(
    expectedRevision: number,
    transitions: readonly AppealTransitionRuleWrite[],
    mutation: AppealsMutation,
  ): Promise<AppealsResult<AppealTransitionRule[]>>
  getSettings(): Promise<AppealSettings>
  updateSettings(
    expectedRevision: number,
    data: AppealSettingsWrite & {
      readonly rules: AppealSettingsWrite['rules'] & {
        readonly contentHtml: string
      }
      readonly terms: AppealSettingsWrite['terms'] & {
        readonly contentHtml: string
      }
    },
    mutation: AppealsMutation,
  ): Promise<AppealsResult<AppealSettings>>
  statistics(input: AppealAdminListInput): Promise<{
    readonly total: number
    readonly uniqueAuthors: number
    readonly public: number
    readonly private: number
    readonly byType: {
      readonly key: string
      readonly label: string
      readonly count: number
    }[]
    readonly byTopic: {
      readonly key: string
      readonly label: string
      readonly count: number
    }[]
    readonly byStatus: {
      readonly key: string
      readonly label: string
      readonly count: number
    }[]
    readonly byLocality: {
      readonly key: string
      readonly label: string
      readonly count: number
    }[]
  }>
  exportRows(
    input: AppealExportInput,
    mutation: AppealsMutation,
  ): Promise<
    AppealsResult<{
      readonly download: AppealDownload
      readonly rowCount: number
    }>
  >
  listNotifications(input: AppealNotificationListInput): Promise<{
    readonly items: AppealNotificationDelivery[]
    readonly page: number
    readonly pageSize: number
    readonly total: number
  }>
  retryNotification(
    deliveryId: string,
    mutation: AppealsMutation,
  ): Promise<AppealsResult<AppealNotificationDelivery>>
}

export type InMemoryAppealsRepository = AppealsRepository & {
  readonly listAuditEvents: () => readonly AppealsAuditEvent[]
  readonly listRetainedAppeals: () => readonly import('./model').AppealRecord[]
  readonly snapshot: () => import('./model').AppealsRepositorySeed
}
