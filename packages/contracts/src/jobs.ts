import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { communityStructureUnitReferenceSchema } from './community-structure'
import { enterpriseReferenceSchema } from './enterprises-registry'
import {
  emptyTiptapDocument,
  type TiptapDocument,
  tiptapDocumentSchema,
} from './rich-text'

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const dateSchema = z.iso.date()
const revisionSchema = z.number().int().min(0).max(2_147_483_647)
const positionSchema = z.number().int().min(0).max(1_000_000)
const pageSchema = z.number().int().min(1).max(100_000)
const pageSizeSchema = z.number().int().min(1).max(50)
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

const addDuplicateIssue = (
  values: readonly string[],
  path: readonly PropertyKey[],
  message: string,
  context: z.RefinementCtx,
): void => {
  if (new Set(values).size !== values.length) {
    context.addIssue({ code: 'custom', message, path: [...path] })
  }
}

export const jobVacancyStateSchema = z.enum(['draft', 'published', 'archived'])

export const jobEmploymentTypeSchema = z.enum([
  'full-time',
  'part-time',
  'internship',
  'remote',
  'project',
])

export const jobAppointmentTypeSchema = z.enum(['fixed-term', 'indefinite'])

export const jobCivilServiceCategorySchema = z.enum(['a', 'b', 'c', 'other'])

export const jobApplicationSourceSchema = z.enum(['citizen', 'admin'])

export const jobApplicationStatusSchema = z.enum([
  'new',
  'in-work',
  'rejected',
  'participation',
  'winner',
])

export const jobAddressRequirementModeSchema = z.enum([
  'registration',
  'living',
  'either',
  'both',
  'none',
])

export const jobSalaryAmountSchema = z
  .string()
  .regex(/^[1-9][0-9]*$/u)
  .refine((value) => BigInt(value) <= 9_223_372_036_854_775_807n, {
    message: 'Salary exceeds the signed 64-bit target range.',
  })

export const jobColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/u)

export const jobVacancyPublicPathSchema = z
  .string()
  .max(100)
  .refine((value) => {
    const prefix = '/jobs/show/'
    return (
      value.startsWith(prefix) &&
      identifierSchema.safeParse(value.slice(prefix.length)).success
    )
  }, 'Vacancy path must contain only its canonical UUID.')

export const jobOrganizationReferenceWriteSchema = z.discriminatedUnion(
  'kind',
  [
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
  ],
)

export const jobOrganizationReferenceSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('community-structure-unit'),
      unit: communityStructureUnitReferenceSchema,
      publicPath: z.string().startsWith('/cc-structure/unit/').max(500),
    })
    .strict(),
  z
    .object({
      kind: z.literal('enterprise'),
      enterprise: enterpriseReferenceSchema,
      publicPath: z.string().startsWith('/enterprises-registry/').max(500),
    })
    .strict(),
])

export const jobTerritorialUnitSchema = z
  .object({
    id: identifierSchema,
    label: z.string().trim().min(1).max(300),
  })
  .strict()

const jobAddressFieldShape = {
  country: nullableText(200),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/u)
    .nullable(),
  region: nullableText(300),
  district: nullableText(300),
  locality: nullableText(300),
  street: nullableText(300),
  building: nullableText(80),
  apartment: nullableText(80),
  postcode: nullableText(20),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
} as const

const hasCoordinatePair = (value: {
  readonly latitude: number | null
  readonly longitude: number | null
}): boolean =>
  (value.latitude === null && value.longitude === null) ||
  (value.latitude !== null && value.longitude !== null)

export const jobAddressSchema = z
  .object({
    displayLabel: z.string().trim().min(1).max(1_000),
    provider: z.enum(['photon', 'manual']),
    providerPlaceId: nullableText(500),
    ...jobAddressFieldShape,
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const jobProfileAddressSchema = z
  .object({
    displayLabel: nullableText(1_000),
    ...jobAddressFieldShape,
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const jobCategorySchema = z
  .object({
    id: identifierSchema,
    name: z.string().trim().min(1).max(200),
    color: jobColorSchema,
    isActive: z.boolean(),
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const jobCategoryWriteSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    color: jobColorSchema,
  })
  .strict()

export const jobCategoryUpdateSchema = jobCategoryWriteSchema
  .extend({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const jobCategoryStateInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

const requirementShape = {
  id: identifierSchema.optional(),
  text: z.string().trim().min(1).max(500),
  position: positionSchema,
} as const

export const jobVacancyRequirementWriteSchema = z
  .object(requirementShape)
  .strict()

export const jobVacancyRequirementSchema = z
  .object({
    ...requirementShape,
    id: identifierSchema,
  })
  .strict()

export const jobStoredFileSchema = z
  .object({
    relationId: identifierSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.literal('application/pdf'),
    byteSize: z
      .number()
      .int()
      .positive()
      .max(10 * 1024 * 1024),
  })
  .strict()

const vacancyWriteShape = {
  title: z.string().trim().min(1).max(300),
  categoryId: identifierSchema,
  owner: jobOrganizationReferenceWriteSchema,
  contact: jobOrganizationReferenceWriteSchema.nullable(),
  territorialUnitId: identifierSchema.nullable(),
  education: nullableText(300),
  experience: tiptapDocumentSchema,
  languageProficiency: nullableText(300),
  appointmentType: jobAppointmentTypeSchema,
  appointmentNote: nullableText(200),
  legislationKnowledge: tiptapDocumentSchema,
  additionalRequirements: z.array(jobVacancyRequirementWriteSchema).max(500),
  responsibilities: z.array(jobVacancyRequirementWriteSchema).min(1).max(500),
  employmentType: jobEmploymentTypeSchema,
  civilServiceCategory: jobCivilServiceCategorySchema,
  salaryAmount: jobSalaryAmountSchema,
  salaryNote: nullableText(300),
  requiredDocuments: z.array(jobVacancyRequirementWriteSchema).max(500),
  applicationsCloseAt: timestampSchema.nullable(),
  competitionAt: timestampSchema.nullable(),
  competitionAddress: jobAddressSchema.nullable(),
  competitionResultObjectId: identifierSchema.nullable(),
} as const

const validateOrderedRows = (
  rows: readonly {
    readonly id?: string | undefined
    readonly position: number
  }[],
  path: string,
  context: z.RefinementCtx,
): void => {
  addDuplicateIssue(
    rows.map(({ position }) => String(position)),
    [path],
    `${path} positions must be unique.`,
    context,
  )
  addDuplicateIssue(
    rows.map(({ id }) => id).filter((id): id is string => id !== undefined),
    [path],
    `${path} IDs must be unique.`,
    context,
  )
}

const validateVacancyWrite = (
  value: {
    readonly applicationsCloseAt: string | null
    readonly competitionAt: string | null
    readonly additionalRequirements: readonly {
      readonly id?: string | undefined
      readonly position: number
    }[]
    readonly responsibilities: readonly {
      readonly id?: string | undefined
      readonly position: number
    }[]
    readonly requiredDocuments: readonly {
      readonly id?: string | undefined
      readonly position: number
    }[]
  },
  context: z.RefinementCtx,
): void => {
  for (const [path, rows] of [
    ['additionalRequirements', value.additionalRequirements],
    ['responsibilities', value.responsibilities],
    ['requiredDocuments', value.requiredDocuments],
  ] as const) {
    validateOrderedRows(rows, path, context)
  }
  if (
    value.applicationsCloseAt !== null &&
    value.competitionAt !== null &&
    Date.parse(value.competitionAt) < Date.parse(value.applicationsCloseAt)
  ) {
    context.addIssue({
      code: 'custom',
      message: 'Competition cannot start before applications close.',
      path: ['competitionAt'],
    })
  }
}

export const jobVacancyCreateSchema = z
  .object(vacancyWriteShape)
  .strict()
  .superRefine(validateVacancyWrite)

export const jobVacancyUpdateSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    ...vacancyWriteShape,
    // Update-only tri-state: omitted preserves the current file, null removes
    // it, and a UUID replaces it. This prevents ordinary field edits from
    // silently detaching an existing competition result.
    competitionResultObjectId: identifierSchema.nullable().optional(),
  })
  .strict()
  .superRefine(validateVacancyWrite)

const vacancySummaryShape = {
  id: identifierSchema,
  legacyId: nullableText(200),
  title: z.string().trim().min(1).max(300),
  state: jobVacancyStateSchema,
  category: jobCategorySchema,
  owner: jobOrganizationReferenceSchema,
  territorialUnit: jobTerritorialUnitSchema.nullable(),
  employmentType: jobEmploymentTypeSchema,
  salaryAmount: jobSalaryAmountSchema,
  applicationsCloseAt: timestampSchema.nullable(),
  acceptingApplications: z.boolean(),
  publicPath: jobVacancyPublicPathSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const jobVacancyCardSchema = z.object(vacancySummaryShape).strict()

export const jobVacancyDetailSchema = z
  .object({
    ...vacancySummaryShape,
    contact: jobOrganizationReferenceSchema.nullable(),
    education: z.string().nullable(),
    experienceHtml: z.string().max(1_000_000),
    languageProficiency: z.string().nullable(),
    appointmentType: jobAppointmentTypeSchema,
    appointmentNote: z.string().nullable(),
    legislationKnowledgeHtml: z.string().max(1_000_000),
    additionalRequirements: z.array(jobVacancyRequirementSchema).max(500),
    responsibilities: z.array(jobVacancyRequirementSchema).max(500),
    civilServiceCategory: jobCivilServiceCategorySchema,
    salaryNote: z.string().nullable(),
    requiredDocuments: z.array(jobVacancyRequirementSchema).max(500),
    competitionAt: timestampSchema.nullable(),
    competitionAddress: jobAddressSchema.nullable(),
    competitionResult: jobStoredFileSchema.nullable(),
    hasApplied: z.boolean(),
  })
  .strict()

export const jobVacancyAdminDetailSchema = jobVacancyDetailSchema
  .omit({
    experienceHtml: true,
    legislationKnowledgeHtml: true,
  })
  .extend({
    experience: tiptapDocumentSchema,
    experienceHtml: z.string().max(1_000_000),
    legislationKnowledge: tiptapDocumentSchema,
    legislationKnowledgeHtml: z.string().max(1_000_000),
    applicationCount: z.number().int().min(0),
    revision: revisionSchema,
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

const vacancyListBaseShape = {
  query: z.string().trim().max(200).default(''),
  categoryIds: z.array(identifierSchema).max(100).default([]),
  employmentTypes: z.array(jobEmploymentTypeSchema).max(5).default([]),
  territorialUnitIds: z.array(identifierSchema).max(100).default([]),
  ownerIds: z.array(identifierSchema).max(100).default([]),
  salaryMin: jobSalaryAmountSchema.nullable().default(null),
  salaryMax: jobSalaryAmountSchema.nullable().default(null),
  applicationsCloseFrom: timestampSchema.nullable().default(null),
  applicationsCloseTo: timestampSchema.nullable().default(null),
  page: pageSchema.default(1),
  pageSize: pageSizeSchema.default(24),
  view: z.enum(['grid', 'list']).default('grid'),
} as const

const validateVacancyList = (
  value: {
    readonly categoryIds: readonly string[]
    readonly employmentTypes: readonly string[]
    readonly territorialUnitIds: readonly string[]
    readonly ownerIds: readonly string[]
    readonly salaryMin: string | null
    readonly salaryMax: string | null
    readonly applicationsCloseFrom: string | null
    readonly applicationsCloseTo: string | null
  },
  context: z.RefinementCtx,
): void => {
  for (const [path, values] of [
    ['categoryIds', value.categoryIds],
    ['employmentTypes', value.employmentTypes],
    ['territorialUnitIds', value.territorialUnitIds],
    ['ownerIds', value.ownerIds],
  ] as const) {
    addDuplicateIssue(values, [path], `${path} must be unique.`, context)
  }
  if (
    value.salaryMin !== null &&
    value.salaryMax !== null &&
    BigInt(value.salaryMax) < BigInt(value.salaryMin)
  ) {
    context.addIssue({
      code: 'custom',
      message: 'Maximum salary cannot be below minimum salary.',
      path: ['salaryMax'],
    })
  }
  if (
    value.applicationsCloseFrom !== null &&
    value.applicationsCloseTo !== null &&
    Date.parse(value.applicationsCloseTo) <
      Date.parse(value.applicationsCloseFrom)
  ) {
    context.addIssue({
      code: 'custom',
      message: 'Application deadline range is reversed.',
      path: ['applicationsCloseTo'],
    })
  }
}

export const jobVacancyPublicListInputSchema = z
  .object({
    ...vacancyListBaseShape,
    states: z
      .array(z.enum(['published', 'archived']))
      .max(2)
      .default([]),
  })
  .strict()
  .superRefine((value, context) => {
    validateVacancyList(value, context)
    addDuplicateIssue(
      value.states,
      ['states'],
      'States must be unique.',
      context,
    )
  })

export const jobVacancyAdminListInputSchema = z
  .object({
    ...vacancyListBaseShape,
    states: z.array(jobVacancyStateSchema).max(3).default([]),
    acceptingApplications: z.boolean().nullable().default(null),
  })
  .strict()
  .superRefine((value, context) => {
    validateVacancyList(value, context)
    addDuplicateIssue(
      value.states,
      ['states'],
      'States must be unique.',
      context,
    )
  })

export const jobVacancyListSchema = z
  .object({
    items: z.array(jobVacancyCardSchema),
    page: pageSchema,
    pageSize: pageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const jobVacancyFacetsSchema = z
  .object({
    categories: z.array(jobCategorySchema),
    employmentTypes: z.array(jobEmploymentTypeSchema),
    territorialUnits: z.array(jobTerritorialUnitSchema),
    owners: z.array(jobOrganizationReferenceSchema),
    states: z.array(z.enum(['published', 'archived'])),
    salaryMin: jobSalaryAmountSchema.nullable(),
    salaryMax: jobSalaryAmountSchema.nullable(),
  })
  .strict()

export const jobAddressFieldRequirementsSchema = z
  .object({
    latitude: z.boolean(),
    longitude: z.boolean(),
    postcode: z.boolean(),
    country: z.boolean(),
    countryCode: z.boolean(),
    locality: z.boolean(),
    region: z.boolean(),
    district: z.boolean(),
    street: z.boolean(),
    building: z.boolean(),
    apartment: z.boolean(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.latitude !== value.longitude) {
      context.addIssue({
        code: 'custom',
        message: 'Latitude and longitude requirements must match.',
        path: ['longitude'],
      })
    }
  })

export const jobSettingsWriteSchema = z
  .object({
    addressMode: jobAddressRequirementModeSchema,
    addressFields: jobAddressFieldRequirementsSchema,
    requireBirthDate: z.boolean(),
    requirePhone: z.boolean(),
    requireEmail: z.boolean(),
  })
  .strict()

export const jobSettingsSchema = jobSettingsWriteSchema
  .extend({
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const jobApplicantSnapshotSchema = z
  .object({
    actorId: identifierSchema,
    displayName: z.string().trim().min(1).max(300),
    birthDate: dateSchema.nullable(),
    ageAtSubmission: z.number().int().min(0).max(150).nullable(),
    email: z.string().trim().email().max(320).nullable(),
    phone: nullableText(100),
    registrationAddress: jobProfileAddressSchema.nullable(),
    livingAddress: jobProfileAddressSchema.nullable(),
  })
  .strict()

export const jobResumeSubmissionSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('text'),
      document: tiptapDocumentSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('file'),
      objectId: identifierSchema,
    })
    .strict(),
])

export const jobApplicationCreateSchema = z
  .object({
    vacancyId: identifierSchema,
    resume: jobResumeSubmissionSchema,
    accompanyingText: nullableText(1_000),
  })
  .strict()

export const jobAdminApplicationCreateSchema = jobApplicationCreateSchema
  .extend({
    memberProfileId: identifierSchema,
    initialStatus: jobApplicationStatusSchema.default('new'),
  })
  .strict()

const applicationSummaryShape = {
  id: identifierSchema,
  legacyId: nullableText(200),
  vacancy: jobVacancyCardSchema,
  source: jobApplicationSourceSchema,
  status: jobApplicationStatusSchema,
  submittedAt: timestampSchema,
  updatedAt: timestampSchema,
  revision: revisionSchema,
} as const

export const jobApplicationSummarySchema = z
  .object(applicationSummaryShape)
  .strict()

export const jobApplicationMineDetailSchema = z
  .object({
    ...applicationSummaryShape,
    resumeKind: z.enum(['text', 'file']),
    resumeHtml: z.string().max(1_000_000).nullable(),
    resumeFile: jobStoredFileSchema.nullable(),
    accompanyingText: z.string().nullable(),
  })
  .strict()

export const jobApplicationAdminDetailSchema = jobApplicationMineDetailSchema
  .extend({
    applicant: jobApplicantSnapshotSchema,
    internalNotes: tiptapDocumentSchema,
    internalNotesHtml: z.string().max(1_000_000),
    anonymizedAt: timestampSchema.nullable(),
  })
  .strict()

export const jobApplicationMineListInputSchema = z
  .object({
    statuses: z.array(jobApplicationStatusSchema).max(5).default([]),
    page: pageSchema.default(1),
    pageSize: pageSizeSchema.default(20),
  })
  .strict()
  .superRefine((value, context) => {
    addDuplicateIssue(
      value.statuses,
      ['statuses'],
      'Statuses must be unique.',
      context,
    )
  })

export const jobApplicationAdminListInputSchema = z
  .object({
    query: z.string().trim().max(200).default(''),
    vacancyIds: z.array(identifierSchema).max(100).default([]),
    vacancyStates: z.array(jobVacancyStateSchema).max(3).default([]),
    statuses: z.array(jobApplicationStatusSchema).max(5).default([]),
    sources: z.array(jobApplicationSourceSchema).max(2).default([]),
    submittedFrom: timestampSchema.nullable().default(null),
    submittedTo: timestampSchema.nullable().default(null),
    page: pageSchema.default(1),
    pageSize: pageSizeSchema.default(50),
    sort: z
      .enum([
        'submitted-desc',
        'submitted-asc',
        'applicant-asc',
        'applicant-desc',
      ])
      .default('submitted-desc'),
  })
  .strict()
  .superRefine((value, context) => {
    for (const [path, values] of [
      ['vacancyIds', value.vacancyIds],
      ['vacancyStates', value.vacancyStates],
      ['statuses', value.statuses],
      ['sources', value.sources],
    ] as const) {
      addDuplicateIssue(values, [path], `${path} must be unique.`, context)
    }
    if (
      value.submittedFrom !== null &&
      value.submittedTo !== null &&
      Date.parse(value.submittedTo) < Date.parse(value.submittedFrom)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Submission date range is reversed.',
        path: ['submittedTo'],
      })
    }
  })

export const jobApplicationSummaryListSchema = z
  .object({
    items: z.array(jobApplicationSummarySchema),
    page: pageSchema,
    pageSize: pageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const jobApplicationAdminListSchema = z
  .object({
    items: z.array(jobApplicationAdminDetailSchema),
    page: pageSchema,
    pageSize: pageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const jobApplicationStatusInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    status: jobApplicationStatusSchema,
  })
  .strict()

export const jobApplicationNotesInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    internalNotes: tiptapDocumentSchema,
  })
  .strict()

export const jobLifecycleInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const jobAdminReferencesSchema = z
  .object({
    categories: z.array(jobCategorySchema),
    communityStructureUnits: z.array(communityStructureUnitReferenceSchema),
    enterprises: z.array(enterpriseReferenceSchema),
    territorialUnits: z.array(jobTerritorialUnitSchema),
  })
  .strict()

const countByLabelSchema = z
  .object({
    key: z.string().trim().min(1).max(500),
    label: z.string().trim().min(1).max(500),
    count: z.number().int().min(0),
  })
  .strict()

export const jobAdminStatisticsSchema = z
  .object({
    vacancies: z.number().int().min(0),
    publishedVacancies: z.number().int().min(0),
    acceptingApplications: z.number().int().min(0),
    applications: z.number().int().min(0),
    byCategory: z.array(countByLabelSchema),
    byLocality: z.array(countByLabelSchema),
    byOwner: z.array(countByLabelSchema),
    byApplicationStatus: z.array(countByLabelSchema),
  })
  .strict()

export const jobDownloadInputSchema = z
  .object({
    relationId: identifierSchema,
  })
  .strict()

export const jobDownloadSchema = z
  .object({
    url: z.string().url(),
    filename: z.string().trim().min(1).max(1_024),
    mediaType: z.literal('application/pdf'),
    expiresAt: timestampSchema,
  })
  .strict()

export type JobVacancyState = z.infer<typeof jobVacancyStateSchema>
export type JobEmploymentType = z.infer<typeof jobEmploymentTypeSchema>
export type JobAppointmentType = z.infer<typeof jobAppointmentTypeSchema>
export type JobCivilServiceCategory = z.infer<
  typeof jobCivilServiceCategorySchema
>
export type JobApplicationSource = z.infer<typeof jobApplicationSourceSchema>
export type JobApplicationStatus = z.infer<typeof jobApplicationStatusSchema>
export type JobOrganizationReferenceWrite = z.infer<
  typeof jobOrganizationReferenceWriteSchema
>
export type JobOrganizationReference = z.infer<
  typeof jobOrganizationReferenceSchema
>
export type JobTerritorialUnit = z.infer<typeof jobTerritorialUnitSchema>
export type JobAddress = z.infer<typeof jobAddressSchema>
export type JobCategory = z.infer<typeof jobCategorySchema>
export type JobCategoryWrite = z.infer<typeof jobCategoryWriteSchema>
export type JobVacancyRequirementWrite = z.infer<
  typeof jobVacancyRequirementWriteSchema
>
export type JobVacancyRequirement = z.infer<typeof jobVacancyRequirementSchema>
export type JobStoredFile = z.infer<typeof jobStoredFileSchema>
export type JobVacancyCreate = z.infer<typeof jobVacancyCreateSchema>
export type JobVacancyUpdate = z.infer<typeof jobVacancyUpdateSchema>
export type JobVacancyCard = z.infer<typeof jobVacancyCardSchema>
export type JobVacancyDetail = z.infer<typeof jobVacancyDetailSchema>
export type JobVacancyAdminDetail = z.infer<typeof jobVacancyAdminDetailSchema>
export type JobVacancyPublicListInput = z.infer<
  typeof jobVacancyPublicListInputSchema
>
export type JobVacancyAdminListInput = z.infer<
  typeof jobVacancyAdminListInputSchema
>
export type JobVacancyList = z.infer<typeof jobVacancyListSchema>
export type JobVacancyFacets = z.infer<typeof jobVacancyFacetsSchema>
export type JobSettingsWrite = z.infer<typeof jobSettingsWriteSchema>
export type JobSettings = z.infer<typeof jobSettingsSchema>
export type JobApplicantSnapshot = z.infer<typeof jobApplicantSnapshotSchema>
export type JobResumeSubmission = z.infer<typeof jobResumeSubmissionSchema>
export type JobApplicationCreate = z.infer<typeof jobApplicationCreateSchema>
export type JobAdminApplicationCreate = z.infer<
  typeof jobAdminApplicationCreateSchema
>
export type JobApplicationSummary = z.infer<typeof jobApplicationSummarySchema>
export type JobApplicationMineDetail = z.infer<
  typeof jobApplicationMineDetailSchema
>
export type JobApplicationAdminDetail = z.infer<
  typeof jobApplicationAdminDetailSchema
>
export type JobApplicationMineListInput = z.infer<
  typeof jobApplicationMineListInputSchema
>
export type JobApplicationAdminListInput = z.infer<
  typeof jobApplicationAdminListInputSchema
>
export type JobApplicationSummaryList = z.infer<
  typeof jobApplicationSummaryListSchema
>
export type JobApplicationAdminList = z.infer<
  typeof jobApplicationAdminListSchema
>
export type JobAdminReferences = z.infer<typeof jobAdminReferencesSchema>
export type JobAdminStatistics = z.infer<typeof jobAdminStatisticsSchema>
export type JobWriteDocument = TiptapDocument

export { emptyTiptapDocument as emptyJobDocument }

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: identifierSchema }).strict()
export const jobVacancyLookupInputSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^[A-Za-z0-9._:-]+$/u),
  })
  .strict()

const publicReadErrors = {
  NOT_FOUND: { message: 'Jobs is disabled or the vacancy was not found.' },
} as const

const memberErrors = {
  ...publicReadErrors,
  UNAUTHORIZED: { message: 'Municipality membership is required.' },
  FORBIDDEN: { message: 'The citizen profile is not eligible to apply.' },
  CONFLICT: {
    message:
      'The vacancy is not accepting applications or an application already exists.',
  },
} as const

const adminReadErrors = {
  FEATURE_DISABLED: {
    message: 'Jobs is disabled for this municipality.',
  },
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Jobs permission is required.' },
} as const

const writeErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'The record or reference was not found.' },
  CONFLICT: {
    message: 'The revision, lifecycle, relation, name, or schedule conflicts.',
  },
} as const

const createCategoryContract = () => ({
  list: oc
    .errors(adminReadErrors)
    .input(z.object({ includeInactive: z.boolean().default(true) }).strict())
    .output(z.array(jobCategorySchema)),
  create: oc
    .errors(writeErrors)
    .input(jobCategoryWriteSchema)
    .output(jobCategorySchema),
  update: oc
    .errors(writeErrors)
    .input(jobCategoryUpdateSchema)
    .output(jobCategorySchema),
  deactivate: oc
    .errors(writeErrors)
    .input(jobCategoryStateInputSchema)
    .output(jobCategorySchema),
  reactivate: oc
    .errors(writeErrors)
    .input(jobCategoryStateInputSchema)
    .output(jobCategorySchema),
})

export const jobsContract = {
  vacancies: {
    list: oc
      .errors(publicReadErrors)
      .input(jobVacancyPublicListInputSchema)
      .output(jobVacancyListSchema),
    get: oc
      .errors(publicReadErrors)
      .input(jobVacancyLookupInputSchema)
      .output(jobVacancyDetailSchema),
    facets: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(jobVacancyFacetsSchema),
  },
  applications: {
    create: oc
      .errors(memberErrors)
      .input(jobApplicationCreateSchema)
      .output(jobApplicationMineDetailSchema),
    mine: oc
      .errors(memberErrors)
      .input(jobApplicationMineListInputSchema)
      .output(jobApplicationSummaryListSchema),
    getMine: oc
      .errors(memberErrors)
      .input(identifierInputSchema)
      .output(jobApplicationMineDetailSchema),
  },
  media: {
    downloadCompetitionResult: oc
      .errors(publicReadErrors)
      .input(jobDownloadInputSchema)
      .output(jobDownloadSchema),
    downloadOwnResume: oc
      .errors(memberErrors)
      .input(jobDownloadInputSchema)
      .output(jobDownloadSchema),
  },
  admin: {
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(jobAdminReferencesSchema),
    settings: {
      get: oc
        .errors(adminReadErrors)
        .input(emptyInputSchema)
        .output(jobSettingsSchema),
      update: oc
        .errors(writeErrors)
        .input(
          z
            .object({
              expectedRevision: revisionSchema,
              data: jobSettingsWriteSchema,
            })
            .strict(),
        )
        .output(jobSettingsSchema),
    },
    vacancies: {
      list: oc
        .errors(adminReadErrors)
        .input(jobVacancyAdminListInputSchema)
        .output(jobVacancyListSchema),
      get: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(jobVacancyAdminDetailSchema),
      create: oc
        .errors(writeErrors)
        .input(jobVacancyCreateSchema)
        .output(jobVacancyAdminDetailSchema),
      update: oc
        .errors(writeErrors)
        .input(jobVacancyUpdateSchema)
        .output(jobVacancyAdminDetailSchema),
      publish: oc
        .errors(writeErrors)
        .input(jobLifecycleInputSchema)
        .output(jobVacancyAdminDetailSchema),
      archive: oc
        .errors(writeErrors)
        .input(jobLifecycleInputSchema)
        .output(jobVacancyAdminDetailSchema),
      restore: oc
        .errors(writeErrors)
        .input(jobLifecycleInputSchema)
        .output(jobVacancyAdminDetailSchema),
    },
    applications: {
      list: oc
        .errors(adminReadErrors)
        .input(jobApplicationAdminListInputSchema)
        .output(jobApplicationAdminListSchema),
      get: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(jobApplicationAdminDetailSchema),
      create: oc
        .errors(writeErrors)
        .input(jobAdminApplicationCreateSchema)
        .output(jobApplicationAdminDetailSchema),
      updateStatus: oc
        .errors(writeErrors)
        .input(jobApplicationStatusInputSchema)
        .output(jobApplicationAdminDetailSchema),
      updateNotes: oc
        .errors(writeErrors)
        .input(jobApplicationNotesInputSchema)
        .output(jobApplicationAdminDetailSchema),
      downloadResume: oc
        .errors(writeErrors)
        .input(jobDownloadInputSchema)
        .output(jobDownloadSchema),
    },
    categories: createCategoryContract(),
    statistics: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(jobAdminStatisticsSchema),
  },
}

export type JobsContractClient = ContractRouterClient<typeof jobsContract>
