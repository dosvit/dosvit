import { z } from 'zod'

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const featureKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u
const idempotencyKeyPattern = /^[A-Za-z0-9][A-Za-z0-9:._-]*$/u
const rebuildGenerationPattern = /^[a-z0-9][a-z0-9_-]{7,31}$/u

export const municipalityIdSchema = z
  .string()
  .regex(uuidPattern, 'municipalityId must be a lowercase RFC 9562 UUID')

export const jobIdempotencyKeySchema = z
  .string()
  .min(1)
  .max(96)
  .regex(idempotencyKeyPattern)

export const staticPageSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const staticPagesSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const newsSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const newsSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const calendarSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const calendarSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const documentsSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const documentsSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const documentsBulkRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    runId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const servicesSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const servicesSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const broadcastsSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const broadcastsSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const appealsSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const appealsSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const petitionsSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const petitionsSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const jobsSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const jobsSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const investmentProjectsSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const investmentProjectsSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const surveySearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const surveySearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const enterprisesRegistrySearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const enterprisesRegistrySearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const publicDiscussionsSearchProjectionRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    kind: z.enum(['act', 'consultation']),
    recordId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const publicDiscussionsSearchRebuildRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    generation: z.string().regex(rebuildGenerationPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const municipalityFeatureChangedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    featureKey: z.string().min(1).max(64).regex(featureKeyPattern),
    enabled: z.boolean(),
    occurredAt: z.string().datetime({ offset: true }),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const notificationDeliveryRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    requestId: z.string().regex(uuidPattern),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const prozorroTendersSyncRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    idempotencyKey: jobIdempotencyKeySchema,
    lookbackHours: z
      .number()
      .int()
      .min(1)
      .max(24 * 365)
      .optional(),
  })
  .strict()

export const eDataSpendingSyncRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    sourceKind: z.enum(['transaction', 'contract']),
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export const openBudgetSyncRequestedDataSchema = z
  .object({
    municipalityId: municipalityIdSchema,
    idempotencyKey: jobIdempotencyKeySchema,
  })
  .strict()

export type StaticPageSearchProjectionRequestedData = z.infer<
  typeof staticPageSearchProjectionRequestedDataSchema
>
export type StaticPagesSearchRebuildRequestedData = z.infer<
  typeof staticPagesSearchRebuildRequestedDataSchema
>
export type NewsSearchProjectionRequestedData = z.infer<
  typeof newsSearchProjectionRequestedDataSchema
>
export type NewsSearchRebuildRequestedData = z.infer<
  typeof newsSearchRebuildRequestedDataSchema
>
export type CalendarSearchProjectionRequestedData = z.infer<
  typeof calendarSearchProjectionRequestedDataSchema
>
export type CalendarSearchRebuildRequestedData = z.infer<
  typeof calendarSearchRebuildRequestedDataSchema
>
export type DocumentsSearchProjectionRequestedData = z.infer<
  typeof documentsSearchProjectionRequestedDataSchema
>
export type DocumentsSearchRebuildRequestedData = z.infer<
  typeof documentsSearchRebuildRequestedDataSchema
>
export type DocumentsBulkRequestedData = z.infer<
  typeof documentsBulkRequestedDataSchema
>
export type ServicesSearchProjectionRequestedData = z.infer<
  typeof servicesSearchProjectionRequestedDataSchema
>
export type ServicesSearchRebuildRequestedData = z.infer<
  typeof servicesSearchRebuildRequestedDataSchema
>
export type BroadcastsSearchProjectionRequestedData = z.infer<
  typeof broadcastsSearchProjectionRequestedDataSchema
>
export type BroadcastsSearchRebuildRequestedData = z.infer<
  typeof broadcastsSearchRebuildRequestedDataSchema
>
export type AppealsSearchProjectionRequestedData = z.infer<
  typeof appealsSearchProjectionRequestedDataSchema
>
export type AppealsSearchRebuildRequestedData = z.infer<
  typeof appealsSearchRebuildRequestedDataSchema
>
export type PetitionsSearchProjectionRequestedData = z.infer<
  typeof petitionsSearchProjectionRequestedDataSchema
>
export type PetitionsSearchRebuildRequestedData = z.infer<
  typeof petitionsSearchRebuildRequestedDataSchema
>
export type JobsSearchProjectionRequestedData = z.infer<
  typeof jobsSearchProjectionRequestedDataSchema
>
export type JobsSearchRebuildRequestedData = z.infer<
  typeof jobsSearchRebuildRequestedDataSchema
>
export type InvestmentProjectsSearchProjectionRequestedData = z.infer<
  typeof investmentProjectsSearchProjectionRequestedDataSchema
>
export type InvestmentProjectsSearchRebuildRequestedData = z.infer<
  typeof investmentProjectsSearchRebuildRequestedDataSchema
>
export type SurveySearchProjectionRequestedData = z.infer<
  typeof surveySearchProjectionRequestedDataSchema
>
export type SurveySearchRebuildRequestedData = z.infer<
  typeof surveySearchRebuildRequestedDataSchema
>
export type EnterprisesRegistrySearchProjectionRequestedData = z.infer<
  typeof enterprisesRegistrySearchProjectionRequestedDataSchema
>
export type EnterprisesRegistrySearchRebuildRequestedData = z.infer<
  typeof enterprisesRegistrySearchRebuildRequestedDataSchema
>
export type PublicDiscussionsSearchProjectionRequestedData = z.infer<
  typeof publicDiscussionsSearchProjectionRequestedDataSchema
>
export type PublicDiscussionsSearchRebuildRequestedData = z.infer<
  typeof publicDiscussionsSearchRebuildRequestedDataSchema
>
export type MunicipalityFeatureChangedData = z.infer<
  typeof municipalityFeatureChangedDataSchema
>
export type NotificationDeliveryRequestedData = z.infer<
  typeof notificationDeliveryRequestedDataSchema
>
export type ProzorroTendersSyncRequestedData = z.infer<
  typeof prozorroTendersSyncRequestedDataSchema
>
export type EDataSpendingSyncRequestedData = z.infer<
  typeof eDataSpendingSyncRequestedDataSchema
>
export type OpenBudgetSyncRequestedData = z.infer<
  typeof openBudgetSyncRequestedDataSchema
>

export const jobEventNames = {
  appealsSearchProjectionRequested:
    'dosvit/appeals.search-projection.requested',
  appealsSearchRebuildRequested: 'dosvit/appeals.search-rebuild.requested',
  petitionsSearchProjectionRequested:
    'dosvit/petitions.search-projection.requested',
  petitionsSearchRebuildRequested: 'dosvit/petitions.search-rebuild.requested',
  jobsSearchProjectionRequested: 'dosvit/jobs.search-projection.requested',
  jobsSearchRebuildRequested: 'dosvit/jobs.search-rebuild.requested',
  investmentProjectsSearchProjectionRequested:
    'dosvit/invest-projects.search-projection.requested',
  investmentProjectsSearchRebuildRequested:
    'dosvit/invest-projects.search-rebuild.requested',
  surveySearchProjectionRequested: 'dosvit/survey.search-projection.requested',
  surveySearchRebuildRequested: 'dosvit/survey.search-rebuild.requested',
  enterprisesRegistrySearchProjectionRequested:
    'dosvit/enterprises-registry.search-projection.requested',
  enterprisesRegistrySearchRebuildRequested:
    'dosvit/enterprises-registry.search-rebuild.requested',
  publicDiscussionsSearchProjectionRequested:
    'dosvit/public-discussions.search-projection.requested',
  publicDiscussionsSearchRebuildRequested:
    'dosvit/public-discussions.search-rebuild.requested',
  broadcastsSearchProjectionRequested:
    'dosvit/broadcasts.search-projection.requested',
  broadcastsSearchRebuildRequested:
    'dosvit/broadcasts.search-rebuild.requested',
  calendarSearchProjectionRequested:
    'dosvit/calendar.search-projection.requested',
  calendarSearchRebuildRequested: 'dosvit/calendar.search-rebuild.requested',
  documentsSearchProjectionRequested:
    'dosvit/documents.search-projection.requested',
  documentsSearchRebuildRequested: 'dosvit/documents.search-rebuild.requested',
  documentsBulkRequested: 'dosvit/documents.bulk.requested',
  servicesSearchProjectionRequested:
    'dosvit/services.search-projection.requested',
  servicesSearchRebuildRequested: 'dosvit/services.search-rebuild.requested',
  municipalityFeatureChanged: 'dosvit/municipality.feature-changed',
  newsSearchProjectionRequested: 'dosvit/news.search-projection.requested',
  newsSearchRebuildRequested: 'dosvit/news.search-rebuild.requested',
  notificationDeliveryRequested: 'dosvit/notification.delivery-requested',
  prozorroTendersSyncRequested: 'dosvit/prozorro-tenders.sync-requested',
  eDataSpendingSyncRequested: 'dosvit/e-data-spending.sync-requested',
  openBudgetSyncRequested: 'dosvit/open-budget.sync-requested',
  staticPageSearchProjectionRequested:
    'dosvit/static-pages.search-projection.requested',
  staticPagesSearchRebuildRequested:
    'dosvit/static-pages.search-rebuild.requested',
} as const

export type JobEvent<Data, Name extends string> = {
  readonly id: string
  readonly name: Name
  readonly data: Data
}

const createEvent = <
  Data extends {
    readonly idempotencyKey: string
    readonly municipalityId: string
  },
  Name extends string,
>(
  name: Name,
  idPrefix: string,
  schema: z.ZodType<Data>,
  input: Data,
): JobEvent<Data, Name> => {
  const data = schema.parse(input)
  return {
    id: `${idPrefix}:${data.municipalityId}:${data.idempotencyKey}`,
    name,
    data,
  }
}

export const createStaticPageSearchProjectionRequestedEvent = (
  input: StaticPageSearchProjectionRequestedData,
): JobEvent<
  StaticPageSearchProjectionRequestedData,
  typeof jobEventNames.staticPageSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.staticPageSearchProjectionRequested,
    'sp-project',
    staticPageSearchProjectionRequestedDataSchema,
    input,
  )

export const createStaticPagesSearchRebuildRequestedEvent = (
  input: StaticPagesSearchRebuildRequestedData,
): JobEvent<
  StaticPagesSearchRebuildRequestedData,
  typeof jobEventNames.staticPagesSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.staticPagesSearchRebuildRequested,
    'sp-rebuild',
    staticPagesSearchRebuildRequestedDataSchema,
    input,
  )

export const createNewsSearchProjectionRequestedEvent = (
  input: NewsSearchProjectionRequestedData,
): JobEvent<
  NewsSearchProjectionRequestedData,
  typeof jobEventNames.newsSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.newsSearchProjectionRequested,
    'news-project',
    newsSearchProjectionRequestedDataSchema,
    input,
  )

export const createNewsSearchRebuildRequestedEvent = (
  input: NewsSearchRebuildRequestedData,
): JobEvent<
  NewsSearchRebuildRequestedData,
  typeof jobEventNames.newsSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.newsSearchRebuildRequested,
    'news-rebuild',
    newsSearchRebuildRequestedDataSchema,
    input,
  )

export const createCalendarSearchProjectionRequestedEvent = (
  input: CalendarSearchProjectionRequestedData,
): JobEvent<
  CalendarSearchProjectionRequestedData,
  typeof jobEventNames.calendarSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.calendarSearchProjectionRequested,
    'calendar-project',
    calendarSearchProjectionRequestedDataSchema,
    input,
  )

export const createCalendarSearchRebuildRequestedEvent = (
  input: CalendarSearchRebuildRequestedData,
): JobEvent<
  CalendarSearchRebuildRequestedData,
  typeof jobEventNames.calendarSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.calendarSearchRebuildRequested,
    'calendar-rebuild',
    calendarSearchRebuildRequestedDataSchema,
    input,
  )

export const createDocumentsSearchProjectionRequestedEvent = (
  input: DocumentsSearchProjectionRequestedData,
): JobEvent<
  DocumentsSearchProjectionRequestedData,
  typeof jobEventNames.documentsSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.documentsSearchProjectionRequested,
    'documents-project',
    documentsSearchProjectionRequestedDataSchema,
    input,
  )

export const createDocumentsSearchRebuildRequestedEvent = (
  input: DocumentsSearchRebuildRequestedData,
): JobEvent<
  DocumentsSearchRebuildRequestedData,
  typeof jobEventNames.documentsSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.documentsSearchRebuildRequested,
    'documents-rebuild',
    documentsSearchRebuildRequestedDataSchema,
    input,
  )

export const createDocumentsBulkRequestedEvent = (
  input: DocumentsBulkRequestedData,
): JobEvent<
  DocumentsBulkRequestedData,
  typeof jobEventNames.documentsBulkRequested
> =>
  createEvent(
    jobEventNames.documentsBulkRequested,
    'documents-bulk',
    documentsBulkRequestedDataSchema,
    input,
  )

export const createServicesSearchProjectionRequestedEvent = (
  input: ServicesSearchProjectionRequestedData,
): JobEvent<
  ServicesSearchProjectionRequestedData,
  typeof jobEventNames.servicesSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.servicesSearchProjectionRequested,
    'services-project',
    servicesSearchProjectionRequestedDataSchema,
    input,
  )

export const createServicesSearchRebuildRequestedEvent = (
  input: ServicesSearchRebuildRequestedData,
): JobEvent<
  ServicesSearchRebuildRequestedData,
  typeof jobEventNames.servicesSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.servicesSearchRebuildRequested,
    'services-rebuild',
    servicesSearchRebuildRequestedDataSchema,
    input,
  )

export const createBroadcastsSearchProjectionRequestedEvent = (
  input: BroadcastsSearchProjectionRequestedData,
): JobEvent<
  BroadcastsSearchProjectionRequestedData,
  typeof jobEventNames.broadcastsSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.broadcastsSearchProjectionRequested,
    'broadcasts-project',
    broadcastsSearchProjectionRequestedDataSchema,
    input,
  )

export const createBroadcastsSearchRebuildRequestedEvent = (
  input: BroadcastsSearchRebuildRequestedData,
): JobEvent<
  BroadcastsSearchRebuildRequestedData,
  typeof jobEventNames.broadcastsSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.broadcastsSearchRebuildRequested,
    'broadcasts-rebuild',
    broadcastsSearchRebuildRequestedDataSchema,
    input,
  )

export const createAppealsSearchProjectionRequestedEvent = (
  input: AppealsSearchProjectionRequestedData,
): JobEvent<
  AppealsSearchProjectionRequestedData,
  typeof jobEventNames.appealsSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.appealsSearchProjectionRequested,
    'appeals-project',
    appealsSearchProjectionRequestedDataSchema,
    input,
  )

export const createAppealsSearchRebuildRequestedEvent = (
  input: AppealsSearchRebuildRequestedData,
): JobEvent<
  AppealsSearchRebuildRequestedData,
  typeof jobEventNames.appealsSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.appealsSearchRebuildRequested,
    'appeals-rebuild',
    appealsSearchRebuildRequestedDataSchema,
    input,
  )

export const createPetitionsSearchProjectionRequestedEvent = (
  input: PetitionsSearchProjectionRequestedData,
): JobEvent<
  PetitionsSearchProjectionRequestedData,
  typeof jobEventNames.petitionsSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.petitionsSearchProjectionRequested,
    'petitions-project',
    petitionsSearchProjectionRequestedDataSchema,
    input,
  )

export const createPetitionsSearchRebuildRequestedEvent = (
  input: PetitionsSearchRebuildRequestedData,
): JobEvent<
  PetitionsSearchRebuildRequestedData,
  typeof jobEventNames.petitionsSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.petitionsSearchRebuildRequested,
    'petitions-rebuild',
    petitionsSearchRebuildRequestedDataSchema,
    input,
  )

export const createJobsSearchProjectionRequestedEvent = (
  input: JobsSearchProjectionRequestedData,
): JobEvent<
  JobsSearchProjectionRequestedData,
  typeof jobEventNames.jobsSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.jobsSearchProjectionRequested,
    'jobs-project',
    jobsSearchProjectionRequestedDataSchema,
    input,
  )

export const createJobsSearchRebuildRequestedEvent = (
  input: JobsSearchRebuildRequestedData,
): JobEvent<
  JobsSearchRebuildRequestedData,
  typeof jobEventNames.jobsSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.jobsSearchRebuildRequested,
    'jobs-rebuild',
    jobsSearchRebuildRequestedDataSchema,
    input,
  )

export const createInvestmentProjectsSearchProjectionRequestedEvent = (
  input: InvestmentProjectsSearchProjectionRequestedData,
): JobEvent<
  InvestmentProjectsSearchProjectionRequestedData,
  typeof jobEventNames.investmentProjectsSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.investmentProjectsSearchProjectionRequested,
    'invest-projects-project',
    investmentProjectsSearchProjectionRequestedDataSchema,
    input,
  )

export const createInvestmentProjectsSearchRebuildRequestedEvent = (
  input: InvestmentProjectsSearchRebuildRequestedData,
): JobEvent<
  InvestmentProjectsSearchRebuildRequestedData,
  typeof jobEventNames.investmentProjectsSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.investmentProjectsSearchRebuildRequested,
    'invest-projects-rebuild',
    investmentProjectsSearchRebuildRequestedDataSchema,
    input,
  )

export const createSurveySearchProjectionRequestedEvent = (
  input: SurveySearchProjectionRequestedData,
): JobEvent<
  SurveySearchProjectionRequestedData,
  typeof jobEventNames.surveySearchProjectionRequested
> =>
  createEvent(
    jobEventNames.surveySearchProjectionRequested,
    'survey-project',
    surveySearchProjectionRequestedDataSchema,
    input,
  )

export const createSurveySearchRebuildRequestedEvent = (
  input: SurveySearchRebuildRequestedData,
): JobEvent<
  SurveySearchRebuildRequestedData,
  typeof jobEventNames.surveySearchRebuildRequested
> =>
  createEvent(
    jobEventNames.surveySearchRebuildRequested,
    'survey-rebuild',
    surveySearchRebuildRequestedDataSchema,
    input,
  )

export const createEnterprisesRegistrySearchProjectionRequestedEvent = (
  input: EnterprisesRegistrySearchProjectionRequestedData,
): JobEvent<
  EnterprisesRegistrySearchProjectionRequestedData,
  typeof jobEventNames.enterprisesRegistrySearchProjectionRequested
> =>
  createEvent(
    jobEventNames.enterprisesRegistrySearchProjectionRequested,
    'enterprises-registry-project',
    enterprisesRegistrySearchProjectionRequestedDataSchema,
    input,
  )

export const createEnterprisesRegistrySearchRebuildRequestedEvent = (
  input: EnterprisesRegistrySearchRebuildRequestedData,
): JobEvent<
  EnterprisesRegistrySearchRebuildRequestedData,
  typeof jobEventNames.enterprisesRegistrySearchRebuildRequested
> =>
  createEvent(
    jobEventNames.enterprisesRegistrySearchRebuildRequested,
    'enterprises-registry-rebuild',
    enterprisesRegistrySearchRebuildRequestedDataSchema,
    input,
  )

export const createPublicDiscussionsSearchProjectionRequestedEvent = (
  input: PublicDiscussionsSearchProjectionRequestedData,
): JobEvent<
  PublicDiscussionsSearchProjectionRequestedData,
  typeof jobEventNames.publicDiscussionsSearchProjectionRequested
> =>
  createEvent(
    jobEventNames.publicDiscussionsSearchProjectionRequested,
    'public-discussions-project',
    publicDiscussionsSearchProjectionRequestedDataSchema,
    input,
  )

export const createPublicDiscussionsSearchRebuildRequestedEvent = (
  input: PublicDiscussionsSearchRebuildRequestedData,
): JobEvent<
  PublicDiscussionsSearchRebuildRequestedData,
  typeof jobEventNames.publicDiscussionsSearchRebuildRequested
> =>
  createEvent(
    jobEventNames.publicDiscussionsSearchRebuildRequested,
    'public-discussions-rebuild',
    publicDiscussionsSearchRebuildRequestedDataSchema,
    input,
  )

export const createMunicipalityFeatureChangedEvent = (
  input: MunicipalityFeatureChangedData,
): JobEvent<
  MunicipalityFeatureChangedData,
  typeof jobEventNames.municipalityFeatureChanged
> =>
  createEvent(
    jobEventNames.municipalityFeatureChanged,
    'feature-change',
    municipalityFeatureChangedDataSchema,
    input,
  )

export const createNotificationDeliveryRequestedEvent = (
  input: NotificationDeliveryRequestedData,
): JobEvent<
  NotificationDeliveryRequestedData,
  typeof jobEventNames.notificationDeliveryRequested
> =>
  createEvent(
    jobEventNames.notificationDeliveryRequested,
    'notification-delivery',
    notificationDeliveryRequestedDataSchema,
    input,
  )

export const createProzorroTendersSyncRequestedEvent = (
  input: ProzorroTendersSyncRequestedData,
): JobEvent<
  ProzorroTendersSyncRequestedData,
  typeof jobEventNames.prozorroTendersSyncRequested
> =>
  createEvent(
    jobEventNames.prozorroTendersSyncRequested,
    'prozorro-sync',
    prozorroTendersSyncRequestedDataSchema,
    input,
  )

export const createEDataSpendingSyncRequestedEvent = (
  input: EDataSpendingSyncRequestedData,
): JobEvent<
  EDataSpendingSyncRequestedData,
  typeof jobEventNames.eDataSpendingSyncRequested
> =>
  createEvent(
    jobEventNames.eDataSpendingSyncRequested,
    'e-data-spending-sync',
    eDataSpendingSyncRequestedDataSchema,
    input,
  )

export const createOpenBudgetSyncRequestedEvent = (
  input: OpenBudgetSyncRequestedData,
): JobEvent<
  OpenBudgetSyncRequestedData,
  typeof jobEventNames.openBudgetSyncRequested
> =>
  createEvent(
    jobEventNames.openBudgetSyncRequested,
    'open-budget-sync',
    openBudgetSyncRequestedDataSchema,
    input,
  )
