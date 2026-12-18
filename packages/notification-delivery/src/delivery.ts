import { createHash } from 'node:crypto'

import {
  type NotificationMessage,
  type NotificationMunicipality,
  type NotificationRequest,
  notificationErrorCodeSchema,
  notificationMessageSchema,
} from './model'
import type { NotificationTemplateRegistry } from './template'
import {
  type NotificationTransport,
  NotificationTransportError,
  sendNotificationMessage,
} from './transport'

export type NotificationLease = {
  readonly token: string
  readonly request: NotificationRequest
}

export type NotificationLeaseResult =
  | { readonly kind: 'leased'; readonly lease: NotificationLease }
  | { readonly kind: 'busy'; readonly retryAt: Date }
  | {
      readonly kind:
        | 'cancelled'
        | 'delivered'
        | 'failed'
        | 'missing'
        | 'not-ready'
        | 'suppressed'
    }

export type NotificationDeliveryStore = {
  lease(input: {
    readonly requestId: string
    readonly now: Date
    readonly leaseUntil: Date
  }): Promise<NotificationLeaseResult>
  markDelivered(input: {
    readonly requestId: string
    readonly leaseToken: string
    readonly providerMessageId: string
    readonly completedAt: Date
  }): Promise<void>
  markFailed(input: {
    readonly requestId: string
    readonly leaseToken: string
    readonly errorCode: string
    readonly retryable: boolean
    readonly retryAt: Date | null
    readonly completedAt: Date
  }): Promise<void>
}

export type NotificationDeliveryResult =
  | {
      readonly kind: 'delivered'
      readonly attemptCount: number
      readonly requestId: string
    }
  | {
      readonly kind: Exclude<NotificationLeaseResult['kind'], 'busy' | 'leased'>
      readonly requestId: string
    }
  | {
      readonly kind: 'busy'
      readonly requestId: string
      readonly retryAt: Date
    }
  | {
      readonly kind: 'retry-scheduled' | 'permanently-failed'
      readonly attemptCount: number
      readonly errorCode: string
      readonly requestId: string
      readonly retryAt: Date | null
    }

export type NotificationRetryPolicy = {
  readonly maximumAttempts: number
  readonly delaysMilliseconds: readonly number[]
}

export const defaultNotificationRetryPolicy: NotificationRetryPolicy = {
  maximumAttempts: 6,
  delaysMilliseconds: [60_000, 300_000, 1_800_000, 7_200_000, 43_200_000],
}

const messageId = (requestId: string, domain: string): string => {
  const digest = createHash('sha256').update(requestId).digest('hex')
  return `<dosvit-${digest.slice(0, 40)}@${domain}>`
}

const retryAtFor = (
  now: Date,
  attemptCount: number,
  policy: NotificationRetryPolicy,
): Date | null => {
  if (attemptCount >= policy.maximumAttempts) return null
  const delay =
    policy.delaysMilliseconds[
      Math.min(attemptCount - 1, policy.delaysMilliseconds.length - 1)
    ]
  return typeof delay === 'number' ? new Date(now.getTime() + delay) : null
}

const safeFailure = (
  error: unknown,
): { readonly code: string; readonly retryable: boolean } => {
  if (error instanceof NotificationTransportError) {
    return { code: error.code, retryable: error.retryable }
  }
  return { code: 'template-or-delivery-error', retryable: false }
}

export const deliverNotification = async (input: {
  readonly requestId: string
  readonly now: Date
  readonly municipality: NotificationMunicipality
  readonly messageIdDomain: string
  readonly store: NotificationDeliveryStore
  readonly templates: NotificationTemplateRegistry
  readonly transport: NotificationTransport
  readonly retryPolicy?: NotificationRetryPolicy
  readonly leaseMilliseconds?: number
}): Promise<NotificationDeliveryResult> => {
  const retryPolicy = input.retryPolicy ?? defaultNotificationRetryPolicy
  const leaseMilliseconds = input.leaseMilliseconds ?? 300_000
  const leased = await input.store.lease({
    requestId: input.requestId,
    now: input.now,
    leaseUntil: new Date(input.now.getTime() + leaseMilliseconds),
  })
  if (leased.kind !== 'leased') {
    return leased.kind === 'busy'
      ? {
          kind: leased.kind,
          requestId: input.requestId,
          retryAt: leased.retryAt,
        }
      : { kind: leased.kind, requestId: input.requestId }
  }

  const { lease } = leased
  let receipt: Awaited<ReturnType<typeof sendNotificationMessage>>
  try {
    const rendered = input.templates.render(lease.request, input.municipality)
    const message: NotificationMessage = notificationMessageSchema.parse({
      ...rendered,
      messageId: messageId(lease.request.id, input.messageIdDomain),
      recipient: lease.request.recipient,
    })
    receipt = await sendNotificationMessage(input.transport, message)
  } catch (error) {
    const failure = safeFailure(error)
    const retryAt = failure.retryable
      ? retryAtFor(input.now, lease.request.attemptCount, retryPolicy)
      : null
    const retryable = failure.retryable && retryAt !== null
    const errorCode = notificationErrorCodeSchema.parse(failure.code)
    await input.store.markFailed({
      requestId: lease.request.id,
      leaseToken: lease.token,
      errorCode,
      retryable,
      retryAt,
      completedAt: input.now,
    })
    return {
      kind: retryable ? 'retry-scheduled' : 'permanently-failed',
      attemptCount: lease.request.attemptCount,
      errorCode,
      requestId: lease.request.id,
      retryAt,
    }
  }

  // Persisting the provider receipt is deliberately outside the delivery
  // catch. If SMTP accepted the message but this commit fails, the caller must
  // retry after the lease expires; classifying that as a provider/template
  // failure would record a false permanent failure and hide the ambiguity.
  await input.store.markDelivered({
    requestId: lease.request.id,
    leaseToken: lease.token,
    providerMessageId: receipt.providerMessageId,
    completedAt: input.now,
  })
  return {
    kind: 'delivered',
    attemptCount: lease.request.attemptCount,
    requestId: lease.request.id,
  }
}
