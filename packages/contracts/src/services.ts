import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { communityStructureUnitReferenceSchema } from './community-structure'
import { documentReferenceSchema, documentTagSchema } from './documents'
import {
  enterpriseReferenceSchema,
  enterpriseSummarySchema,
} from './enterprises-registry'
import { newsArticleCardSchema, newsTagSchema } from './news'
import { emptyTiptapDocument, tiptapDocumentSchema } from './rich-text'

export { emptyTiptapDocument as emptyServicesDocument }

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

const isSafeExternalUrl = (value: string): boolean => {
  if (!/^https?:\/\/[^/\\]/iu.test(value)) {
    return false
  }
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return false
  }
  return (
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    parsed.hostname.length > 0 &&
    parsed.username.length === 0 &&
    parsed.password.length === 0
  )
}

const addDuplicateIssue = (
  values: readonly string[],
  path: readonly PropertyKey[],
  message: string,
  context: z.RefinementCtx,
): void => {
  if (new Set(values).size !== values.length) {
    context.addIssue({
      code: 'custom',
      message,
      path: [...path],
    })
  }
}

export const servicesExternalUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2_048)
  .refine(isSafeExternalUrl, {
    message:
      'URL must be an absolute HTTP(S) address without embedded credentials.',
  })

export const servicesSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(300)
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u)

export const servicesLifecycleStateSchema = z.enum([
  'draft',
  'published',
  'archived',
])

export const citizenServiceKindSchema = z.enum(['internal', 'external'])

export const serviceCatalogIconSchema = z.number().int().min(1).max(15)

export const serviceResponsibleWriteSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('community-structure-unit'),
      id: identifierSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('enterprise'),
      id: identifierSchema,
    })
    .strict(),
])

export const serviceResponsibleSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('community-structure-unit'),
      unit: communityStructureUnitReferenceSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('enterprise'),
      enterprise: enterpriseReferenceSchema,
    })
    .strict(),
])

export const serviceCatalogSettingsWriteSchema = z
  .object({
    about: tiptapDocumentSchema,
  })
  .strict()

export const serviceCatalogSettingsSchema = z
  .object({
    about: tiptapDocumentSchema,
    aboutHtml: z.string().max(1_000_000),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const serviceSectionWriteSchema = z
  .object({
    slug: servicesSlugSchema,
    title: z.string().trim().min(1).max(300),
    welcome: tiptapDocumentSchema,
    iconKey: serviceCatalogIconSchema.nullable(),
    sortOrder: z.number().int().min(0).max(1_000_000),
    parentId: identifierSchema.nullable(),
    responsible: serviceResponsibleWriteSchema.nullable(),
    newsTagId: identifierSchema.nullable(),
    documentTagId: identifierSchema.nullable(),
  })
  .strict()

export const serviceOwnedLinkWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    title: z.string().trim().min(1).max(300),
    url: servicesExternalUrlSchema,
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const serviceRateWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    title: z.string().trim().min(1).max(300),
    unit: z.string().trim().min(1).max(100),
    rateText: z.string().trim().min(1).max(300),
    note: nullableText(500),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const serviceTemplateWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    objectId: identifierSchema,
    title: nullableText(300),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const citizenServiceWriteSchema = z
  .object({
    kind: citizenServiceKindSchema,
    sectionId: identifierSchema,
    slug: servicesSlugSchema.nullable(),
    externalUrl: servicesExternalUrlSchema.nullable(),
    title: z.string().trim().min(1).max(150),
    sortOrder: z.number().int().min(0).max(1_000_000),
    body: tiptapDocumentSchema,
    instructions: tiptapDocumentSchema,
    serviceTerm: nullableText(300),
    refusal: tiptapDocumentSchema,
    resultText: nullableText(300),
    mapUrl: servicesExternalUrlSchema.nullable(),
    onlineLinks: z.array(serviceOwnedLinkWriteSchema).max(24),
    regulatoryLinks: z.array(serviceOwnedLinkWriteSchema).max(100),
    rates: z.array(serviceRateWriteSchema).max(100),
    providerIds: z.array(identifierSchema).max(100),
    relatedDocumentIds: z.array(identifierSchema).max(100),
    rateRegulationDocumentIds: z.array(identifierSchema).max(100),
    templates: z.array(serviceTemplateWriteSchema).max(24),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.kind === 'internal' && value.slug === null) {
      context.addIssue({
        code: 'custom',
        message: 'An internal service requires a slug.',
        path: ['slug'],
      })
    }
    if (value.kind === 'external' && value.externalUrl === null) {
      context.addIssue({
        code: 'custom',
        message: 'An external service requires a destination URL.',
        path: ['externalUrl'],
      })
    }

    addDuplicateIssue(
      value.onlineLinks
        .map((item) => item.id)
        .filter((id): id is string => id !== undefined),
      ['onlineLinks'],
      'Online link IDs must be unique.',
      context,
    )
    addDuplicateIssue(
      value.regulatoryLinks
        .map((item) => item.id)
        .filter((id): id is string => id !== undefined),
      ['regulatoryLinks'],
      'Regulatory link IDs must be unique.',
      context,
    )
    addDuplicateIssue(
      value.rates
        .map((item) => item.id)
        .filter((id): id is string => id !== undefined),
      ['rates'],
      'Rate IDs must be unique.',
      context,
    )
    addDuplicateIssue(
      value.templates
        .map((item) => item.id)
        .filter((id): id is string => id !== undefined),
      ['templates'],
      'Template relation IDs must be unique.',
      context,
    )
    addDuplicateIssue(
      value.templates.map((item) => item.objectId),
      ['templates'],
      'Template object IDs must be unique.',
      context,
    )
    addDuplicateIssue(
      value.providerIds,
      ['providerIds'],
      'Provider IDs must be unique.',
      context,
    )
    addDuplicateIssue(
      value.relatedDocumentIds,
      ['relatedDocumentIds'],
      'Related Document IDs must be unique.',
      context,
    )
    addDuplicateIssue(
      value.rateRegulationDocumentIds,
      ['rateRegulationDocumentIds'],
      'Rate-regulation Document IDs must be unique.',
      context,
    )
  })

export const serviceSectionSummarySchema = z
  .object({
    id: identifierSchema,
    state: servicesLifecycleStateSchema,
    slug: servicesSlugSchema,
    title: z.string().trim().min(1).max(300),
    iconKey: serviceCatalogIconSchema.nullable(),
    sortOrder: z.number().int().min(0),
    parentId: identifierSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

export const serviceSectionPresentationSchema = z
  .object({
    id: identifierSchema,
    slug: servicesSlugSchema,
    title: z.string().trim().min(1).max(300),
    iconKey: serviceCatalogIconSchema,
    sortOrder: z.number().int().min(0),
    publicPath: z.string().startsWith('/services/').max(700),
  })
  .strict()

export const publicCitizenServiceSummarySchema = z.discriminatedUnion('kind', [
  z
    .object({
      id: identifierSchema,
      kind: z.literal('internal'),
      title: z.string().trim().min(1).max(150),
      sortOrder: z.number().int().min(0),
      slug: servicesSlugSchema,
      publicPath: z.string().startsWith('/services/').max(700),
    })
    .strict(),
  z
    .object({
      id: identifierSchema,
      kind: z.literal('external'),
      title: z.string().trim().min(1).max(150),
      sortOrder: z.number().int().min(0),
      externalUrl: servicesExternalUrlSchema,
    })
    .strict(),
])

export const serviceCatalogSubsectionSchema = z
  .object({
    section: serviceSectionPresentationSchema,
    services: z.array(publicCitizenServiceSummarySchema).max(100),
  })
  .strict()

export const serviceCatalogRootSchema = z
  .object({
    section: serviceSectionPresentationSchema,
    services: z.array(publicCitizenServiceSummarySchema).max(100),
    children: z.array(serviceCatalogSubsectionSchema).max(100),
  })
  .strict()

export const servicesCatalogSchema = z
  .object({
    aboutHtml: z.string().max(1_000_000),
    sections: z.array(serviceCatalogRootSchema).max(100),
  })
  .strict()

export const servicesPublicSectionSchema = z
  .object({
    section: serviceSectionPresentationSchema.extend({
      welcomeHtml: z.string().max(1_000_000),
    }),
    root: serviceSectionPresentationSchema,
    services: z.array(publicCitizenServiceSummarySchema).max(100),
    children: z.array(serviceCatalogSubsectionSchema).max(100),
    responsible: serviceResponsibleSchema.nullable(),
    relatedNews: z.array(newsArticleCardSchema).max(20),
    relatedDocuments: z.array(documentReferenceSchema).max(20),
  })
  .strict()

export const serviceOwnedLinkSchema = serviceOwnedLinkWriteSchema
  .extend({
    id: identifierSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const serviceRateSchema = serviceRateWriteSchema
  .extend({
    id: identifierSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const serviceStoredObjectStateSchema = z.enum([
  'pending',
  'ready',
  'retired',
  'deleted',
])

export const serviceStoredObjectSchema = z
  .object({
    id: identifierSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().min(0),
    state: serviceStoredObjectStateSchema,
  })
  .strict()

export const serviceTemplateSchema = z
  .object({
    id: identifierSchema,
    objectId: identifierSchema,
    title: nullableText(300),
    sortOrder: z.number().int().min(0),
    object: serviceStoredObjectSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const serviceProviderSchema = z
  .object({
    enterprise: enterpriseSummarySchema,
    sortOrder: z.number().int().min(0),
  })
  .strict()

export const servicesPublicDetailSchema = z
  .object({
    id: identifierSchema,
    kind: z.literal('internal'),
    slug: servicesSlugSchema,
    title: z.string().trim().min(1).max(150),
    publicPath: z.string().startsWith('/services/').max(700),
    section: serviceSectionPresentationSchema,
    root: serviceSectionPresentationSchema,
    bodyHtml: z.string().max(1_000_000),
    instructionsHtml: z.string().max(1_000_000),
    serviceTerm: nullableText(300),
    refusalHtml: z.string().max(1_000_000),
    resultText: nullableText(300),
    mapUrl: servicesExternalUrlSchema.nullable(),
    onlineLinks: z.array(serviceOwnedLinkSchema).max(24),
    regulatoryLinks: z.array(serviceOwnedLinkSchema).max(100),
    rates: z.array(serviceRateSchema).max(100),
    ratesUpdatedAt: timestampSchema.nullable(),
    providers: z.array(serviceProviderSchema).max(100),
    relatedDocuments: z.array(documentReferenceSchema).max(100),
    rateRegulationDocuments: z.array(documentReferenceSchema).max(100),
    templates: z.array(serviceTemplateSchema).max(24),
    updatedAt: timestampSchema,
  })
  .strict()

export const serviceSectionAdminDetailSchema = serviceSectionSummarySchema
  .extend({
    welcome: tiptapDocumentSchema,
    welcomeHtml: z.string().max(1_000_000),
    responsible: serviceResponsibleWriteSchema.nullable(),
    newsTagId: identifierSchema.nullable(),
    documentTagId: identifierSchema.nullable(),
  })
  .strict()

export const citizenServiceAdminItemSchema = z
  .object({
    id: identifierSchema,
    state: servicesLifecycleStateSchema,
    kind: citizenServiceKindSchema,
    section: serviceSectionSummarySchema,
    slug: servicesSlugSchema.nullable(),
    externalUrl: servicesExternalUrlSchema.nullable(),
    title: z.string().trim().min(1).max(150),
    sortOrder: z.number().int().min(0),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

export const citizenServiceAdminDetailSchema =
  citizenServiceAdminItemSchema.extend({
    body: tiptapDocumentSchema,
    bodyHtml: z.string().max(1_000_000),
    instructions: tiptapDocumentSchema,
    instructionsHtml: z.string().max(1_000_000),
    serviceTerm: nullableText(300),
    refusal: tiptapDocumentSchema,
    refusalHtml: z.string().max(1_000_000),
    resultText: nullableText(300),
    mapUrl: servicesExternalUrlSchema.nullable(),
    onlineLinks: z.array(serviceOwnedLinkSchema).max(24),
    regulatoryLinks: z.array(serviceOwnedLinkSchema).max(100),
    rates: z.array(serviceRateSchema).max(100),
    ratesUpdatedAt: timestampSchema.nullable(),
    providerIds: z.array(identifierSchema).max(100),
    relatedDocumentIds: z.array(identifierSchema).max(100),
    rateRegulationDocumentIds: z.array(identifierSchema).max(100),
    templates: z.array(serviceTemplateSchema).max(24),
  })

export const serviceSectionAdminListInputSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).max(300).optional(),
    state: servicesLifecycleStateSchema.optional(),
    parentId: identifierSchema.nullable().optional(),
  })
  .strict()

export const citizenServiceAdminListInputSchema = z
  .object({
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).max(300).optional(),
    state: servicesLifecycleStateSchema.optional(),
    kind: citizenServiceKindSchema.optional(),
    sectionId: identifierSchema.optional(),
  })
  .strict()

export const serviceSectionAdminListSchema = z
  .object({
    items: z.array(serviceSectionSummarySchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

export const citizenServiceAdminListSchema = z
  .object({
    items: z.array(citizenServiceAdminItemSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

export const servicesAdminReferencesSchema = z
  .object({
    dependencies: z
      .object({
        communityStructureEnabled: z.boolean(),
        enterprisesRegistryEnabled: z.boolean(),
        newsEnabled: z.boolean(),
        documentsEnabled: z.boolean(),
      })
      .strict(),
    rootSections: z.array(serviceSectionSummarySchema),
    communityStructureUnits: z.array(communityStructureUnitReferenceSchema),
    enterprises: z.array(enterpriseReferenceSchema),
    newsTags: z.array(newsTagSchema),
    documentTags: z.array(documentTagSchema),
    documents: z.array(documentReferenceSchema),
  })
  .strict()

export const serviceTemplateDownloadSchema = z
  .object({
    url: z.string().url().max(4_096),
    filename: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    expiresAt: timestampSchema,
  })
  .strict()

export type ServicesLifecycleState = z.infer<
  typeof servicesLifecycleStateSchema
>
export type CitizenServiceKind = z.infer<typeof citizenServiceKindSchema>
export type ServiceResponsibleWrite = z.infer<
  typeof serviceResponsibleWriteSchema
>
export type ServiceResponsible = z.infer<typeof serviceResponsibleSchema>
export type ServiceCatalogSettingsWrite = z.infer<
  typeof serviceCatalogSettingsWriteSchema
>
export type ServiceCatalogSettings = z.infer<
  typeof serviceCatalogSettingsSchema
>
export type ServiceSectionWrite = z.infer<typeof serviceSectionWriteSchema>
export type ServiceOwnedLinkWrite = z.infer<typeof serviceOwnedLinkWriteSchema>
export type ServiceRateWrite = z.infer<typeof serviceRateWriteSchema>
export type ServiceTemplateWrite = z.infer<typeof serviceTemplateWriteSchema>
export type CitizenServiceWrite = z.infer<typeof citizenServiceWriteSchema>
export type ServiceSectionSummary = z.infer<typeof serviceSectionSummarySchema>
export type ServiceSectionPresentation = z.infer<
  typeof serviceSectionPresentationSchema
>
export type PublicCitizenServiceSummary = z.infer<
  typeof publicCitizenServiceSummarySchema
>
export type ServiceCatalogSubsection = z.infer<
  typeof serviceCatalogSubsectionSchema
>
export type ServiceCatalogRoot = z.infer<typeof serviceCatalogRootSchema>
export type ServicesCatalog = z.infer<typeof servicesCatalogSchema>
export type ServicesPublicSection = z.infer<typeof servicesPublicSectionSchema>
export type ServiceOwnedLink = z.infer<typeof serviceOwnedLinkSchema>
export type ServiceRate = z.infer<typeof serviceRateSchema>
export type ServiceStoredObjectState = z.infer<
  typeof serviceStoredObjectStateSchema
>
export type ServiceStoredObject = z.infer<typeof serviceStoredObjectSchema>
export type ServiceTemplate = z.infer<typeof serviceTemplateSchema>
export type ServiceProvider = z.infer<typeof serviceProviderSchema>
export type ServicesPublicDetail = z.infer<typeof servicesPublicDetailSchema>
export type ServiceSectionAdminDetail = z.infer<
  typeof serviceSectionAdminDetailSchema
>
export type CitizenServiceAdminItem = z.infer<
  typeof citizenServiceAdminItemSchema
>
export type CitizenServiceAdminDetail = z.infer<
  typeof citizenServiceAdminDetailSchema
>
export type ServiceSectionAdminListInput = z.infer<
  typeof serviceSectionAdminListInputSchema
>
export type CitizenServiceAdminListInput = z.infer<
  typeof citizenServiceAdminListInputSchema
>
export type ServiceSectionAdminList = z.infer<
  typeof serviceSectionAdminListSchema
>
export type CitizenServiceAdminList = z.infer<
  typeof citizenServiceAdminListSchema
>
export type ServicesAdminReferences = z.infer<
  typeof servicesAdminReferencesSchema
>
export type ServiceTemplateDownload = z.infer<
  typeof serviceTemplateDownloadSchema
>

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: identifierSchema }).strict()
const sectionSlugInputSchema = z.object({ slug: servicesSlugSchema }).strict()
const servicePathInputSchema = z
  .object({
    sectionSlug: servicesSlugSchema,
    serviceSlug: servicesSlugSchema,
  })
  .strict()
const serviceTemplateDownloadInputSchema = z
  .object({ relationId: identifierSchema })
  .strict()
const sectionUpdateInputSchema = z
  .object({
    id: identifierSchema,
    data: serviceSectionWriteSchema,
  })
  .strict()
const serviceUpdateInputSchema = z
  .object({
    id: identifierSchema,
    data: citizenServiceWriteSchema,
  })
  .strict()

const publicCatalogErrors = {
  NOT_FOUND: { message: 'Services is disabled or unavailable.' },
} as const
const publicItemErrors = {
  NOT_FOUND: { message: 'The requested service content was not found.' },
} as const
const publicDownloadErrors = {
  ...publicItemErrors,
  SERVICE_UNAVAILABLE: {
    message: 'The requested service file is temporarily unavailable.',
  },
} as const
const adminReadErrors = {
  NOT_FOUND: { message: 'Services is disabled or unavailable.' },
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Services permission is required.' },
} as const
const writeErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'The Services record or reference was not found.' },
  CONFLICT: { message: 'The Services record conflicts with current state.' },
} as const

export const servicesContract = {
  catalog: oc
    .errors(publicCatalogErrors)
    .input(emptyInputSchema)
    .output(servicesCatalogSchema),
  section: oc
    .errors(publicItemErrors)
    .input(sectionSlugInputSchema)
    .output(servicesPublicSectionSchema),
  get: oc
    .errors(publicItemErrors)
    .input(servicePathInputSchema)
    .output(servicesPublicDetailSchema),
  media: {
    download: oc
      .errors(publicDownloadErrors)
      .input(serviceTemplateDownloadInputSchema)
      .output(serviceTemplateDownloadSchema),
  },
  admin: {
    settings: {
      get: oc
        .errors(adminReadErrors)
        .input(emptyInputSchema)
        .output(serviceCatalogSettingsSchema),
      update: oc
        .errors(writeErrors)
        .input(serviceCatalogSettingsWriteSchema)
        .output(serviceCatalogSettingsSchema),
    },
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(servicesAdminReferencesSchema),
    sections: {
      list: oc
        .errors(adminReadErrors)
        .input(serviceSectionAdminListInputSchema)
        .output(serviceSectionAdminListSchema),
      get: oc
        .errors({
          ...adminReadErrors,
          NOT_FOUND: { message: 'The Services section was not found.' },
        })
        .input(identifierInputSchema)
        .output(serviceSectionAdminDetailSchema),
      create: oc
        .errors(writeErrors)
        .input(serviceSectionWriteSchema)
        .output(serviceSectionAdminDetailSchema),
      update: oc
        .errors(writeErrors)
        .input(sectionUpdateInputSchema)
        .output(serviceSectionAdminDetailSchema),
      publish: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(serviceSectionAdminDetailSchema),
      unpublish: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(serviceSectionAdminDetailSchema),
      archive: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(serviceSectionAdminDetailSchema),
      restore: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(serviceSectionAdminDetailSchema),
      remove: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(identifierInputSchema),
    },
    items: {
      list: oc
        .errors(adminReadErrors)
        .input(citizenServiceAdminListInputSchema)
        .output(citizenServiceAdminListSchema),
      get: oc
        .errors({
          ...adminReadErrors,
          NOT_FOUND: { message: 'The citizen service was not found.' },
        })
        .input(identifierInputSchema)
        .output(citizenServiceAdminDetailSchema),
      create: oc
        .errors(writeErrors)
        .input(citizenServiceWriteSchema)
        .output(citizenServiceAdminDetailSchema),
      update: oc
        .errors(writeErrors)
        .input(serviceUpdateInputSchema)
        .output(citizenServiceAdminDetailSchema),
      publish: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(citizenServiceAdminDetailSchema),
      unpublish: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(citizenServiceAdminDetailSchema),
      archive: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(citizenServiceAdminDetailSchema),
      restore: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(citizenServiceAdminDetailSchema),
      remove: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(identifierInputSchema),
    },
  },
}

export type ServicesContractClient = ContractRouterClient<
  typeof servicesContract
>
