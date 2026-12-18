import {
  defineNotificationTemplate,
  escapeNotificationHtml,
  type NotificationRenderedContent,
} from '@dosvit/notification-delivery'
import { z } from 'zod'

export const appealsNotificationPayloadSchema = z
  .object({
    number: z.string().trim().min(1).max(100),
    detailPath: z.string().startsWith('/appeals/list/').max(500),
  })
  .strict()

export type AppealsNotificationPayload = z.output<
  typeof appealsNotificationPayloadSchema
>

const copies = {
  'appeal-submitted': {
    subject: (number: string) => `Звернення ${number} отримано`,
    message: (number: string) =>
      `Звернення ${number} отримано та передано на модерацію.`,
  },
  'appeal-status-submitted': {
    subject: (number: string) => `Звернення ${number} очікує модерації`,
    message: (number: string) =>
      `Звернення ${number} повернуто до етапу модерації.`,
  },
  'appeal-status-in-review': {
    subject: (number: string) => `Звернення ${number} передано на розгляд`,
    message: (number: string) =>
      `Звернення ${number} пройшло модерацію та передано на розгляд.`,
  },
  'appeal-status-action-required': {
    subject: (number: string) => `Статус звернення ${number} змінено`,
    message: (number: string) =>
      `Щодо звернення ${number} потрібна подальша дія. Перегляньте актуальний статус у своєму кабінеті.`,
  },
  'appeal-status-resolved': {
    subject: (number: string) => `На звернення ${number} надано відповідь`,
    message: (number: string) =>
      `Розгляд звернення ${number} завершено. Відповідь доступна у вашому кабінеті.`,
  },
  'appeal-status-rejected': {
    subject: (number: string) => `Звернення ${number} відхилено`,
    message: (number: string) =>
      `Звернення ${number} відхилено. Пояснення доступне у вашому кабінеті.`,
  },
  'appeal-status-legacy-other': {
    subject: (number: string) => `Статус звернення ${number} змінено`,
    message: (number: string) =>
      `Статус звернення ${number} змінено. Перегляньте актуальну інформацію у своєму кабінеті.`,
  },
} satisfies Record<
  string,
  {
    readonly subject: (number: string) => string
    readonly message: (number: string) => string
  }
>

export type AppealsNotificationTemplateKey = keyof typeof copies

const render = (
  key: AppealsNotificationTemplateKey,
  municipality: { readonly title: string; readonly canonicalBaseUrl: string },
  payload: AppealsNotificationPayload,
): NotificationRenderedContent => {
  const copy = copies[key]
  const message = `${copy.message(payload.number)} Громада: ${municipality.title}.`
  const url = new URL(
    payload.detailPath,
    municipality.canonicalBaseUrl,
  ).toString()
  const linkLabel = 'Переглянути звернення'

  return {
    subject: copy.subject(payload.number),
    text: `${message}\n\n${linkLabel}: ${url}`,
    html: `<p>${escapeNotificationHtml(message)}</p><p><a href="${escapeNotificationHtml(url)}">${linkLabel}</a></p>`,
  }
}

const template = (key: AppealsNotificationTemplateKey) =>
  defineNotificationTemplate({
    featureKey: 'appeals',
    key,
    version: 1,
    payloadSchema: appealsNotificationPayloadSchema,
    render: ({ municipality, payload }) => render(key, municipality, payload),
  })

export const appealsNotificationTemplates = (
  Object.keys(copies) as AppealsNotificationTemplateKey[]
).map(template)
