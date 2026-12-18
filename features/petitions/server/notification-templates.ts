import {
  defineNotificationTemplate,
  escapeNotificationHtml,
  type NotificationRenderedContent,
} from '@dosvit/notification-delivery'
import { z } from 'zod'

export const petitionNotificationPayloadSchema = z
  .object({
    number: z.string().trim().min(1).max(100),
    publicPath: z.string().startsWith('/petitions/').max(500).nullable(),
  })
  .strict()

export type PetitionNotificationPayload = z.output<
  typeof petitionNotificationPayloadSchema
>

type PetitionTemplateCopy = {
  readonly subject: (number: string) => string
  readonly text: (number: string) => string
  readonly linkLabel: string | null
}

const copies = {
  'petition-submitted': {
    subject: (number) => `Петицію ${number} подано на розгляд`,
    text: (number) =>
      `Петицію ${number} отримано. Громада повідомить про рішення після модерації.`,
    linkLabel: null,
  },
  'petition-published': {
    subject: (number) => `Петицію ${number} опубліковано`,
    text: (number) =>
      `Петицію ${number} опубліковано та відкрито для збору підписів.`,
    linkLabel: 'Переглянути петицію',
  },
  'petition-rejected': {
    subject: (number) => `Петицію ${number} відхилено`,
    text: (number) =>
      `Петицію ${number} відхилено під час модерації. Причина доступна в особистому кабінеті.`,
    linkLabel: null,
  },
  'petition-insufficient-support': {
    subject: (number) => `Збір підписів за петицією ${number} завершено`,
    text: (number) =>
      `Петиція ${number} не набрала необхідної кількості підписів у визначений строк.`,
    linkLabel: 'Переглянути підсумок',
  },
  'petition-awaiting-response': {
    subject: (number) => `Петиція ${number} очікує офіційної відповіді`,
    text: (number) =>
      `Петиція ${number} набрала необхідну кількість підписів і очікує відповіді громади.`,
    linkLabel: 'Відкрити петицію',
  },
  'petition-answered': {
    subject: (number) => `На петицію ${number} опубліковано відповідь`,
    text: (number) =>
      `Громада опублікувала офіційну відповідь на петицію ${number}.`,
    linkLabel: 'Прочитати відповідь',
  },
} satisfies Record<string, PetitionTemplateCopy>

export type PetitionNotificationTemplateKey = keyof typeof copies

const render = (
  copy: PetitionTemplateCopy,
  municipality: { readonly title: string; readonly canonicalBaseUrl: string },
  payload: PetitionNotificationPayload,
): NotificationRenderedContent => {
  const subject = copy.subject(payload.number)
  const message = `${copy.text(payload.number)} ${municipality.title}.`
  const url = payload.publicPath
    ? new URL(payload.publicPath, municipality.canonicalBaseUrl).toString()
    : null
  const linkText = url && copy.linkLabel ? `\n\n${copy.linkLabel}: ${url}` : ''
  const linkHtml =
    url && copy.linkLabel
      ? `<p><a href="${escapeNotificationHtml(url)}">${escapeNotificationHtml(copy.linkLabel)}</a></p>`
      : ''
  return {
    subject,
    text: `${message}${linkText}`,
    html: `<p>${escapeNotificationHtml(message)}</p>${linkHtml}`,
  }
}

const template = (key: PetitionNotificationTemplateKey) =>
  defineNotificationTemplate({
    featureKey: 'petitions',
    key,
    version: 1,
    payloadSchema: petitionNotificationPayloadSchema,
    render: ({ municipality, payload }) =>
      render(copies[key], municipality, payload),
  })

export const petitionNotificationTemplates = (
  Object.keys(copies) as PetitionNotificationTemplateKey[]
).map(template)
