import { createHash } from 'node:crypto'
import type {
  NotificationDeliveryStore,
  NotificationLeaseResult,
} from './delivery'
import type { NotificationMessage, NotificationRequest } from './model'
import type {
  NotificationTransport,
  NotificationTransportReceipt,
} from './transport'
import { NotificationTransportError } from './transport'

export type CapturedNotification = NotificationMessage & {
  readonly providerMessageId: string
}

export const createCaptureNotificationTransport = (input?: {
  readonly maximumCaptures?: number
  readonly fail?: (message: NotificationMessage) =>
    | {
        readonly code: string
        readonly retryable: boolean
      }
    | undefined
}) => {
  const maximumCaptures = input?.maximumCaptures ?? 1_000
  if (!Number.isSafeInteger(maximumCaptures) || maximumCaptures < 1) {
    throw new Error('Notification capture limit must be a positive integer.')
  }
  const captures: CapturedNotification[] = []
  const transport: NotificationTransport = {
    send: async (message): Promise<NotificationTransportReceipt> => {
      const failure = input?.fail?.(message)
      if (failure) throw new NotificationTransportError(failure)
      const providerMessageId = `capture:${createHash('sha256')
        .update(message.messageId)
        .digest('hex')
        .slice(0, 32)}`
      captures.push(structuredClone({ ...message, providerMessageId }))
      if (captures.length > maximumCaptures) captures.shift()
      return { providerMessageId }
    },
  }
  return {
    captures,
    transport,
  }
}

type MutableRequest = NotificationRequest & {
  state: NotificationRequest['state']
  leaseToken: string | null
  leaseUntil: Date | null
  lastErrorCode: string | null
  retryAt: Date | null
  providerMessageId: string | null
}

export const createInMemoryNotificationDeliveryStore = (
  seed: readonly NotificationRequest[],
) => {
  const requests = new Map<string, MutableRequest>(
    seed.map((request) => [
      request.id,
      {
        ...structuredClone(request),
        leaseToken: null,
        leaseUntil: null,
        lastErrorCode: null,
        retryAt: null,
        providerMessageId: null,
      },
    ]),
  )
  let tokenSequence = 0

  const store: NotificationDeliveryStore = {
    lease: async ({ requestId, now, leaseUntil }) => {
      const request = requests.get(requestId)
      if (!request) return { kind: 'missing' }
      if (request.state === 'processing') {
        if (request.leaseUntil && request.leaseUntil > now) {
          return { kind: 'busy', retryAt: request.leaseUntil }
        }
      } else if (request.state !== 'pending') {
        return { kind: request.state } as NotificationLeaseResult
      }
      if (request.availableAt > now) return { kind: 'not-ready' }
      tokenSequence += 1
      request.state = 'processing'
      request.attemptCount += 1
      request.leaseToken = `lease-${tokenSequence}`
      request.leaseUntil = leaseUntil
      return {
        kind: 'leased',
        lease: {
          token: request.leaseToken,
          request: structuredClone(request),
        },
      }
    },
    markDelivered: async ({ requestId, leaseToken, providerMessageId }) => {
      const request = requests.get(requestId)
      if (
        request?.state !== 'processing' ||
        request.leaseToken !== leaseToken
      ) {
        throw new Error('Notification delivery lease was lost.')
      }
      request.state = 'delivered'
      request.providerMessageId = providerMessageId
      request.leaseToken = null
      request.leaseUntil = null
    },
    markFailed: async ({
      requestId,
      leaseToken,
      errorCode,
      retryable,
      retryAt,
    }) => {
      const request = requests.get(requestId)
      if (
        request?.state !== 'processing' ||
        request.leaseToken !== leaseToken
      ) {
        throw new Error('Notification delivery lease was lost.')
      }
      request.state = retryable ? 'pending' : 'failed'
      request.availableAt = retryAt ?? request.availableAt
      request.retryAt = retryAt
      request.lastErrorCode = errorCode
      request.leaseToken = null
      request.leaseUntil = null
    },
  }

  return {
    get: (requestId: string): NotificationRequest | undefined => {
      const request = requests.get(requestId)
      return request ? structuredClone(request) : undefined
    },
    store,
  }
}
