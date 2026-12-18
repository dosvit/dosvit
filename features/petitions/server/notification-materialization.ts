import {
  type NotificationRequest,
  type NotificationRequestDraft,
  notificationRecipientSchema,
} from '@dosvit/notification-delivery'

import {
  petitionNotificationPayloadSchema,
  petitionNotificationTemplates,
} from './notification-templates'

const templateVersions = new Map(
  petitionNotificationTemplates.map((template) => [
    template.key,
    template.version,
  ]),
)
const publicPathTemplates = new Set([
  'petition-published',
  'petition-insufficient-support',
  'petition-awaiting-response',
  'petition-answered',
])

export type PetitionNotificationMaterializationIntent = {
  readonly id: string
  readonly petitionId: string
  readonly petitionNumber: number
  readonly templateKey: string
  readonly existingRequestId: string | null
  readonly recipient: {
    readonly email: string
    readonly displayName: string | null
  } | null
  readonly publicPath: string | null
  readonly availableAt: Date
  readonly createdAt: Date
}

export type PetitionNotificationRequestStore = {
  enqueue(input: NotificationRequestDraft): Promise<NotificationRequest>
}

export type PetitionNotificationDispatch = {
  readonly municipalityId: string
  readonly requestId: string
  readonly idempotencyKey: string
}

export type PetitionNotificationMaterializationResult = {
  readonly kind: 'feature-disabled' | 'reconciled'
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly dispatches: readonly PetitionNotificationDispatch[]
}

export const petitionNotificationOutboxIdempotencyKey = (
  intentId: string,
): string => `petition-outbox:${intentId}`

export const petitionNotificationPublicPath = (
  templateKey: string,
  petitionId: string,
): string | null =>
  publicPathTemplates.has(templateKey) ? `/petitions/show/${petitionId}` : null

export const materializePetitionNotificationIntents = async (input: {
  readonly municipalityId: string
  readonly featureEnabled: boolean
  readonly intents: readonly PetitionNotificationMaterializationIntent[]
  readonly now: Date
  readonly store: PetitionNotificationRequestStore
}): Promise<PetitionNotificationMaterializationResult> => {
  if (!input.featureEnabled) {
    return {
      kind: 'feature-disabled',
      inspectedIntents: 0,
      deferredIntents: 0,
      unresolvedRecipients: 0,
      unsupportedTemplates: 0,
      dispatches: [],
    }
  }

  const dispatches: PetitionNotificationDispatch[] = []
  let deferredIntents = 0
  let unresolvedRecipients = 0
  let unsupportedTemplates = 0

  for (const intent of input.intents) {
    if (intent.availableAt > input.now) {
      deferredIntents += 1
      continue
    }
    const idempotencyKey = petitionNotificationOutboxIdempotencyKey(intent.id)
    if (intent.existingRequestId) {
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
      featureKey: 'petitions',
      templateKey: intent.templateKey,
      templateVersion,
      recipient: recipient.data,
      payload: petitionNotificationPayloadSchema.parse({
        number: String(intent.petitionNumber),
        publicPath: intent.publicPath,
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
    dispatches,
  }
}
