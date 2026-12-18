import {
  type NotificationRequest,
  type NotificationRequestDraft,
  type NotificationRequestState,
  notificationRecipientSchema,
} from '@dosvit/notification-delivery'

import {
  type SurveyNotificationTemplateKey,
  surveyNotificationPayloadSchema,
  surveyNotificationTemplates,
} from './notification-templates'

const templateVersions = new Map(
  surveyNotificationTemplates.map((template) => [
    template.key,
    template.version,
  ]),
)

export type SurveyNotificationIntentKind =
  | 'opened'
  | 'finished'
  | 'comment-reply'

export type SurveyNotificationMaterializationIntent = {
  readonly id: string
  readonly revision: number
  readonly kind: SurveyNotificationIntentKind
  readonly surveyId: string
  readonly surveyTitle: string
  readonly recipient: {
    readonly email: string
    readonly displayName: string | null
  } | null
  readonly existingRequestState: NotificationRequestState | null
  readonly availableAt: Date
  readonly createdAt: Date
}

export type SurveyNotificationRequestStore = {
  enqueue(input: NotificationRequestDraft): Promise<NotificationRequest>
}

export type SurveyNotificationDispatch = {
  readonly municipalityId: string
  readonly requestId: string
  readonly idempotencyKey: string
}

export type SurveyNotificationAcknowledgementTarget = {
  readonly id: string
  readonly revision: number
}

export type SurveyNotificationMaterializationResult = {
  readonly kind: 'feature-disabled' | 'reconciled'
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly terminalRequests: number
  readonly dispatches: readonly SurveyNotificationDispatch[]
  readonly acknowledgementTargets: readonly SurveyNotificationAcknowledgementTarget[]
}

const templateKey = (
  kind: SurveyNotificationIntentKind,
): SurveyNotificationTemplateKey => {
  switch (kind) {
    case 'opened':
      return 'survey-opened'
    case 'finished':
      return 'survey-finished'
    case 'comment-reply':
      return 'survey-comment-reply'
  }
}

export const surveyNotificationPublicPath = (surveyId: string): string =>
  `/survey/show/${surveyId}`

export const surveyLifecycleNotificationSourceKey = (input: {
  readonly surveyId: string
  readonly boundary: 'start' | 'finish'
  readonly revision: number
  readonly recipientActorId: string
}): string =>
  `s:${input.surveyId}:${input.boundary}:r${input.revision}:${input.recipientActorId}`

export const surveyReplyNotificationSourceKey = (input: {
  readonly surveyId: string
  readonly commentId: string
  readonly recipientActorId: string
}): string =>
  `s:${input.surveyId}:reply:${input.commentId}:${input.recipientActorId}`

export const surveyNotificationRequestIdempotencyKey = (
  intentId: string,
): string => `survey-intent:${intentId}`

export const surveyNotificationDeliveryIdempotencyKey = (
  intentId: string,
): string => `survey-delivery:${intentId}`

const terminalRequestStates = new Set<NotificationRequestState>([
  'delivered',
  'failed',
  'cancelled',
  'suppressed',
])

export const materializeSurveyNotificationIntents = async (input: {
  readonly municipalityId: string
  readonly featureEnabled: boolean
  readonly intents: readonly SurveyNotificationMaterializationIntent[]
  readonly now: Date
  readonly store: SurveyNotificationRequestStore
}): Promise<SurveyNotificationMaterializationResult> => {
  if (!input.featureEnabled) {
    return {
      kind: 'feature-disabled',
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      terminalRequests: 0,
      dispatches: [],
      acknowledgementTargets: [],
    }
  }

  const dispatches: SurveyNotificationDispatch[] = []
  const acknowledgementTargets: SurveyNotificationAcknowledgementTarget[] = []
  let deferredIntents = 0
  let unresolvedRecipients = 0
  let unsupportedTemplates = 0
  let terminalRequests = 0

  for (const intent of input.intents) {
    if (intent.availableAt > input.now) {
      deferredIntents += 1
      continue
    }
    if (
      intent.existingRequestState &&
      terminalRequestStates.has(intent.existingRequestState)
    ) {
      terminalRequests += 1
      acknowledgementTargets.push({ id: intent.id, revision: intent.revision })
      continue
    }
    if (intent.existingRequestState) {
      dispatches.push({
        municipalityId: input.municipalityId,
        requestId: intent.id,
        idempotencyKey: surveyNotificationDeliveryIdempotencyKey(intent.id),
      })
      acknowledgementTargets.push({ id: intent.id, revision: intent.revision })
      continue
    }

    const recipient = notificationRecipientSchema.safeParse(intent.recipient)
    if (!recipient.success) {
      unresolvedRecipients += 1
      continue
    }
    const resolvedTemplateKey = templateKey(intent.kind)
    const templateVersion = templateVersions.get(resolvedTemplateKey)
    if (!templateVersion) {
      unsupportedTemplates += 1
      continue
    }

    const request = await input.store.enqueue({
      id: intent.id,
      municipalityId: input.municipalityId,
      featureKey: 'survey',
      templateKey: resolvedTemplateKey,
      templateVersion,
      recipient: recipient.data,
      payload: surveyNotificationPayloadSchema.parse({
        title: intent.surveyTitle,
        publicPath: surveyNotificationPublicPath(intent.surveyId),
      }),
      idempotencyKey: surveyNotificationRequestIdempotencyKey(intent.id),
      availableAt: intent.availableAt,
      createdAt: intent.createdAt,
    })
    dispatches.push({
      municipalityId: input.municipalityId,
      requestId: request.id,
      idempotencyKey: surveyNotificationDeliveryIdempotencyKey(intent.id),
    })
    acknowledgementTargets.push({ id: intent.id, revision: intent.revision })
  }

  return {
    kind: 'reconciled',
    inspectedIntents: input.intents.length,
    deferredIntents,
    unresolvedRecipients,
    unsupportedTemplates,
    terminalRequests,
    dispatches,
    acknowledgementTargets,
  }
}
