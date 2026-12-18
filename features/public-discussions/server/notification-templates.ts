import {
  defineNotificationTemplate,
  escapeNotificationHtml,
  type NotificationRenderedContent,
} from '@dosvit/notification-delivery'
import { z } from 'zod'

export const publicDiscussionsNotificationPayloadSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    publicPath: z.string().startsWith('/public-discussions/show/').max(500),
  })
  .strict()

export type PublicDiscussionsNotificationPayload = z.output<
  typeof publicDiscussionsNotificationPayloadSchema
>

export type PublicDiscussionsNotificationTemplateKey =
  | 'public-discussions-opened'
  | 'public-discussions-closed'
  | 'public-discussions-comment-reply'

const copies = {
  'public-discussions-opened': {
    subject: (title: string) => `Обговорення відкрито: ${title}`,
    message: (title: string) =>
      `Громадське обговорення «${title}» відкрите для участі.`,
    linkLabel: 'Долучитися до обговорення',
  },
  'public-discussions-closed': {
    subject: (title: string) => `Обговорення завершено: ${title}`,
    message: (title: string) => `Громадське обговорення «${title}» завершено.`,
    linkLabel: 'Переглянути обговорення',
  },
  'public-discussions-comment-reply': {
    subject: (title: string) => `Нова відповідь в обговоренні: ${title}`,
    message: (title: string) =>
      `На ваш коментар в обговоренні «${title}» надійшла відповідь.`,
    linkLabel: 'Переглянути відповідь',
  },
} satisfies Record<
  PublicDiscussionsNotificationTemplateKey,
  {
    readonly subject: (title: string) => string
    readonly message: (title: string) => string
    readonly linkLabel: string
  }
>

const render = (
  key: PublicDiscussionsNotificationTemplateKey,
  municipality: { readonly title: string; readonly canonicalBaseUrl: string },
  payload: PublicDiscussionsNotificationPayload,
): NotificationRenderedContent => {
  const copy = copies[key]
  const message = `${copy.message(payload.title)} Громада: ${municipality.title}.`
  const url = new URL(
    payload.publicPath,
    municipality.canonicalBaseUrl,
  ).toString()

  return {
    subject: copy.subject(payload.title),
    text: `${message}\n\n${copy.linkLabel}: ${url}`,
    html: `<p>${escapeNotificationHtml(message)}</p><p><a href="${escapeNotificationHtml(url)}">${escapeNotificationHtml(copy.linkLabel)}</a></p>`,
  }
}

const template = (key: PublicDiscussionsNotificationTemplateKey) =>
  defineNotificationTemplate({
    featureKey: 'public-discussions',
    key,
    version: 1,
    payloadSchema: publicDiscussionsNotificationPayloadSchema,
    render: ({ municipality, payload }) => render(key, municipality, payload),
  })

export const publicDiscussionsNotificationTemplates = (
  Object.keys(copies) as PublicDiscussionsNotificationTemplateKey[]
).map(template)
