import {
  type NotificationRequest,
  type NotificationRequestDraft,
  type NotificationRequestState,
  notificationRecipientSchema,
} from '@dosvit/notification-delivery'

import {
  type PublicDiscussionsNotificationTemplateKey,
  publicDiscussionsNotificationPayloadSchema,
  publicDiscussionsNotificationTemplates,
} from './notification-templates'

const templateVersions = new Map(
  publicDiscussionsNotificationTemplates.map((template) => [
    template.key,
    template.version,
  ]),
)

export type PublicDiscussionsNotificationIntentKind =
  | 'opened'
  | 'closed'
  | 'comment-reply'

export type PublicDiscussionsNotificationMaterializationIntent = {
  readonly id: string
  readonly revision: number
  readonly kind: PublicDiscussionsNotificationIntentKind
  readonly actId: string
  readonly actTitle: string
  readonly recipient: {
    readonly email: string
    readonly displayName: string | null
  } | null
  readonly existingRequestState: NotificationRequestState | null
  readonly availableAt: Date
  readonly createdAt: Date
}

export type PublicDiscussionsNotificationRequestStore = {
  enqueue(input: NotificationRequestDraft): Promise<NotificationRequest>
}

export type PublicDiscussionsNotificationDispatch = {
  readonly municipalityId: string
  readonly requestId: string
  readonly idempotencyKey: string
}

export type PublicDiscussionsNotificationAcknowledgementTarget = {
  readonly id: string
  readonly revision: number
}

export type PublicDiscussionsNotificationMaterializationResult = {
  readonly kind: 'feature-disabled' | 'reconciled'
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly terminalRequests: number
  readonly dispatches: readonly PublicDiscussionsNotificationDispatch[]
  readonly acknowledgementTargets: readonly PublicDiscussionsNotificationAcknowledgementTarget[]
}

const templateKey = (
  kind: PublicDiscussionsNotificationIntentKind,
): PublicDiscussionsNotificationTemplateKey => {
  switch (kind) {
    case 'opened':
      return 'public-discussions-opened'
    case 'closed':
      return 'public-discussions-closed'
    case 'comment-reply':
      return 'public-discussions-comment-reply'
  }
}

export const publicDiscussionsNotificationPublicPath = (
  actId: string,
): string => `/public-discussions/show/${actId}`

export const publicDiscussionsLifecycleNotificationSourceKey = (input: {
  readonly actId: string
  readonly boundary: 'open' | 'close'
  readonly revision: number
  readonly recipientActorId: string
}): string =>
  `pd:${input.actId}:${input.boundary}:r${input.revision}:${input.recipientActorId}`

export const publicDiscussionsReplyNotificationSourceKey = (input: {
  readonly actId: string
  readonly commentId: string
  readonly recipientActorId: string
}): string =>
  `pd:${input.actId}:reply:${input.commentId}:${input.recipientActorId}`

export const publicDiscussionsNotificationRequestIdempotencyKey = (
  intentId: string,
): string => `public-discussions-intent:${intentId}`

export const publicDiscussionsNotificationDeliveryIdempotencyKey = (
  intentId: string,
): string => `public-discussions-delivery:${intentId}`

const terminalRequestStates = new Set<NotificationRequestState>([
  'delivered',
  'failed',
  'cancelled',
  'suppressed',
])

export const materializePublicDiscussionsNotificationIntents = async (input: {
  readonly municipalityId: string
  readonly featureEnabled: boolean
  readonly intents: readonly PublicDiscussionsNotificationMaterializationIntent[]
  readonly now: Date
  readonly store: PublicDiscussionsNotificationRequestStore
}): Promise<PublicDiscussionsNotificationMaterializationResult> => {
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

  const dispatches: PublicDiscussionsNotificationDispatch[] = []
  const acknowledgementTargets: PublicDiscussionsNotificationAcknowledgementTarget[] =
    []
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
        idempotencyKey: publicDiscussionsNotificationDeliveryIdempotencyKey(
          intent.id,
        ),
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
      featureKey: 'public-discussions',
      templateKey: resolvedTemplateKey,
      templateVersion,
      recipient: recipient.data,
      payload: publicDiscussionsNotificationPayloadSchema.parse({
        title: intent.actTitle,
        publicPath: publicDiscussionsNotificationPublicPath(intent.actId),
      }),
      idempotencyKey: publicDiscussionsNotificationRequestIdempotencyKey(
        intent.id,
      ),
      availableAt: intent.availableAt,
      createdAt: intent.createdAt,
    })
    dispatches.push({
      municipalityId: input.municipalityId,
      requestId: request.id,
      idempotencyKey: publicDiscussionsNotificationDeliveryIdempotencyKey(
        intent.id,
      ),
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
