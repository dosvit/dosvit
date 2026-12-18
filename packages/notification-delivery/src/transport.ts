import {
  type NotificationMessage,
  notificationErrorCodeSchema,
  notificationMessageSchema,
} from './model'

export type NotificationTransportReceipt = {
  readonly providerMessageId: string
}

export type NotificationTransport = {
  send(message: NotificationMessage): Promise<NotificationTransportReceipt>
}

export class NotificationTransportError extends Error {
  readonly code: string
  readonly retryable: boolean

  constructor(input: {
    readonly code: string
    readonly retryable: boolean
    readonly cause?: unknown
  }) {
    super('Notification transport failed.', { cause: input.cause })
    this.name = 'NotificationTransportError'
    this.code = notificationErrorCodeSchema.parse(input.code)
    this.retryable = input.retryable
  }
}

export const sendNotificationMessage = async (
  transport: NotificationTransport,
  message: NotificationMessage,
): Promise<NotificationTransportReceipt> => {
  const parsed = notificationMessageSchema.parse(message)
  const receipt = await transport.send(parsed)
  if (
    typeof receipt.providerMessageId !== 'string' ||
    receipt.providerMessageId.length < 1 ||
    receipt.providerMessageId.length > 500
  ) {
    throw new NotificationTransportError({
      code: 'invalid-provider-receipt',
      retryable: false,
    })
  }
  return receipt
}
