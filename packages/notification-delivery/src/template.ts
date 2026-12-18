import type { z } from 'zod'

import {
  type NotificationMunicipality,
  type NotificationRenderedContent,
  type NotificationRequest,
  notificationFeatureKeySchema,
  notificationRenderedContentSchema,
  notificationTemplateKeySchema,
  notificationTemplateVersionSchema,
} from './model'

export type NotificationTemplateDefinition<Payload> = {
  readonly featureKey: string
  readonly key: string
  readonly version: number
  readonly payloadSchema: z.ZodType<Payload>
  readonly render: (input: {
    readonly municipality: NotificationMunicipality
    readonly payload: Payload
  }) => NotificationRenderedContent
}

export type DefinedNotificationTemplate<Payload> =
  NotificationTemplateDefinition<Payload> & {
    readonly renderUnknown: (input: {
      readonly municipality: NotificationMunicipality
      readonly payload: unknown
    }) => NotificationRenderedContent
  }

export type AnyNotificationTemplateDefinition = Pick<
  DefinedNotificationTemplate<unknown>,
  'featureKey' | 'key' | 'renderUnknown' | 'version'
>

export const defineNotificationTemplate = <Payload>(
  definition: NotificationTemplateDefinition<Payload>,
): DefinedNotificationTemplate<Payload> => {
  const normalized = {
    ...definition,
    featureKey: notificationFeatureKeySchema.parse(definition.featureKey),
    key: notificationTemplateKeySchema.parse(definition.key),
    version: notificationTemplateVersionSchema.parse(definition.version),
  }
  return {
    ...normalized,
    renderUnknown: ({ municipality, payload }) =>
      normalized.render({
        municipality,
        payload: normalized.payloadSchema.parse(payload),
      }),
  }
}

const templateIdentity = (input: {
  readonly featureKey: string
  readonly key: string
  readonly version: number
}): string => `${input.featureKey}:${input.key}:v${input.version}`

export type NotificationTemplateRegistry = {
  readonly identities: readonly string[]
  render(
    request: NotificationRequest,
    municipality: NotificationMunicipality,
  ): NotificationRenderedContent
}

export const createNotificationTemplateRegistry = (
  definitions: readonly AnyNotificationTemplateDefinition[],
): NotificationTemplateRegistry => {
  const templates = new Map<string, AnyNotificationTemplateDefinition>()
  for (const definition of definitions) {
    const identity = templateIdentity(definition)
    if (templates.has(identity)) {
      throw new Error(`Duplicate notification template ${identity}.`)
    }
    templates.set(identity, definition)
  }

  const identities = [...templates.keys()].sort()
  return {
    identities,
    render: (request, municipality) => {
      if (request.municipalityId !== municipality.id) {
        throw new Error(
          'Notification request and municipality context do not match.',
        )
      }
      const identity = templateIdentity({
        featureKey: request.featureKey,
        key: request.templateKey,
        version: request.templateVersion,
      })
      const template = templates.get(identity)
      if (!template) {
        throw new Error(`Unknown notification template ${identity}.`)
      }
      return notificationRenderedContentSchema.parse(
        template.renderUnknown({ municipality, payload: request.payload }),
      )
    },
  }
}

export const escapeNotificationHtml = (value: string): string =>
  value.replaceAll(/[&<>"']/gu, (character) => {
    switch (character) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&#39;'
    }
  })
