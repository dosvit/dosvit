import {
  defineNotificationTemplate,
  escapeNotificationHtml,
  type NotificationRenderedContent,
} from '@dosvit/notification-delivery'
import { z } from 'zod'

export const surveyNotificationPayloadSchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    publicPath: z.string().startsWith('/survey/show/').max(500),
  })
  .strict()

export type SurveyNotificationPayload = z.output<
  typeof surveyNotificationPayloadSchema
>

export type SurveyNotificationTemplateKey =
  | 'survey-opened'
  | 'survey-finished'
  | 'survey-comment-reply'

const copies = {
  'survey-opened': {
    subject: (title: string) => `Опитування відкрито: ${title}`,
    message: (title: string) => `Опитування «${title}» відкрите для участі.`,
    linkLabel: 'Взяти участь',
  },
  'survey-finished': {
    subject: (title: string) => `Опитування завершено: ${title}`,
    message: (title: string) =>
      `Опитування «${title}» завершено. Підсумки доступні на сайті громади.`,
    linkLabel: 'Переглянути підсумки',
  },
  'survey-comment-reply': {
    subject: (title: string) => `Нова відповідь в опитуванні: ${title}`,
    message: (title: string) =>
      `На ваш коментар до опитування «${title}» надійшла відповідь.`,
    linkLabel: 'Переглянути обговорення',
  },
} satisfies Record<
  SurveyNotificationTemplateKey,
  {
    readonly subject: (title: string) => string
    readonly message: (title: string) => string
    readonly linkLabel: string
  }
>

const render = (
  key: SurveyNotificationTemplateKey,
  municipality: { readonly title: string; readonly canonicalBaseUrl: string },
  payload: SurveyNotificationPayload,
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

const template = (key: SurveyNotificationTemplateKey) =>
  defineNotificationTemplate({
    featureKey: 'survey',
    key,
    version: 1,
    payloadSchema: surveyNotificationPayloadSchema,
    render: ({ municipality, payload }) => render(key, municipality, payload),
  })

export const surveyNotificationTemplates = (
  Object.keys(copies) as SurveyNotificationTemplateKey[]
).map(template)
