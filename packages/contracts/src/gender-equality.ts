import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { tiptapDocumentSchema } from './rich-text'

export const genderEqualitySectionKeys = [
  'what-is-gender-equality',
  'ukrainian-legislation',
  'international-obligations',
  'gender-passport-of-the-community',
  'videos',
  'action-plan-to-improve-gender-equality',
  'gender-accessibility-audit',
  'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
  'government-support-for-citizens-initiatives-aimed-at-achieving-gender-equality',
  'useful-resources',
] as const

export const genderEqualitySectionKeySchema = z.enum(genderEqualitySectionKeys)

export const genderEqualitySectionTitles = {
  'what-is-gender-equality': 'Що таке гендерна рівність',
  'ukrainian-legislation': 'Українське законодавство',
  'international-obligations': 'Міжнародні зобов’язання',
  'gender-passport-of-the-community': 'Гендерний паспорт громади',
  videos: 'Відеоматеріали',
  'action-plan-to-improve-gender-equality':
    'План дій із покращення стану гендерної рівності',
  'gender-accessibility-audit': 'Гендерний аудит доступності',
  'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities':
    'Європейська Хартія рівності жінок та чоловіків у житті місцевих громад',
  'government-support-for-citizens-initiatives-aimed-at-achieving-gender-equality':
    'Підтримка владою ініціатив громадян та громадянок, спрямованих на досягнення гендерної рівності',
  'useful-resources': 'Корисні ресурси',
} as const satisfies Record<GenderEqualitySectionKey, string>

const timestampSchema = z.string().datetime({ offset: true })
const identifierSchema = z.string().uuid()

export const genderEqualityPublicSectionSchema = z
  .object({
    key: genderEqualitySectionKeySchema,
    title: z.string().trim().min(1).max(200),
    bodyHtml: z.string().max(1_000_000),
    updatedAt: timestampSchema,
  })
  .strict()

export const genderEqualityAdminSectionSchema =
  genderEqualityPublicSectionSchema
    .extend({
      body: tiptapDocumentSchema,
      isPublished: z.boolean(),
      revision: z.number().int().min(1),
    })
    .strict()

export const genderEqualitySettingsSchema = z
  .object({
    newsTagId: identifierSchema.nullable(),
    documentsTagId: identifierSchema.nullable(),
    revision: z.number().int().min(1),
    updatedAt: timestampSchema,
  })
  .strict()

export const genderEqualityTagOptionSchema = z
  .object({
    id: identifierSchema,
    label: z.string().trim().min(1).max(200),
    isActive: z.boolean(),
  })
  .strict()

export const genderEqualityRelatedNewsSchema = z
  .object({
    id: identifierSchema,
    title: z.string().trim().min(1).max(300),
    teaser: z.string().trim().min(1).max(600),
    publishedAt: timestampSchema,
    publicPath: z.string().startsWith('/news/').max(300),
  })
  .strict()

export const genderEqualityRelatedDocumentSchema = z
  .object({
    id: identifierSchema,
    number: z.string().trim().min(1).max(35).nullable(),
    title: z.string().trim().min(1).max(400),
    publicationDate: z.iso.date(),
    publicPath: z.string().startsWith('/documents/').max(300),
  })
  .strict()

export const genderEqualityPublicContentSchema = z
  .object({
    sections: z.array(genderEqualityPublicSectionSchema).max(10),
    relatedNews: z.array(genderEqualityRelatedNewsSchema).max(6),
    relatedDocuments: z.array(genderEqualityRelatedDocumentSchema).max(8),
  })
  .strict()

export const genderEqualityAdminOverviewSchema = z
  .object({
    sections: z.array(genderEqualityAdminSectionSchema).length(10),
    settings: genderEqualitySettingsSchema,
    newsTags: z.array(genderEqualityTagOptionSchema),
    documentTags: z.array(genderEqualityTagOptionSchema),
    dependencies: z
      .object({
        newsEnabled: z.boolean(),
        documentsEnabled: z.boolean(),
      })
      .strict(),
  })
  .strict()

export const genderEqualitySectionUpdateSchema = z
  .object({
    key: genderEqualitySectionKeySchema,
    body: tiptapDocumentSchema,
    isPublished: z.boolean(),
    expectedRevision: z.number().int().min(1),
  })
  .strict()

export const genderEqualitySettingsUpdateSchema = z
  .object({
    newsTagId: identifierSchema.nullable(),
    documentsTagId: identifierSchema.nullable(),
    expectedRevision: z.number().int().min(1),
  })
  .strict()

const emptyInputSchema = z.object({}).strict()
const adminErrors = {
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Gender Equality permission is required.' },
  NOT_FOUND: { message: 'Gender Equality content was not found.' },
  CONFLICT: { message: 'Gender Equality content changed or is invalid.' },
} as const

export const genderEqualityContract = {
  public: {
    content: oc
      .errors({
        NOT_FOUND: { message: 'Gender Equality is not enabled.' },
      })
      .input(emptyInputSchema)
      .output(genderEqualityPublicContentSchema),
  },
  admin: {
    overview: oc
      .errors(adminErrors)
      .input(emptyInputSchema)
      .output(genderEqualityAdminOverviewSchema),
    updateSection: oc
      .errors(adminErrors)
      .input(genderEqualitySectionUpdateSchema)
      .output(genderEqualityAdminSectionSchema),
    updateSettings: oc
      .errors(adminErrors)
      .input(genderEqualitySettingsUpdateSchema)
      .output(genderEqualitySettingsSchema),
  },
}

export type GenderEqualitySectionKey = z.infer<
  typeof genderEqualitySectionKeySchema
>
export type GenderEqualityPublicSection = z.infer<
  typeof genderEqualityPublicSectionSchema
>
export type GenderEqualityAdminSection = z.infer<
  typeof genderEqualityAdminSectionSchema
>
export type GenderEqualitySettings = z.infer<
  typeof genderEqualitySettingsSchema
>
export type GenderEqualityTagOption = z.infer<
  typeof genderEqualityTagOptionSchema
>
export type GenderEqualityRelatedNews = z.infer<
  typeof genderEqualityRelatedNewsSchema
>
export type GenderEqualityRelatedDocument = z.infer<
  typeof genderEqualityRelatedDocumentSchema
>
export type GenderEqualityPublicContent = z.infer<
  typeof genderEqualityPublicContentSchema
>
export type GenderEqualityAdminOverview = z.infer<
  typeof genderEqualityAdminOverviewSchema
>
export type GenderEqualitySectionUpdate = z.infer<
  typeof genderEqualitySectionUpdateSchema
>
export type GenderEqualitySettingsUpdate = z.infer<
  typeof genderEqualitySettingsUpdateSchema
>
export type GenderEqualityContractClient = ContractRouterClient<
  typeof genderEqualityContract
>
