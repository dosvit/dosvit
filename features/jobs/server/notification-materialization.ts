import {
  type NotificationRequest,
  type NotificationRequestDraft,
  notificationRecipientSchema,
} from '@dosvit/notification-delivery'

import {
  jobsNotificationPayloadSchema,
  jobsNotificationTemplates,
} from './notification-templates'

const templateVersions = new Map(
  jobsNotificationTemplates.map((template) => [template.key, template.version]),
)

export type JobsNotificationRecipientCandidate = {
  readonly displayName: string | null
  readonly emails: readonly string[]
}

export type JobsNotificationMaterializationIntent = {
  readonly id: string
  readonly templateKey: string
  readonly vacancyTitle: string
  readonly publicPath: string
  readonly existingRequestId: string | null
  /** Explicit vacancy contact first, then the owning organization. */
  readonly recipientCandidates: readonly JobsNotificationRecipientCandidate[]
  readonly availableAt: Date
  readonly createdAt: Date
}

export type JobsNotificationRequestStore = {
  enqueue(input: NotificationRequestDraft): Promise<NotificationRequest>
}

export type JobsNotificationDispatch = {
  readonly municipalityId: string
  readonly requestId: string
  readonly idempotencyKey: string
}

export type JobsNotificationMaterializationResult = {
  readonly kind: 'feature-disabled' | 'reconciled'
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly dispatches: readonly JobsNotificationDispatch[]
}

export const jobsNotificationOutboxIdempotencyKey = (
  intentId: string,
): string => `jobs-outbox:${intentId}`

export const jobsNotificationPublicPath = (vacancyId: string): string =>
  `/jobs/show/${vacancyId}`

export const resolveJobsNotificationRecipient = (
  candidates: readonly JobsNotificationRecipientCandidate[],
) => {
  for (const candidate of candidates) {
    for (const email of candidate.emails) {
      const parsed = notificationRecipientSchema.safeParse({
        email,
        displayName: candidate.displayName,
      })
      if (parsed.success) return parsed.data
    }
  }
  return null
}

export const materializeJobsNotificationIntents = async (input: {
  readonly municipalityId: string
  readonly featureEnabled: boolean
  readonly intents: readonly JobsNotificationMaterializationIntent[]
  readonly now: Date
  readonly store: JobsNotificationRequestStore
}): Promise<JobsNotificationMaterializationResult> => {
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

  const dispatches: JobsNotificationDispatch[] = []
  let deferredIntents = 0
  let unresolvedRecipients = 0
  let unsupportedTemplates = 0

  for (const intent of input.intents) {
    if (intent.availableAt > input.now) {
      deferredIntents += 1
      continue
    }
    const idempotencyKey = jobsNotificationOutboxIdempotencyKey(intent.id)
    if (intent.existingRequestId) {
      dispatches.push({
        municipalityId: input.municipalityId,
        requestId: intent.existingRequestId,
        idempotencyKey,
      })
      continue
    }
    const templateVersion = templateVersions.get(intent.templateKey)
    if (!templateVersion) {
      unsupportedTemplates += 1
      continue
    }
    const recipient = resolveJobsNotificationRecipient(
      intent.recipientCandidates,
    )
    if (!recipient) {
      unresolvedRecipients += 1
      continue
    }

    const request = await input.store.enqueue({
      id: intent.id,
      municipalityId: input.municipalityId,
      featureKey: 'jobs',
      templateKey: intent.templateKey,
      templateVersion,
      recipient,
      payload: jobsNotificationPayloadSchema.parse({
        vacancyTitle: intent.vacancyTitle,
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
