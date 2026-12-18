import { oc } from '@orpc/contract'
import { z } from 'zod'

import { emptyTiptapDocument, tiptapDocumentSchema } from './rich-text'
import {
  maximumStoredObjectUploadBytes,
  readyStoredObjectSchema,
} from './stored-objects'

export const municipalityFeedbackCommentSchema = tiptapDocumentSchema
export const emptyMunicipalityFeedbackCommentDocument = emptyTiptapDocument

const timestampSchema = z.string().datetime({ offset: true })
const requiredText = (maximum: number) => z.string().trim().min(1).max(maximum)
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()
const nullableHttpUrl = z
  .string()
  .trim()
  .url()
  .max(2_048)
  .refine((value) => /^https?:\/\//iu.test(value), {
    message: 'Social URL must use HTTP or HTTPS.',
  })
  .nullable()

export const municipalityHotlineContactSchema = z
  .object({
    id: z.string().uuid(),
    phone: requiredText(40),
    comment: nullableText(300),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const municipalityHotlineContactWriteSchema =
  municipalityHotlineContactSchema
    .omit({ id: true })
    .extend({ id: z.string().uuid().optional() })
    .strict()

export const municipalityOfficeHoursSchema = z
  .object({
    id: z.string().uuid(),
    days: requiredText(100),
    workHours: requiredText(100),
    breakHours: nullableText(100),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const municipalityOfficeHoursWriteSchema = municipalityOfficeHoursSchema
  .omit({ id: true })
  .extend({ id: z.string().uuid().optional() })
  .strict()

export const municipalitySocialLinksSchema = z
  .object({
    facebook: nullableHttpUrl,
    twitter: nullableHttpUrl,
    youtube: nullableHttpUrl,
    instagram: nullableHttpUrl,
  })
  .strict()

export const municipalityHeadPhotoSchema = z
  .object({
    id: z.string().uuid(),
    originalName: requiredText(1_024),
    mediaType: z
      .string()
      .trim()
      .max(255)
      .refine((value) => value.startsWith('image/'), {
        message: 'A municipality head photo must be an image.',
      }),
    sizeBytes: z.number().int().min(1),
    imageUrl: z.string().url().max(4_096).nullable(),
  })
  .strict()

export const municipalityHeadSchema = z
  .object({
    id: z.string().uuid(),
    slug: requiredText(120),
    name: requiredText(300),
    position: requiredText(300),
    photo: municipalityHeadPhotoSchema.nullable(),
  })
  .strict()

const municipalityProfileShape = {
  municipalityId: z.string().uuid(),
  name: requiredText(200),
  shortName: requiredText(200),
  description: z.string().max(100_000),
  email: z.string().trim().email().max(254),
  phone: requiredText(40),
  addressLine: requiredText(500),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  regionName: nullableText(200),
  administrativeCenterName: nullableText(200),
  edrpou: z
    .string()
    .trim()
    .regex(/^\d{8}$/u)
    .nullable(),
  koatuu: z
    .string()
    .trim()
    .regex(/^\d{5,20}$/u)
    .nullable(),
  contactsTitle: requiredText(255),
  contactsEnabled: z.boolean(),
  hotlineDescription: nullableText(500),
  hotlineContacts: z.array(municipalityHotlineContactSchema).max(20),
  officeHours: z.array(municipalityOfficeHoursSchema).max(50),
  socialLinks: municipalitySocialLinksSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const municipalityProfileRecordSchema = z
  .object(municipalityProfileShape)
  .strict()

export const municipalityProfileSchema = municipalityProfileRecordSchema
  .extend({ chief: municipalityHeadSchema.nullable() })
  .strict()

export const municipalityProfileUpdateSchema = z
  .object({
    name: municipalityProfileShape.name,
    shortName: municipalityProfileShape.shortName,
    description: municipalityProfileShape.description,
    email: municipalityProfileShape.email,
    phone: municipalityProfileShape.phone,
    addressLine: municipalityProfileShape.addressLine,
    latitude: municipalityProfileShape.latitude,
    longitude: municipalityProfileShape.longitude,
    regionName: municipalityProfileShape.regionName,
    administrativeCenterName: municipalityProfileShape.administrativeCenterName,
    edrpou: municipalityProfileShape.edrpou,
    koatuu: municipalityProfileShape.koatuu,
    contactsTitle: municipalityProfileShape.contactsTitle,
    contactsEnabled: municipalityProfileShape.contactsEnabled,
    hotlineDescription: municipalityProfileShape.hotlineDescription,
    hotlineContacts: z.array(municipalityHotlineContactWriteSchema).max(20),
    officeHours: z.array(municipalityOfficeHoursWriteSchema).max(50),
    socialLinks: municipalitySocialLinksSchema,
  })
  .strict()
  .superRefine((value, context) => {
    const relationIds = [...value.hotlineContacts, ...value.officeHours]
      .map(({ id }) => id)
      .filter((id): id is string => Boolean(id))
    if (new Set(relationIds).size !== relationIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['hotlineContacts'],
        message: 'Contact and schedule relation IDs must be unique.',
      })
    }
  })

export const municipalityFeedbackStatusSchema = z.enum(['new', 'processed'])

export const municipalityFeedbackAttachmentSchema = z
  .object({
    id: z.string().uuid(),
    objectId: z.string().uuid(),
    originalName: requiredText(1_024),
    mediaType: requiredText(255),
    sizeBytes: z.number().int().min(1).max(maximumStoredObjectUploadBytes),
    sortOrder: z.number().int().min(0).max(2),
  })
  .strict()

export const municipalityFeedbackSubmitSchema = z
  .object({
    name: requiredText(100),
    email: z.string().trim().toLowerCase().email().max(254),
    subject: requiredText(100),
    message: requiredText(5_000),
    attachmentObjectIds: z.array(z.string().uuid()).max(3),
    personalDataConsent: z.literal(true),
  })
  .strict()
  .refine(
    ({ attachmentObjectIds }) =>
      new Set(attachmentObjectIds).size === attachmentObjectIds.length,
    {
      message: 'A feedback attachment can be included only once.',
      path: ['attachmentObjectIds'],
    },
  )

export const municipalityFeedbackReceiptSchema = z
  .object({
    id: z.string().uuid(),
    submittedAt: timestampSchema,
  })
  .strict()

export const municipalityFeedbackAdminItemSchema = z
  .object({
    id: z.string().uuid(),
    name: requiredText(100),
    subject: requiredText(100),
    status: municipalityFeedbackStatusSchema,
    hasStaffComment: z.boolean(),
    attachmentCount: z.number().int().min(0).max(3),
    submittedAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const municipalityFeedbackAdminDetailSchema = z
  .object({
    id: z.string().uuid(),
    name: requiredText(100),
    email: z.string().email().max(254),
    subject: requiredText(100),
    message: requiredText(5_000),
    status: municipalityFeedbackStatusSchema,
    staffComment: municipalityFeedbackCommentSchema,
    attachments: z.array(municipalityFeedbackAttachmentSchema).max(3),
    submittedAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const municipalityFeedbackAdminUpdateSchema = z
  .object({
    id: z.string().uuid(),
    status: municipalityFeedbackStatusSchema,
    staffComment: municipalityFeedbackCommentSchema,
  })
  .strict()

export const municipalityFeedbackAdminListInputSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    status: municipalityFeedbackStatusSchema.optional(),
    search: z.string().trim().max(200).optional(),
  })
  .strict()

export const municipalityFeedbackAdminListSchema = z
  .object({
    items: z.array(municipalityFeedbackAdminItemSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
    newCount: z.number().int().min(0),
  })
  .strict()

const municipalityFeedbackUploadMediaTypes = new Set([
  'application/pdf',
  'image/jpeg',
])

export const municipalityFeedbackAttachmentUploadSchema = z
  .object({
    file: z
      .file()
      .min(1)
      .max(maximumStoredObjectUploadBytes)
      .superRefine((file, context) => {
        const mediaType = file.type.split(';', 1)[0]?.trim().toLowerCase()
        if (
          !mediaType ||
          !municipalityFeedbackUploadMediaTypes.has(mediaType)
        ) {
          context.addIssue({
            code: 'custom',
            message: 'Feedback accepts JPEG images and PDF documents only.',
          })
        }
      }),
  })
  .strict()

export const municipalityFeedbackDownloadSchema = z
  .object({
    url: z.string().url().max(4_096),
    originalName: requiredText(1_024),
    mediaType: requiredText(255),
    sizeBytes: z.number().int().min(1),
    expiresAt: timestampSchema,
  })
  .strict()

export type MunicipalityHotlineContact = z.infer<
  typeof municipalityHotlineContactSchema
>
export type MunicipalityOfficeHours = z.infer<
  typeof municipalityOfficeHoursSchema
>
export type MunicipalitySocialLinks = z.infer<
  typeof municipalitySocialLinksSchema
>
export type MunicipalityHead = z.infer<typeof municipalityHeadSchema>
export type MunicipalityProfileRecord = z.infer<
  typeof municipalityProfileRecordSchema
>
export type MunicipalityProfile = z.infer<typeof municipalityProfileSchema>
export type MunicipalityProfileUpdate = z.infer<
  typeof municipalityProfileUpdateSchema
>
export type MunicipalityFeedbackStatus = z.infer<
  typeof municipalityFeedbackStatusSchema
>
export type MunicipalityFeedbackSubmit = z.infer<
  typeof municipalityFeedbackSubmitSchema
>
export type MunicipalityFeedbackReceipt = z.infer<
  typeof municipalityFeedbackReceiptSchema
>
export type MunicipalityFeedbackAdminItem = z.infer<
  typeof municipalityFeedbackAdminItemSchema
>
export type MunicipalityFeedbackAdminDetail = z.infer<
  typeof municipalityFeedbackAdminDetailSchema
>
export type MunicipalityFeedbackAdminUpdate = z.infer<
  typeof municipalityFeedbackAdminUpdateSchema
>
export type MunicipalityFeedbackAdminListInput = z.infer<
  typeof municipalityFeedbackAdminListInputSchema
>
export type MunicipalityFeedbackAdminList = z.infer<
  typeof municipalityFeedbackAdminListSchema
>
export type MunicipalityFeedbackAttachment = z.infer<
  typeof municipalityFeedbackAttachmentSchema
>

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: z.string().uuid() }).strict()
const featureNotFoundError = {
  NOT_FOUND: { message: 'Municipality profile was not found.' },
} as const
const administrationErrors = {
  ...featureNotFoundError,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Municipality Profile permission is required.' },
} as const

export const municipalityProfileContract = {
  get: oc
    .errors(featureNotFoundError)
    .input(emptyInputSchema)
    .output(municipalityProfileSchema),
  update: oc
    .errors(administrationErrors)
    .input(municipalityProfileUpdateSchema)
    .output(municipalityProfileSchema),
  feedback: {
    upload: oc
      .errors({
        ...featureNotFoundError,
        UPLOAD_FAILED: { message: 'The attachment could not be uploaded.' },
      })
      .input(municipalityFeedbackAttachmentUploadSchema)
      .output(readyStoredObjectSchema),
    submit: oc
      .errors({
        ...featureNotFoundError,
        CONFLICT: { message: 'A feedback attachment is not available.' },
      })
      .input(municipalityFeedbackSubmitSchema)
      .output(municipalityFeedbackReceiptSchema),
    admin: {
      list: oc
        .errors(administrationErrors)
        .input(municipalityFeedbackAdminListInputSchema)
        .output(municipalityFeedbackAdminListSchema),
      get: oc
        .errors(administrationErrors)
        .input(identifierInputSchema)
        .output(municipalityFeedbackAdminDetailSchema),
      update: oc
        .errors(administrationErrors)
        .input(municipalityFeedbackAdminUpdateSchema)
        .output(municipalityFeedbackAdminDetailSchema),
      download: oc
        .errors({
          ...administrationErrors,
          SERVICE_UNAVAILABLE: {
            message: 'The feedback attachment is temporarily unavailable.',
          },
        })
        .input(identifierInputSchema)
        .output(municipalityFeedbackDownloadSchema),
    },
  },
}
