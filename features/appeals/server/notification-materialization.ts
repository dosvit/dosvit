import {
  type NotificationRequest,
  type NotificationRequestDraft,
  type NotificationRequestState,
  notificationRecipientSchema,
} from '@dosvit/notification-delivery'

import {
  appealsNotificationPayloadSchema,
  appealsNotificationTemplates,
} from './notification-templates'

const templateVersions = new Map(
  appealsNotificationTemplates.map((template) => [
    template.key,
    template.version,
  ]),
)

const retryableExistingStates = new Set<NotificationRequestState>([
  'failed',
  'cancelled',
  'suppressed',
])

export type AppealsNotificationMaterializationIntent = {
  readonly id: string
  readonly appealId: string
  readonly appealNumber: string
  readonly templateKey: string
  readonly existingRequestId: string | null
  readonly existingRequestState: NotificationRequestState | null
  readonly recipient: {
    readonly email: string
    readonly displayName: string | null
  } | null
  readonly detailPath: string
  readonly availableAt: Date
  readonly createdAt: Date
}

export type AppealsNotificationRequestStore = {
  enqueue(input: NotificationRequestDraft): Promise<NotificationRequest>
  retry(requestId: string, now: Date): Promise<boolean>
}

export type AppealsNotificationDispatch = {
  readonly municipalityId: string
  readonly requestId: string
  readonly idempotencyKey: string
}

export type AppealsNotificationMaterializationResult = {
  readonly kind: 'feature-disabled' | 'reconciled'
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly retriedRequests: number
  readonly dispatches: readonly AppealsNotificationDispatch[]
}

export const appealsNotificationDeliveryIdempotencyKey = (
  deliveryId: string,
): string => `appeals-delivery:${deliveryId}`

export const appealsNotificationDetailPath = (appealId: string): string =>
  `/appeals/list/${appealId}`

export const materializeAppealsNotificationIntents = async (input: {
  readonly municipalityId: string
  readonly featureEnabled: boolean
  readonly intents: readonly AppealsNotificationMaterializationIntent[]
  readonly now: Date
  readonly store: AppealsNotificationRequestStore
}): Promise<AppealsNotificationMaterializationResult> => {
  if (!input.featureEnabled) {
    return {
      kind: 'feature-disabled',
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      retriedRequests: 0,
      dispatches: [],
    }
  }

  const dispatches: AppealsNotificationDispatch[] = []
  let deferredIntents = 0
  let unresolvedRecipients = 0
  let unsupportedTemplates = 0
  let retriedRequests = 0

  for (const intent of input.intents) {
    if (intent.availableAt > input.now) {
      deferredIntents += 1
      continue
    }
    const idempotencyKey = appealsNotificationDeliveryIdempotencyKey(intent.id)
    if (intent.existingRequestId) {
      if (
        intent.existingRequestState &&
        retryableExistingStates.has(intent.existingRequestState) &&
        (await input.store.retry(intent.existingRequestId, input.now))
      ) {
        retriedRequests += 1
      }
      dispatches.push({
        municipalityId: input.municipalityId,
        requestId: intent.existingRequestId,
        idempotencyKey,
      })
      continue
    }
    const recipient = notificationRecipientSchema.safeParse(intent.recipient)
    if (!recipient.success) {
      unresolvedRecipients += 1
      continue
    }
    const templateVersion = templateVersions.get(intent.templateKey)
    if (!templateVersion) {
      unsupportedTemplates += 1
      continue
    }

    const request = await input.store.enqueue({
      id: intent.id,
      municipalityId: input.municipalityId,
      featureKey: 'appeals',
      templateKey: intent.templateKey,
      templateVersion,
      recipient: recipient.data,
      payload: appealsNotificationPayloadSchema.parse({
        number: intent.appealNumber,
        detailPath: intent.detailPath,
      }),
      idempotencyKey,
      availableAt: intent.availableAt,
      createdAt: intent.createdAt,
    })
    dispatches.push({
      municipalityId: input.municipalityId,
      requestId: request.id,
      idempotencyKey,
    })
  }

  return {
    kind: 'reconciled',
    inspectedIntents: input.intents.length,
    deferredIntents,
    unresolvedRecipients,
    unsupportedTemplates,
    retriedRequests,
    dispatches,
  }
}
