import {
  defineNotificationTemplate,
  escapeNotificationHtml,
  type NotificationRenderedContent,
} from '@dosvit/notification-delivery'
import { z } from 'zod'

export const jobsNotificationPayloadSchema = z
  .object({
    vacancyTitle: z.string().trim().min(1).max(300),
    publicPath: z.string().startsWith('/jobs/show/').max(500),
  })
  .strict()

export type JobsNotificationPayload = z.output<
  typeof jobsNotificationPayloadSchema
>

export type JobsNotificationTemplateKey =
  | 'jobs-new-application'
  | 'jobs-stale-vacancy-reminder'

const subjectTitle = (title: string): string =>
  title.length <= 145 ? title : `${title.slice(0, 142).trimEnd()}…`

const render = (
  key: JobsNotificationTemplateKey,
  municipality: { readonly title: string; readonly canonicalBaseUrl: string },
  payload: JobsNotificationPayload,
): NotificationRenderedContent => {
  const title = subjectTitle(payload.vacancyTitle)
  const copy =
    key === 'jobs-new-application'
      ? {
          subject: `Нова заявка: ${title}`,
          message: `Надійшла нова заявка на вакансію «${payload.vacancyTitle}» у громаді ${municipality.title}. Дані кандидата доступні лише уповноваженим працівникам у розділі вакансій.`,
          linkLabel: 'Переглянути вакансію',
        }
      : {
          subject: `Перевірте вакансію: ${title}`,
          message: `Від дати конкурсу для вакансії «${payload.vacancyTitle}» минуло щонайменше 14 днів. Перевірте результат і за потреби архівуйте вакансію у громаді ${municipality.title}.`,
          linkLabel: 'Відкрити вакансію',
        }
  const url = new URL(
    payload.publicPath,
    municipality.canonicalBaseUrl,
  ).toString()

  return {
    subject: copy.subject,
    text: `${copy.message}\n\n${copy.linkLabel}: ${url}`,
    html: `<p>${escapeNotificationHtml(copy.message)}</p><p><a href="${escapeNotificationHtml(url)}">${escapeNotificationHtml(copy.linkLabel)}</a></p>`,
  }
}

const template = (key: JobsNotificationTemplateKey) =>
  defineNotificationTemplate({
    featureKey: 'jobs',
    key,
    version: 1,
    payloadSchema: jobsNotificationPayloadSchema,
    render: ({ municipality, payload }) => render(key, municipality, payload),
  })

export const jobsNotificationTemplates = [
  template('jobs-new-application'),
  template('jobs-stale-vacancy-reminder'),
]
