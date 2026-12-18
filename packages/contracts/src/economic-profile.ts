import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { tiptapDocumentSchema } from './rich-text'

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const emptyInputSchema = z.object({}).strict()
const positionSchema = z.number().int().min(0).max(1_000_000)
const revisionSchema = z.number().int().min(0).max(2_147_483_647)
const textSchema = (maximum: number) => z.string().trim().min(1).max(maximum)
const nullableTextSchema = (maximum: number) => textSchema(maximum).nullable()

export const economicProfileCategories = [
  'general',
  'economy',
  'society',
  'infrastructure',
] as const
export const economicProfileCategorySchema = z.enum(economicProfileCategories)

export const economicProfileSectionKeys = [
  'general',
  'description',
  'strategy',
  'land-resources',
  'population',
  'workforce',
  'markets',
  'economic-base',
  'environment',
  'quality-of-life',
  'transport',
  'utilities',
] as const
export const economicProfileSectionKeySchema = z.enum(
  economicProfileSectionKeys,
)

export const economicProfileCategorySections = {
  general: ['general', 'description', 'strategy'],
  economy: [
    'land-resources',
    'population',
    'workforce',
    'markets',
    'economic-base',
  ],
  society: ['environment', 'quality-of-life'],
  infrastructure: ['transport', 'utilities'],
} as const satisfies Record<
  z.infer<typeof economicProfileCategorySchema>,
  readonly z.infer<typeof economicProfileSectionKeySchema>[]
>

export const economicProfileDecimalSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(
    /^-?(?:0|[1-9]\d{0,29})(?:\.\d{1,30})?$/u,
    'Decimal must use plain base-10 notation.',
  )

export const economicProfileNonNegativeDecimalSchema =
  economicProfileDecimalSchema.refine((value) => !value.startsWith('-'), {
    message: 'Value cannot be negative.',
  })

export const economicProfileRichTextSchema = tiptapDocumentSchema
/**
 * Output-only HTML. The API implementation must create it through the shared
 * sanitizer; clients never submit this value through section writes.
 */
export const economicProfileSanitizedHtmlSchema = z.string().max(1_000_000)

const isSafeExternalUrl = (value: string): boolean => {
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

export const economicProfileExternalUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(4_096)
  .refine(isSafeExternalUrl, {
    message:
      'URL must be an absolute HTTP(S) address without embedded credentials.',
  })

const coordinateShape = {
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
} as const

export const economicProfileAddressSchema = z
  .object({
    displayLabel: textSchema(1_000),
    postcode: textSchema(20).nullish(),
    country: textSchema(200).nullish(),
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/u)
      .nullish(),
    region: textSchema(300).nullish(),
    district: textSchema(300).nullish(),
    locality: textSchema(300).nullish(),
    street: textSchema(300).nullish(),
    building: textSchema(80).nullish(),
    apartment: textSchema(80).nullish(),
    ...coordinateShape,
  })
  .strict()
  .refine(
    (address) =>
      (typeof address.latitude === 'number') ===
      (typeof address.longitude === 'number'),
    {
      message: 'Latitude and longitude must be supplied together.',
      path: ['longitude'],
    },
  )

export const economicProfileAssetRoleSchema = z.enum([
  'timeline-image',
  'brother-city-image',
  'strategy-document',
  'local-economic-development-document',
  'service-improvement-document',
  'financial-source-logo',
  'free-land-document',
])

export const economicProfilePublicAssetRoleSchema = z.enum([
  'timeline-image',
  'strategy-document',
  'local-economic-development-document',
  'service-improvement-document',
  'free-land-document',
])

export const economicProfileAssetTargetSchema = z.discriminatedUnion('role', [
  z
    .object({
      sectionKey: z.literal('description'),
      itemKey: identifierSchema,
      role: z.literal('timeline-image'),
    })
    .strict(),
  z
    .object({
      sectionKey: z.literal('description'),
      itemKey: identifierSchema,
      role: z.literal('brother-city-image'),
    })
    .strict(),
  z
    .object({
      sectionKey: z.literal('strategy'),
      itemKey: z.literal('root'),
      role: z.literal('strategy-document'),
    })
    .strict(),
  z
    .object({
      sectionKey: z.literal('strategy'),
      itemKey: z.literal('root'),
      role: z.literal('local-economic-development-document'),
    })
    .strict(),
  z
    .object({
      sectionKey: z.literal('strategy'),
      itemKey: z.literal('root'),
      role: z.literal('service-improvement-document'),
    })
    .strict(),
  z
    .object({
      sectionKey: z.literal('strategy'),
      itemKey: identifierSchema,
      role: z.literal('financial-source-logo'),
    })
    .strict(),
  z
    .object({
      sectionKey: z.literal('land-resources'),
      itemKey: z.literal('root'),
      role: z.literal('free-land-document'),
    })
    .strict(),
])

type EconomicProfileAssetTargetLike = {
  readonly sectionKey: z.infer<typeof economicProfileSectionKeySchema>
  readonly itemKey: string
  readonly role: z.infer<typeof economicProfileAssetRoleSchema>
}

const isEconomicProfileAssetTargetValid = (
  target: EconomicProfileAssetTargetLike,
): boolean => {
  switch (target.role) {
    case 'timeline-image':
    case 'brother-city-image':
      return (
        target.sectionKey === 'description' &&
        identifierSchema.safeParse(target.itemKey).success
      )
    case 'strategy-document':
    case 'local-economic-development-document':
    case 'service-improvement-document':
      return target.sectionKey === 'strategy' && target.itemKey === 'root'
    case 'financial-source-logo':
      return (
        target.sectionKey === 'strategy' &&
        identifierSchema.safeParse(target.itemKey).success
      )
    case 'free-land-document':
      return target.sectionKey === 'land-resources' && target.itemKey === 'root'
  }
}

export const economicProfileAssetObjectSchema = z
  .object({
    id: identifierSchema,
    originalName: textSchema(1_024),
    mediaType: textSchema(255),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    downloadUrl: economicProfileExternalUrlSchema.nullable(),
    imageUrl: economicProfileExternalUrlSchema.nullable(),
  })
  .strict()

const economicProfileAssetShape = {
  id: identifierSchema,
  sectionKey: economicProfileSectionKeySchema,
  itemKey: textSchema(200),
  position: positionSchema,
  alt: nullableTextSchema(500),
  caption: nullableTextSchema(1_000),
  object: economicProfileAssetObjectSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const economicProfileAssetSchema = z
  .object({
    ...economicProfileAssetShape,
    role: economicProfileAssetRoleSchema,
  })
  .strict()
  .refine(isEconomicProfileAssetTargetValid, {
    message: 'Asset role, section, and item key do not match.',
    path: ['role'],
  })

export const economicProfilePublicAssetSchema = z
  .object({
    ...economicProfileAssetShape,
    role: economicProfilePublicAssetRoleSchema,
  })
  .strict()
  .refine(isEconomicProfileAssetTargetValid, {
    message: 'Asset role, section, and item key do not match.',
    path: ['role'],
  })

const optionalTextSchema = (maximum: number) => textSchema(maximum).nullish()
const optionalIntegerSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER)
  .nullish()
const optionalYearSchema = z.number().int().min(1).max(9_999).nullish()
const optionalDecimalSchema = economicProfileDecimalSchema.nullish()
const optionalNonNegativeDecimalSchema =
  economicProfileNonNegativeDecimalSchema.nullish()
const optionalRichTextSchema = economicProfileRichTextSchema.nullish()
const optionalPublicRichTextSchema =
  economicProfileSanitizedHtmlSchema.nullish()
const optionalAssetReferenceSchema = identifierSchema.nullish()
const orderedItemShape = {
  id: identifierSchema,
  position: positionSchema,
} as const

const withUniqueOrderedCollectionIds = <Schema extends z.ZodType>(
  schema: Schema,
): Schema =>
  schema.superRefine((value, context) => {
    const visit = (current: unknown, path: Array<string | number>): void => {
      if (Array.isArray(current)) {
        const firstIndexes = new Map<string, number>()
        current.forEach((item, index) => {
          if (
            typeof item === 'object' &&
            item !== null &&
            'id' in item &&
            'position' in item &&
            typeof item.id === 'string' &&
            typeof item.position === 'number'
          ) {
            const firstIndex = firstIndexes.get(item.id)
            if (typeof firstIndex === 'number') {
              context.addIssue({
                code: 'custom',
                message: `Ordered item ID duplicates index ${firstIndex}.`,
                path: [...path, index, 'id'],
              })
            } else {
              firstIndexes.set(item.id, index)
            }
          }
          visit(item, [...path, index])
        })
        return
      }
      if (typeof current !== 'object' || current === null) {
        return
      }
      for (const [key, child] of Object.entries(current)) {
        visit(child, [...path, key])
      }
    }

    visit(value, [])
  })

const orderedTextSchema = z
  .object({
    ...orderedItemShape,
    value: textSchema(10_000),
  })
  .strict()
const assetReferenceListSchema = z
  .array(identifierSchema)
  .max(5)
  .refine((ids) => new Set(ids).size === ids.length, {
    message: 'Asset references must be unique.',
  })

export const economicProfileEducationLevelKeySchema = z.enum([
  'beginner',
  'middle',
  'special',
  'higher',
])

export const economicProfileProductionCategoryKeySchema = z.enum([
  'agriculture',
  'industry',
  'construction',
  'trade',
  'horeca',
  'transport',
  'finance',
  'real-estate',
  'management',
  'education',
  'healthcare',
  'services',
  'other',
])

export const economicProfileEducationalInstitutionTypeKeySchema = z.enum([
  'preSchool',
  'beginnerSchool',
  'middleSchool',
  'highSchool',
  'colleges',
  'nonFormal',
  'total',
])

export const economicProfileGeneralPayloadSchema = z
  .object({
    kind: z.literal('general'),
    foundationYear: optionalYearSchema,
    legalEntitiesCount: optionalIntegerSchema,
    areas: z
      .object({
        agriculturalSquareKilometres: optionalNonNegativeDecimalSchema,
        residentialSquareKilometres: optionalNonNegativeDecimalSchema,
        recreationalSquareKilometres: optionalNonNegativeDecimalSchema,
        forestSquareKilometres: optionalNonNegativeDecimalSchema,
        waterSquareKilometres: optionalNonNegativeDecimalSchema,
      })
      .strict()
      .nullish(),
    distanceToRegionalCentreKilometres: optionalNonNegativeDecimalSchema,
    institutionCounts: z
      .object({
        cultural: optionalIntegerSchema,
        educational: optionalIntegerSchema,
        healthcare: optionalIntegerSchema,
      })
      .strict()
      .nullish(),
    entrepreneursCount: optionalIntegerSchema,
  })
  .strict()

export const economicProfilePublicGeneralPayloadSchema =
  economicProfileGeneralPayloadSchema

const economicProfileTimelineItemSchema = z
  .object({
    ...orderedItemShape,
    dateText: textSchema(300),
    excerpt: optionalRichTextSchema,
    body: optionalRichTextSchema,
    imageAssetIds: assetReferenceListSchema,
  })
  .strict()

const economicProfilePublicTimelineItemSchema = z
  .object({
    ...orderedItemShape,
    dateText: textSchema(300),
    body: optionalPublicRichTextSchema,
    imageAssetIds: assetReferenceListSchema,
  })
  .strict()

const economicProfileBrotherCitySchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(300),
    country: optionalTextSchema(200),
    collaboration: optionalRichTextSchema,
    url: economicProfileExternalUrlSchema.nullish(),
    imageAssetId: optionalAssetReferenceSchema,
  })
  .strict()

export const economicProfileDescriptionPayloadSchema =
  withUniqueOrderedCollectionIds(
    z
      .object({
        kind: z.literal('description'),
        history: optionalRichTextSchema,
        traditions: z.array(orderedTextSchema).max(500),
        location: optionalRichTextSchema,
        regionalSignificance: optionalRichTextSchema,
        timeline: z.array(economicProfileTimelineItemSchema).max(500),
        brotherCities: z.array(economicProfileBrotherCitySchema).max(500),
      })
      .strict(),
  )

export const economicProfilePublicDescriptionPayloadSchema =
  withUniqueOrderedCollectionIds(
    z
      .object({
        kind: z.literal('description'),
        history: optionalPublicRichTextSchema,
        traditions: z.array(orderedTextSchema).max(500),
        location: optionalPublicRichTextSchema,
        regionalSignificance: optionalPublicRichTextSchema,
        timeline: z.array(economicProfilePublicTimelineItemSchema).max(500),
      })
      .strict(),
  )

const economicProfileTacticSchema = z
  .object({
    ...orderedItemShape,
    title: textSchema(500),
    actions: optionalRichTextSchema,
  })
  .strict()

const economicProfilePublicTacticSchema = z
  .object({
    ...orderedItemShape,
    title: textSchema(500),
    actions: optionalPublicRichTextSchema,
  })
  .strict()

const economicProfileStrategyTargetSchema = z
  .object({
    ...orderedItemShape,
    title: textSchema(500),
    tactics: z.array(economicProfileTacticSchema).max(500),
  })
  .strict()

const economicProfilePublicStrategyTargetSchema = z
  .object({
    ...orderedItemShape,
    title: textSchema(500),
    tactics: z.array(economicProfilePublicTacticSchema).max(500),
  })
  .strict()

const economicProfileFinancialSourceSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    collaboration: optionalRichTextSchema,
    url: economicProfileExternalUrlSchema.nullish(),
    logoAssetId: optionalAssetReferenceSchema,
  })
  .strict()

export const economicProfileStrategyPayloadSchema =
  withUniqueOrderedCollectionIds(
    z
      .object({
        kind: z.literal('strategy'),
        vision: optionalRichTextSchema,
        values: z.array(orderedTextSchema).max(500),
        economicActivity: optionalRichTextSchema,
        documents: z
          .object({
            strategy: optionalAssetReferenceSchema,
            localEconomicDevelopment: optionalAssetReferenceSchema,
            serviceImprovement: optionalAssetReferenceSchema,
          })
          .strict()
          .nullish(),
        targets: z.array(economicProfileStrategyTargetSchema).max(500),
        financialSources: z
          .array(economicProfileFinancialSourceSchema)
          .max(500),
      })
      .strict(),
  )

export const economicProfilePublicStrategyPayloadSchema =
  withUniqueOrderedCollectionIds(
    z
      .object({
        kind: z.literal('strategy'),
        vision: optionalPublicRichTextSchema,
        values: z.array(orderedTextSchema).max(500),
        economicActivity: optionalPublicRichTextSchema,
        documents: z
          .object({
            strategy: optionalAssetReferenceSchema,
            localEconomicDevelopment: optionalAssetReferenceSchema,
            serviceImprovement: optionalAssetReferenceSchema,
          })
          .strict()
          .nullish(),
        targets: z.array(economicProfilePublicStrategyTargetSchema).max(500),
      })
      .strict(),
  )

const economicProfileLandGroupSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    areaHectares: optionalNonNegativeDecimalSchema,
  })
  .strict()

const economicProfileLandCategorySchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    fallbackAreaHectares: optionalNonNegativeDecimalSchema,
    groups: z.array(economicProfileLandGroupSchema).max(500),
  })
  .strict()

const economicProfileCommercialParcelSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    intendedUse: optionalTextSchema(5_000),
    areaHectares: optionalNonNegativeDecimalSchema,
    number: optionalTextSchema(200),
    generalPlan: optionalTextSchema(2_000),
    possibleElectricPower: optionalIntegerSchema,
    possibleGas: z.boolean().nullish(),
  })
  .strict()

const economicProfileLandResourcesPayloadBaseSchema = z
  .object({
    kind: z.literal('land-resources'),
    categories: z.array(economicProfileLandCategorySchema).max(500),
    freeLandDocumentAssetId: optionalAssetReferenceSchema,
    commercialParcels: z
      .array(economicProfileCommercialParcelSchema)
      .max(1_000),
  })
  .strict()

export const economicProfileLandResourcesPayloadSchema =
  withUniqueOrderedCollectionIds(economicProfileLandResourcesPayloadBaseSchema)

export const economicProfilePublicLandResourcesPayloadSchema =
  withUniqueOrderedCollectionIds(
    economicProfileLandResourcesPayloadBaseSchema
      .omit({ commercialParcels: true })
      .strict(),
  )

const economicProfilePopulationYearSchema = z
  .object({
    ...orderedItemShape,
    year: optionalYearSchema,
    residents: optionalIntegerSchema,
    medianText: optionalTextSchema(200),
    density: optionalNonNegativeDecimalSchema,
    growthPercent: optionalDecimalSchema,
  })
  .strict()

const economicProfileAgeGroupSchema = z
  .object({
    ...orderedItemShape,
    fromAge: optionalIntegerSchema,
    toAge: optionalIntegerSchema,
    colour: optionalTextSchema(40),
    maleCount: optionalNonNegativeDecimalSchema,
    malePercent: optionalNonNegativeDecimalSchema,
    femaleCount: optionalNonNegativeDecimalSchema,
    femalePercent: optionalNonNegativeDecimalSchema,
  })
  .strict()

const economicProfilePopulationByUnitSchema = z
  .object({
    ...orderedItemShape,
    territorialUnitId: identifierSchema,
    year: optionalYearSchema,
    residents: optionalIntegerSchema,
  })
  .strict()

const economicProfilePopulationGroupSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    percent: optionalNonNegativeDecimalSchema,
  })
  .strict()

const economicProfileMigrationYearSchema = z
  .object({
    ...orderedItemShape,
    year: optionalYearSchema,
    immigrated: optionalIntegerSchema,
    emigrated: optionalIntegerSchema,
    locallyImmigrated: optionalIntegerSchema,
    born: optionalIntegerSchema,
    died: optionalIntegerSchema,
  })
  .strict()

const economicProfileMigrationDestinationSchema = z
  .object({
    ...orderedItemShape,
    year: optionalYearSchema,
    country: optionalTextSchema(300),
    emigrated: optionalIntegerSchema,
  })
  .strict()

const economicProfilePopulationPayloadBaseSchema = z
  .object({
    kind: z.literal('population'),
    yearly: z.array(economicProfilePopulationYearSchema).max(1_000),
    demographicTrends: optionalRichTextSchema,
    ageGroups: z.array(economicProfileAgeGroupSchema).max(100),
    byTerritorialUnit: z
      .array(economicProfilePopulationByUnitSchema)
      .max(10_000),
    ethnicities: z.array(economicProfilePopulationGroupSchema).max(500),
    confessions: z.array(economicProfilePopulationGroupSchema).max(500),
    migration: z
      .object({
        yearly: z.array(economicProfileMigrationYearSchema).max(1_000),
        destinations: z
          .array(economicProfileMigrationDestinationSchema)
          .max(5_000),
      })
      .strict()
      .nullish(),
  })
  .strict()

export const economicProfilePopulationPayloadSchema =
  withUniqueOrderedCollectionIds(economicProfilePopulationPayloadBaseSchema)

export const economicProfilePublicPopulationPayloadSchema =
  withUniqueOrderedCollectionIds(
    economicProfilePopulationPayloadBaseSchema
      .omit({
        demographicTrends: true,
        byTerritorialUnit: true,
        ethnicities: true,
        confessions: true,
        migration: true,
      })
      .extend({
        demographicTrends: optionalPublicRichTextSchema,
      })
      .strict(),
  )

const economicProfileAbleBodiedYearSchema = z
  .object({
    ...orderedItemShape,
    year: optionalYearSchema,
    value: optionalIntegerSchema,
  })
  .strict()

const economicProfileEmploymentAreaSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    value: optionalIntegerSchema,
    percent: optionalNonNegativeDecimalSchema,
  })
  .strict()

const economicProfileEducationLevelSchema = economicProfileEmploymentAreaSchema
  .extend({
    key: economicProfileEducationLevelKeySchema.nullish(),
  })
  .strict()

const economicProfileUnemploymentGroupSchema = z
  .object({
    ...orderedItemShape,
    sex: z.enum(['male', 'female']).nullish(),
    fromAge: optionalIntegerSchema,
    toAge: optionalIntegerSchema,
    value: optionalNonNegativeDecimalSchema,
    percent: optionalNonNegativeDecimalSchema,
  })
  .strict()

const economicProfileDurationYearSchema = z
  .object({
    ...orderedItemShape,
    year: optionalYearSchema,
    duration: optionalNonNegativeDecimalSchema,
  })
  .strict()

const economicProfileMeanSalaryByUnitSchema = z
  .object({
    ...orderedItemShape,
    territorialUnitId: identifierSchema,
    yearly: z
      .array(
        z
          .object({
            ...orderedItemShape,
            year: optionalYearSchema,
            value: optionalNonNegativeDecimalSchema,
          })
          .strict(),
      )
      .max(1_000),
  })
  .strict()

const economicProfileUnemploymentByUnitSchema = z
  .object({
    ...orderedItemShape,
    territorialUnitId: identifierSchema,
    yearly: z
      .array(
        z
          .object({
            ...orderedItemShape,
            year: optionalYearSchema,
            unemployed: optionalIntegerSchema,
            activePercent: optionalNonNegativeDecimalSchema,
            growthPercent: optionalDecimalSchema,
          })
          .strict(),
      )
      .max(1_000),
  })
  .strict()

const economicProfileEmploymentSphereSchema = z
  .object({
    ...orderedItemShape,
    key: optionalTextSchema(100),
    title: optionalTextSchema(500),
    yearly: z
      .array(
        z
          .object({
            ...orderedItemShape,
            year: optionalYearSchema,
            value: optionalIntegerSchema,
            percent: optionalNonNegativeDecimalSchema,
          })
          .strict(),
      )
      .max(1_000),
  })
  .strict()

const economicProfileWorkforcePayloadBaseSchema = z
  .object({
    kind: z.literal('workforce'),
    ableBodiedCurrent: optionalIntegerSchema,
    ableBodiedYearly: z.array(economicProfileAbleBodiedYearSchema).max(1_000),
    employedCurrent: optionalIntegerSchema,
    comfortableSalary: optionalNonNegativeDecimalSchema,
    employmentAreas: z.array(economicProfileEmploymentAreaSchema).max(500),
    educationLevels: z.array(economicProfileEducationLevelSchema).max(100),
    dailyMigration: optionalNonNegativeDecimalSchema,
    selfEmployed: optionalIntegerSchema,
    unemployment: z
      .object({
        groups: z.array(economicProfileUnemploymentGroupSchema).max(500),
        meanDurationYearly: z
          .array(economicProfileDurationYearSchema)
          .max(1_000),
      })
      .strict()
      .nullish(),
    meanSalariesByUnit: z
      .array(economicProfileMeanSalaryByUnitSchema)
      .max(1_000),
    unemploymentByUnit: z
      .array(economicProfileUnemploymentByUnitSchema)
      .max(1_000),
    employmentSpheres: z.array(economicProfileEmploymentSphereSchema).max(500),
  })
  .strict()

export const economicProfileWorkforcePayloadSchema =
  withUniqueOrderedCollectionIds(economicProfileWorkforcePayloadBaseSchema)

export const economicProfilePublicWorkforcePayloadSchema =
  withUniqueOrderedCollectionIds(
    economicProfileWorkforcePayloadBaseSchema
      .omit({
        unemploymentByUnit: true,
        employmentSpheres: true,
      })
      .strict(),
  )

const economicProfileEmployerSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    activityKinds: optionalTextSchema(5_000),
    employees: optionalIntegerSchema,
    address: economicProfileAddressSchema.nullish(),
  })
  .strict()

const economicProfileMarketsPayloadBaseSchema = z
  .object({
    kind: z.literal('markets'),
    tradingArea: optionalNonNegativeDecimalSchema,
    tradingCompanies: optionalIntegerSchema,
    localEconomicSupport: optionalRichTextSchema,
    registeredMarkets: optionalIntegerSchema,
    registeredMarketsArea: optionalNonNegativeDecimalSchema,
    groceryStores: optionalIntegerSchema,
    otherStores: optionalIntegerSchema,
    entertainmentCentres: optionalIntegerSchema,
    supermarkets: optionalIntegerSchema,
    cateringEstablishments: optionalIntegerSchema,
    biggestEmployers: z.array(economicProfileEmployerSchema).max(1_000),
  })
  .strict()

export const economicProfileMarketsPayloadSchema =
  withUniqueOrderedCollectionIds(economicProfileMarketsPayloadBaseSchema)

export const economicProfilePublicMarketsPayloadSchema =
  withUniqueOrderedCollectionIds(
    economicProfileMarketsPayloadBaseSchema
      .omit({ localEconomicSupport: true, biggestEmployers: true })
      .extend({ localEconomicSupport: optionalPublicRichTextSchema })
      .strict(),
  )

const economicProfileYearlyDecimalSchema = z
  .object({
    ...orderedItemShape,
    year: optionalYearSchema,
    value: optionalDecimalSchema,
  })
  .strict()

const economicProfileProductionSchema = z
  .object({
    ...orderedItemShape,
    categoryKey: economicProfileProductionCategoryKeySchema.nullish(),
    title: optionalTextSchema(500),
    yearly: z.array(economicProfileYearlyDecimalSchema).max(1_000),
  })
  .strict()

const economicProfileInvestmentSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    description: optionalRichTextSchema,
    address: economicProfileAddressSchema.nullish(),
    yearFrom: optionalYearSchema,
    yearTo: optionalYearSchema,
    worth: optionalNonNegativeDecimalSchema,
    financing: z
      .object({
        total: optionalNonNegativeDecimalSchema,
        dfrr: optionalNonNegativeDecimalSchema,
        municipalBudget: optionalNonNegativeDecimalSchema,
        other: optionalNonNegativeDecimalSchema,
      })
      .strict()
      .nullish(),
  })
  .strict()

const economicProfilePublicInvestmentSchema = economicProfileInvestmentSchema
  .omit({ description: true })
  .extend({ description: optionalPublicRichTextSchema })
  .strict()

const economicProfileBusinessSchema = z
  .object({
    ...orderedItemShape,
    category: optionalTextSchema(500),
    number: optionalIntegerSchema,
  })
  .strict()

const economicProfileExportSchema = z
  .object({
    ...orderedItemShape,
    category: optionalTextSchema(500),
    year: optionalYearSchema,
    value: optionalDecimalSchema,
  })
  .strict()

const economicProfileActivitySubjectSchema = z
  .object({
    ...orderedItemShape,
    parentId: identifierSchema.nullish(),
    title: optionalTextSchema(500),
    yearly: z
      .array(
        z
          .object({
            ...orderedItemShape,
            year: optionalYearSchema,
            valueText: optionalTextSchema(500),
          })
          .strict(),
      )
      .max(1_000),
  })
  .strict()

const economicProfileCompanySchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    employees: optionalIntegerSchema,
    address: economicProfileAddressSchema.nullish(),
  })
  .strict()

export const economicProfileEconomicBasePayloadSchema =
  withUniqueOrderedCollectionIds(
    z
      .object({
        kind: z.literal('economic-base'),
        overview: optionalRichTextSchema,
        production: z.array(economicProfileProductionSchema).max(500),
        forecast: optionalRichTextSchema,
        investments: z.array(economicProfileInvestmentSchema).max(1_000),
        businesses: z.array(economicProfileBusinessSchema).max(1_000),
        exports: z.array(economicProfileExportSchema).max(1_000),
        activitySubjects: z
          .array(economicProfileActivitySubjectSchema)
          .max(5_000),
        bigCompanies: z.array(economicProfileCompanySchema).max(1_000),
      })
      .strict(),
  )

export const economicProfilePublicEconomicBasePayloadSchema =
  withUniqueOrderedCollectionIds(
    z
      .object({
        kind: z.literal('economic-base'),
        overview: optionalPublicRichTextSchema,
        production: z.array(economicProfileProductionSchema).max(500),
        forecast: optionalPublicRichTextSchema,
        investments: z.array(economicProfilePublicInvestmentSchema).max(1_000),
        businesses: z.array(economicProfileBusinessSchema).max(1_000),
      })
      .strict(),
  )

const economicProfileConstructionRecordSchema = z
  .object({
    ...orderedItemShape,
    type: optionalTextSchema(500),
    ownership: z.enum(['private', 'communal', 'mixed']).nullish(),
    objectsCount: optionalIntegerSchema,
    averageSquareMetrePrice: optionalNonNegativeDecimalSchema,
    occupied: optionalIntegerSchema,
    free: optionalIntegerSchema,
    unfinished: optionalIntegerSchema,
  })
  .strict()

const economicProfileHousingStockYearSchema = z
  .object({
    ...orderedItemShape,
    year: optionalYearSchema,
    privateHousesOccupied: optionalIntegerSchema,
    apartmentHousesOccupied: optionalIntegerSchema,
    area: optionalNonNegativeDecimalSchema,
    waterCoverage: optionalNonNegativeDecimalSchema,
    gasCoverage: optionalNonNegativeDecimalSchema,
    sewerageCoverage: optionalNonNegativeDecimalSchema,
    heatingCoverage: optionalNonNegativeDecimalSchema,
  })
  .strict()

const economicProfileEnvironmentPayloadBaseSchema = z
  .object({
    kind: z.literal('environment'),
    environmentalStrategy: optionalRichTextSchema,
    commercialConstruction: z
      .array(economicProfileConstructionRecordSchema)
      .max(1_000),
    residentialConstruction: z
      .array(economicProfileConstructionRecordSchema)
      .max(1_000),
    housingStockYearly: z
      .array(economicProfileHousingStockYearSchema)
      .max(1_000),
  })
  .strict()

export const economicProfileEnvironmentPayloadSchema =
  withUniqueOrderedCollectionIds(economicProfileEnvironmentPayloadBaseSchema)

export const economicProfilePublicEnvironmentPayloadSchema =
  withUniqueOrderedCollectionIds(
    economicProfileEnvironmentPayloadBaseSchema
      .omit({
        environmentalStrategy: true,
        residentialConstruction: true,
        housingStockYearly: true,
      })
      .extend({ environmentalStrategy: optionalPublicRichTextSchema })
      .strict(),
  )

const economicProfileEducationalInstitutionSchema = z
  .object({
    ...orderedItemShape,
    typeKey: economicProfileEducationalInstitutionTypeKeySchema.nullish(),
    number: optionalIntegerSchema,
    comment: optionalTextSchema(5_000),
  })
  .strict()

const qualityOfLifeCountShape = {
  fireStations: optionalIntegerSchema,
  policeStations: optionalIntegerSchema,
  emergencyUnits: optionalIntegerSchema,
  residentialBuildings: optionalIntegerSchema,
  osbb: optionalIntegerSchema,
  healthcareInstitutions: optionalIntegerSchema,
  medicalSocialInstitutions: optionalIntegerSchema,
  sanatoriums: optionalIntegerSchema,
  libraries: optionalIntegerSchema,
  naturalMonuments: optionalIntegerSchema,
  architecturalMonuments: optionalIntegerSchema,
  stadiums: optionalIntegerSchema,
  sportsPlaces: optionalIntegerSchema,
  gyms: optionalIntegerSchema,
  playgrounds: optionalIntegerSchema,
  hotels: optionalIntegerSchema,
  cateringEstablishments: optionalIntegerSchema,
  museums: optionalIntegerSchema,
  historicalMonuments: optionalIntegerSchema,
  entertainmentEstablishments: optionalIntegerSchema,
  massMedia: optionalIntegerSchema,
} as const

const economicProfileCommunicationSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    head: optionalTextSchema(500),
    phone: optionalTextSchema(100),
    address: economicProfileAddressSchema.nullish(),
    clients: optionalIntegerSchema,
  })
  .strict()

const economicProfileFinancialInstitutionSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    head: optionalTextSchema(500),
    phone: optionalTextSchema(100),
    address: economicProfileAddressSchema.nullish(),
  })
  .strict()

const economicProfileSchoolSchema = z
  .object({
    ...orderedItemShape,
    year: optionalYearSchema,
    metricTitle: optionalTextSchema(500),
  })
  .strict()

const economicProfileCulturalInstitutionSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    capacity: optionalIntegerSchema,
    events: optionalRichTextSchema,
  })
  .strict()

const economicProfileSportInstitutionSchema = z
  .object({
    ...orderedItemShape,
    title: optionalTextSchema(500),
    monthlyVisitors: optionalIntegerSchema,
  })
  .strict()

const economicProfileQualityOfLifePayloadBaseSchema = z
  .object({
    kind: z.literal('quality-of-life'),
    educationalInstitutions: z
      .array(economicProfileEducationalInstitutionSchema)
      .max(500),
    counts: z.object(qualityOfLifeCountShape).strict().nullish(),
    communications: z.array(economicProfileCommunicationSchema).max(1_000),
    financialInstitutions: z
      .array(economicProfileFinancialInstitutionSchema)
      .max(1_000),
    schools: z.array(economicProfileSchoolSchema).max(1_000),
    culturalInstitutions: z
      .array(economicProfileCulturalInstitutionSchema)
      .max(1_000),
    sportsInstitutions: z
      .array(economicProfileSportInstitutionSchema)
      .max(1_000),
  })
  .strict()

export const economicProfileQualityOfLifePayloadSchema =
  withUniqueOrderedCollectionIds(economicProfileQualityOfLifePayloadBaseSchema)

export const economicProfilePublicQualityOfLifePayloadSchema =
  withUniqueOrderedCollectionIds(
    economicProfileQualityOfLifePayloadBaseSchema
      .omit({
        financialInstitutions: true,
        schools: true,
        culturalInstitutions: true,
        sportsInstitutions: true,
      })
      .strict(),
  )

const economicProfileStationSchema = z
  .object({
    ...orderedItemShape,
    name: optionalTextSchema(500),
    description: optionalRichTextSchema,
  })
  .strict()

const economicProfilePublicStationSchema = economicProfileStationSchema
  .omit({ description: true })
  .extend({ description: optionalPublicRichTextSchema })
  .strict()

export const economicProfileTransportPayloadSchema =
  withUniqueOrderedCollectionIds(
    z
      .object({
        kind: z.literal('transport'),
        totalRoadLengthKilometres: optionalNonNegativeDecimalSchema,
        hardSurfaceRoadLengthKilometres: optionalNonNegativeDecimalSchema,
        railwayStations: z.array(economicProfileStationSchema).max(1_000),
        busStations: z.array(economicProfileStationSchema).max(1_000),
      })
      .strict(),
  )

export const economicProfilePublicTransportPayloadSchema =
  withUniqueOrderedCollectionIds(
    z
      .object({
        kind: z.literal('transport'),
        totalRoadLengthKilometres: optionalNonNegativeDecimalSchema,
        hardSurfaceRoadLengthKilometres: optionalNonNegativeDecimalSchema,
        railwayStations: z.array(economicProfilePublicStationSchema).max(1_000),
        busStations: z.array(economicProfilePublicStationSchema).max(1_000),
      })
      .strict(),
  )

const economicProfileWaterSchema = z
  .object({
    networkLengthKilometres: optionalNonNegativeDecimalSchema,
    suppliedVolume: optionalNonNegativeDecimalSchema,
    wastewaterNetworkLengthKilometres: optionalNonNegativeDecimalSchema,
    type: optionalRichTextSchema,
    quality: optionalRichTextSchema,
    state: optionalRichTextSchema,
    drinkingConsumption: z
      .object({
        total: optionalNonNegativeDecimalSchema,
        population: optionalNonNegativeDecimalSchema,
        enterprises: optionalNonNegativeDecimalSchema,
      })
      .strict()
      .nullish(),
  })
  .strict()

const economicProfilePublicWaterSchema = z
  .object({
    networkLengthKilometres: optionalNonNegativeDecimalSchema,
    suppliedVolume: optionalNonNegativeDecimalSchema,
    wastewaterNetworkLengthKilometres: optionalNonNegativeDecimalSchema,
    type: optionalPublicRichTextSchema,
    quality: optionalPublicRichTextSchema,
    state: optionalPublicRichTextSchema,
  })
  .strict()

const economicProfileSewerageSchema = z
  .object({
    volume: optionalNonNegativeDecimalSchema,
    networkLengthKilometres: optionalNonNegativeDecimalSchema,
    treatmentPlants: optionalIntegerSchema,
    networkState: optionalRichTextSchema,
    treatmentPlantState: optionalRichTextSchema,
  })
  .strict()

const economicProfilePublicSewerageSchema = economicProfileSewerageSchema
  .omit({ networkState: true, treatmentPlantState: true })
  .extend({
    networkState: optionalPublicRichTextSchema,
    treatmentPlantState: optionalPublicRichTextSchema,
  })
  .strict()

const economicProfileHeatSchema = z
  .object({
    totalNetworkLengthKilometres: optionalNonNegativeDecimalSchema,
    populationNetworkLengthKilometres: optionalNonNegativeDecimalSchema,
    enterpriseNetworkLengthKilometres: optionalNonNegativeDecimalSchema,
  })
  .strict()

const economicProfileElectricityYearSchema = z
  .object({
    ...orderedItemShape,
    year: optionalYearSchema,
    consumption: optionalNonNegativeDecimalSchema,
    sourceUnit: z.literal('legacy-kW-label'),
  })
  .strict()

const economicProfileGasSchema = z
  .object({
    networkLengthKilometres: optionalNonNegativeDecimalSchema,
    gasifiedHouseholds: optionalIntegerSchema,
  })
  .strict()

const economicProfileWasteSchema = z
  .object({
    servicedHouseholdsPercent: optionalNonNegativeDecimalSchema,
    sortingStations: optionalIntegerSchema,
    utilization: optionalRichTextSchema,
    disposalGrounds: optionalRichTextSchema,
  })
  .strict()

const economicProfilePublicWasteSchema = economicProfileWasteSchema
  .omit({ utilization: true, disposalGrounds: true })
  .extend({
    utilization: optionalPublicRichTextSchema,
    disposalGrounds: optionalPublicRichTextSchema,
  })
  .strict()

export const economicProfileUtilitiesPayloadSchema =
  withUniqueOrderedCollectionIds(
    z
      .object({
        kind: z.literal('utilities'),
        water: economicProfileWaterSchema.nullish(),
        sewerage: economicProfileSewerageSchema.nullish(),
        heat: economicProfileHeatSchema.nullish(),
        electricityYearly: z
          .array(economicProfileElectricityYearSchema)
          .max(1_000),
        gas: economicProfileGasSchema.nullish(),
        waste: economicProfileWasteSchema.nullish(),
      })
      .strict(),
  )

export const economicProfilePublicUtilitiesPayloadSchema =
  withUniqueOrderedCollectionIds(
    z
      .object({
        kind: z.literal('utilities'),
        water: economicProfilePublicWaterSchema.nullish(),
        sewerage: economicProfilePublicSewerageSchema.nullish(),
        heat: economicProfileHeatSchema
          .omit({ totalNetworkLengthKilometres: true })
          .strict()
          .nullish(),
        electricityYearly: z
          .array(economicProfileElectricityYearSchema)
          .max(1_000),
        gas: economicProfileGasSchema.nullish(),
        waste: economicProfilePublicWasteSchema.nullish(),
      })
      .strict(),
  )

export const economicProfileSectionPayloadSchema = z.discriminatedUnion(
  'kind',
  [
    economicProfileGeneralPayloadSchema,
    economicProfileDescriptionPayloadSchema,
    economicProfileStrategyPayloadSchema,
    economicProfileLandResourcesPayloadSchema,
    economicProfilePopulationPayloadSchema,
    economicProfileWorkforcePayloadSchema,
    economicProfileMarketsPayloadSchema,
    economicProfileEconomicBasePayloadSchema,
    economicProfileEnvironmentPayloadSchema,
    economicProfileQualityOfLifePayloadSchema,
    economicProfileTransportPayloadSchema,
    economicProfileUtilitiesPayloadSchema,
  ],
)

export const economicProfilePublicSectionPayloadSchema = z.discriminatedUnion(
  'kind',
  [
    economicProfilePublicGeneralPayloadSchema,
    economicProfilePublicDescriptionPayloadSchema,
    economicProfilePublicStrategyPayloadSchema,
    economicProfilePublicLandResourcesPayloadSchema,
    economicProfilePublicPopulationPayloadSchema,
    economicProfilePublicWorkforcePayloadSchema,
    economicProfilePublicMarketsPayloadSchema,
    economicProfilePublicEconomicBasePayloadSchema,
    economicProfilePublicEnvironmentPayloadSchema,
    economicProfilePublicQualityOfLifePayloadSchema,
    economicProfilePublicTransportPayloadSchema,
    economicProfilePublicUtilitiesPayloadSchema,
  ],
)

export const economicProfileCoreProjectionSchema = z
  .object({
    municipality: z
      .object({
        id: identifierSchema,
        name: textSchema(300),
        headName: nullableTextSchema(300),
        hotline: nullableTextSchema(100),
        email: z.string().email().max(320).nullable(),
        postalAddress: nullableTextSchema(1_000),
        administrativeCentre: nullableTextSchema(300),
        regionName: nullableTextSchema(300),
        edrpou: z
          .string()
          .regex(/^\d{8}$/u)
          .nullable(),
        totalAreaSquareKilometres:
          economicProfileNonNegativeDecimalSchema.nullable(),
        latestPopulation: z.number().int().min(0).nullable(),
      })
      .strict(),
    territorialUnits: z
      .array(
        z
          .object({
            id: identifierSchema,
            name: textSchema(300),
            kind: nullableTextSchema(100),
            areaSquareKilometres:
              economicProfileNonNegativeDecimalSchema.nullable(),
            population: z.number().int().min(0).nullable(),
            headName: nullableTextSchema(300),
            address: nullableTextSchema(1_000),
            phone: nullableTextSchema(100),
            email: z.string().email().max(320).nullable(),
          })
          .strict(),
      )
      .max(1_000),
  })
  .strict()

const publicSectionBaseShape = {
  anchor: z.string().startsWith('economic-profile-').max(100),
  payloadVersion: z.literal(1),
  assets: z.array(economicProfilePublicAssetSchema).max(1_000),
  hasData: z.boolean(),
} as const

const publicSectionSchema = <
  const Key extends (typeof economicProfileSectionKeys)[number],
  const Category extends (typeof economicProfileCategories)[number],
  Payload extends z.ZodType,
>(
  key: Key,
  category: Category,
  payload: Payload,
) =>
  z
    .object({
      key: z.literal(key),
      category: z.literal(category),
      ...publicSectionBaseShape,
      payload,
    })
    .strict()

const economicProfilePublicGeneralSectionSchema = publicSectionSchema(
  'general',
  'general',
  economicProfilePublicGeneralPayloadSchema,
)
const economicProfilePublicDescriptionSectionSchema = publicSectionSchema(
  'description',
  'general',
  economicProfilePublicDescriptionPayloadSchema,
)
const economicProfilePublicStrategySectionSchema = publicSectionSchema(
  'strategy',
  'general',
  economicProfilePublicStrategyPayloadSchema,
)
const economicProfilePublicLandResourcesSectionSchema = publicSectionSchema(
  'land-resources',
  'economy',
  economicProfilePublicLandResourcesPayloadSchema,
)
const economicProfilePublicPopulationSectionSchema = publicSectionSchema(
  'population',
  'economy',
  economicProfilePublicPopulationPayloadSchema,
)
const economicProfilePublicWorkforceSectionSchema = publicSectionSchema(
  'workforce',
  'economy',
  economicProfilePublicWorkforcePayloadSchema,
)
const economicProfilePublicMarketsSectionSchema = publicSectionSchema(
  'markets',
  'economy',
  economicProfilePublicMarketsPayloadSchema,
)
const economicProfilePublicEconomicBaseSectionSchema = publicSectionSchema(
  'economic-base',
  'economy',
  economicProfilePublicEconomicBasePayloadSchema,
)
const economicProfilePublicEnvironmentSectionSchema = publicSectionSchema(
  'environment',
  'society',
  economicProfilePublicEnvironmentPayloadSchema,
)
const economicProfilePublicQualityOfLifeSectionSchema = publicSectionSchema(
  'quality-of-life',
  'society',
  economicProfilePublicQualityOfLifePayloadSchema,
)
const economicProfilePublicTransportSectionSchema = publicSectionSchema(
  'transport',
  'infrastructure',
  economicProfilePublicTransportPayloadSchema,
)
const economicProfilePublicUtilitiesSectionSchema = publicSectionSchema(
  'utilities',
  'infrastructure',
  economicProfilePublicUtilitiesPayloadSchema,
)

export const economicProfilePublicSectionSchema = z.discriminatedUnion('key', [
  economicProfilePublicGeneralSectionSchema,
  economicProfilePublicDescriptionSectionSchema,
  economicProfilePublicStrategySectionSchema,
  economicProfilePublicLandResourcesSectionSchema,
  economicProfilePublicPopulationSectionSchema,
  economicProfilePublicWorkforceSectionSchema,
  economicProfilePublicMarketsSectionSchema,
  economicProfilePublicEconomicBaseSectionSchema,
  economicProfilePublicEnvironmentSectionSchema,
  economicProfilePublicQualityOfLifeSectionSchema,
  economicProfilePublicTransportSectionSchema,
  economicProfilePublicUtilitiesSectionSchema,
])

export const economicProfilePreservedFieldPathSchema = z.enum([
  'description.timeline.excerpt',
  'description.brotherCities',
  'strategy.financialSources',
  'land-resources.commercialParcels',
  'population.byTerritorialUnit',
  'population.ethnicities',
  'population.confessions',
  'population.migration',
  'workforce.unemploymentByUnit',
  'workforce.employmentSpheres',
  'markets.biggestEmployers',
  'economic-base.exports',
  'economic-base.activitySubjects',
  'economic-base.bigCompanies',
  'environment.residentialConstruction',
  'environment.housingStockYearly',
  'quality-of-life.financialInstitutions',
  'quality-of-life.schools',
  'quality-of-life.culturalInstitutions',
  'quality-of-life.sportsInstitutions',
  'utilities.water.drinkingConsumption',
])

const adminSectionBaseShape = {
  payloadVersion: z.literal(1),
  isVisible: z.boolean(),
  revision: z.number().int().min(1).max(2_147_483_647),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  assets: z.array(economicProfileAssetSchema).max(1_000),
  preservedFieldPaths: z.array(economicProfilePreservedFieldPathSchema).max(50),
} as const

const adminSectionSchema = <
  const Key extends (typeof economicProfileSectionKeys)[number],
  const Category extends (typeof economicProfileCategories)[number],
  Payload extends z.ZodType,
>(
  key: Key,
  category: Category,
  payload: Payload,
) =>
  z
    .object({
      key: z.literal(key),
      category: z.literal(category),
      ...adminSectionBaseShape,
      payload,
    })
    .strict()

export const economicProfileAdminSectionSchema = z.discriminatedUnion('key', [
  adminSectionSchema('general', 'general', economicProfileGeneralPayloadSchema),
  adminSectionSchema(
    'description',
    'general',
    economicProfileDescriptionPayloadSchema,
  ),
  adminSectionSchema(
    'strategy',
    'general',
    economicProfileStrategyPayloadSchema,
  ),
  adminSectionSchema(
    'land-resources',
    'economy',
    economicProfileLandResourcesPayloadSchema,
  ),
  adminSectionSchema(
    'population',
    'economy',
    economicProfilePopulationPayloadSchema,
  ),
  adminSectionSchema(
    'workforce',
    'economy',
    economicProfileWorkforcePayloadSchema,
  ),
  adminSectionSchema('markets', 'economy', economicProfileMarketsPayloadSchema),
  adminSectionSchema(
    'economic-base',
    'economy',
    economicProfileEconomicBasePayloadSchema,
  ),
  adminSectionSchema(
    'environment',
    'society',
    economicProfileEnvironmentPayloadSchema,
  ),
  adminSectionSchema(
    'quality-of-life',
    'society',
    economicProfileQualityOfLifePayloadSchema,
  ),
  adminSectionSchema(
    'transport',
    'infrastructure',
    economicProfileTransportPayloadSchema,
  ),
  adminSectionSchema(
    'utilities',
    'infrastructure',
    economicProfileUtilitiesPayloadSchema,
  ),
])

const sectionSummarySchema = <
  const Key extends (typeof economicProfileSectionKeys)[number],
  const Category extends (typeof economicProfileCategories)[number],
>(
  key: Key,
  category: Category,
) =>
  z
    .object({
      key: z.literal(key),
      category: z.literal(category),
      isVisible: z.boolean(),
      hasContent: z.boolean(),
      revision: z.number().int().min(1).nullable(),
      updatedAt: timestampSchema.nullable(),
      hasPreservedFields: z.boolean(),
      reviewWarnings: z.array(textSchema(1_000)).max(100),
    })
    .strict()

export const economicProfileSectionSummarySchema = z.discriminatedUnion('key', [
  sectionSummarySchema('general', 'general'),
  sectionSummarySchema('description', 'general'),
  sectionSummarySchema('strategy', 'general'),
  sectionSummarySchema('land-resources', 'economy'),
  sectionSummarySchema('population', 'economy'),
  sectionSummarySchema('workforce', 'economy'),
  sectionSummarySchema('markets', 'economy'),
  sectionSummarySchema('economic-base', 'economy'),
  sectionSummarySchema('environment', 'society'),
  sectionSummarySchema('quality-of-life', 'society'),
  sectionSummarySchema('transport', 'infrastructure'),
  sectionSummarySchema('utilities', 'infrastructure'),
])

export const economicProfileSectionListSchema = z
  .array(economicProfileSectionSummarySchema)
  .length(12)
  .refine(
    (sections) =>
      new Set(sections.map((section) => section.key)).size ===
      economicProfileSectionKeys.length,
    {
      message: 'Section list must contain every fixed section exactly once.',
    },
  )

export const economicProfileGetCategoryInputSchema = z
  .object({ category: economicProfileCategorySchema })
  .strict()

const publicCategorySchema = <
  const Category extends (typeof economicProfileCategories)[number],
  const Title extends string,
  const Path extends `/economic-profile/${Category}`,
  Section extends z.ZodType,
>(
  category: Category,
  title: Title,
  path: Path,
  section: Section,
  maximumSections: number,
) =>
  z
    .object({
      category: z.literal(category),
      title: z.literal(title),
      path: z.literal(path),
      core: economicProfileCoreProjectionSchema,
      sections: z.array(section).max(maximumSections),
    })
    .strict()

export const economicProfilePublicCategorySchema = z.discriminatedUnion(
  'category',
  [
    publicCategorySchema(
      'general',
      'Загальна інформація',
      '/economic-profile/general',
      z.union([
        economicProfilePublicGeneralSectionSchema,
        economicProfilePublicDescriptionSectionSchema,
        economicProfilePublicStrategySectionSchema,
      ]),
      3,
    ),
    publicCategorySchema(
      'economy',
      'Економіка',
      '/economic-profile/economy',
      z.union([
        economicProfilePublicLandResourcesSectionSchema,
        economicProfilePublicPopulationSectionSchema,
        economicProfilePublicWorkforceSectionSchema,
        economicProfilePublicMarketsSectionSchema,
        economicProfilePublicEconomicBaseSectionSchema,
      ]),
      5,
    ),
    publicCategorySchema(
      'society',
      'Суспільство',
      '/economic-profile/society',
      z.union([
        economicProfilePublicEnvironmentSectionSchema,
        economicProfilePublicQualityOfLifeSectionSchema,
      ]),
      2,
    ),
    publicCategorySchema(
      'infrastructure',
      'Інфраструктура',
      '/economic-profile/infrastructure',
      z.union([
        economicProfilePublicTransportSectionSchema,
        economicProfilePublicUtilitiesSectionSchema,
      ]),
      2,
    ),
  ],
)

export const economicProfileGetSectionInputSchema = z
  .object({ key: economicProfileSectionKeySchema })
  .strict()

const saveSectionSchema = <
  const Key extends (typeof economicProfileSectionKeys)[number],
  Payload extends z.ZodType,
>(
  key: Key,
  payload: Payload,
) =>
  z
    .object({
      key: z.literal(key),
      payloadVersion: z.number().int().min(1).max(32_767),
      expectedRevision: revisionSchema,
      payload,
    })
    .strict()

export const economicProfileSaveSectionInputSchema = z.discriminatedUnion(
  'key',
  [
    saveSectionSchema('general', economicProfileGeneralPayloadSchema),
    saveSectionSchema('description', economicProfileDescriptionPayloadSchema),
    saveSectionSchema('strategy', economicProfileStrategyPayloadSchema),
    saveSectionSchema(
      'land-resources',
      economicProfileLandResourcesPayloadSchema,
    ),
    saveSectionSchema('population', economicProfilePopulationPayloadSchema),
    saveSectionSchema('workforce', economicProfileWorkforcePayloadSchema),
    saveSectionSchema('markets', economicProfileMarketsPayloadSchema),
    saveSectionSchema(
      'economic-base',
      economicProfileEconomicBasePayloadSchema,
    ),
    saveSectionSchema('environment', economicProfileEnvironmentPayloadSchema),
    saveSectionSchema(
      'quality-of-life',
      economicProfileQualityOfLifePayloadSchema,
    ),
    saveSectionSchema('transport', economicProfileTransportPayloadSchema),
    saveSectionSchema('utilities', economicProfileUtilitiesPayloadSchema),
  ],
)

export const economicProfileSetSectionVisibilityInputSchema = z
  .object({
    key: economicProfileSectionKeySchema,
    isVisible: z.boolean(),
    expectedRevision: revisionSchema,
  })
  .strict()

export const economicProfileAssetAttachInputSchema = z
  .object({
    sectionKey: economicProfileSectionKeySchema,
    itemKey: textSchema(200),
    role: economicProfileAssetRoleSchema,
    objectId: identifierSchema,
    position: positionSchema,
    alt: nullableTextSchema(500),
    caption: nullableTextSchema(1_000),
    expectedRevision: revisionSchema,
  })
  .strict()
  .refine(isEconomicProfileAssetTargetValid, {
    message: 'Asset role, section, and item key do not match.',
    path: ['role'],
  })

export const economicProfileAssetMutationOutputSchema = z
  .object({
    asset: economicProfileAssetSchema,
    revision: z.number().int().min(1),
  })
  .strict()

export const economicProfileAssetRemoveInputSchema = z
  .object({
    sectionKey: economicProfileSectionKeySchema,
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const economicProfileAssetRemoveOutputSchema = z
  .object({
    id: identifierSchema,
    revision: z.number().int().min(1),
  })
  .strict()

export const economicProfileAssetReorderInputSchema = z
  .object({
    sectionKey: economicProfileSectionKeySchema,
    itemKey: textSchema(200),
    role: economicProfileAssetRoleSchema,
    orderedAssetIds: z.array(identifierSchema).max(1_000),
    expectedRevision: revisionSchema,
  })
  .strict()
  .refine(
    (input) =>
      new Set(input.orderedAssetIds).size === input.orderedAssetIds.length,
    {
      message: 'Ordered asset IDs must be unique.',
      path: ['orderedAssetIds'],
    },
  )
  .refine(isEconomicProfileAssetTargetValid, {
    message: 'Asset role, section, and item key do not match.',
    path: ['role'],
  })

export const economicProfileAssetReorderOutputSchema = z
  .object({
    assets: z.array(economicProfileAssetSchema).max(1_000),
    revision: z.number().int().min(1),
  })
  .strict()

export const economicProfileAssetUpdateMetadataInputSchema = z
  .object({
    sectionKey: economicProfileSectionKeySchema,
    id: identifierSchema,
    alt: nullableTextSchema(500),
    caption: nullableTextSchema(1_000),
    expectedRevision: revisionSchema,
  })
  .strict()

export type EconomicProfileCategory = z.infer<
  typeof economicProfileCategorySchema
>
export type EconomicProfileSectionKey = z.infer<
  typeof economicProfileSectionKeySchema
>
export type EconomicProfileEducationLevelKey = z.infer<
  typeof economicProfileEducationLevelKeySchema
>
export type EconomicProfileProductionCategoryKey = z.infer<
  typeof economicProfileProductionCategoryKeySchema
>
export type EconomicProfileEducationalInstitutionTypeKey = z.infer<
  typeof economicProfileEducationalInstitutionTypeKeySchema
>
export type EconomicProfileSectionPayload = z.infer<
  typeof economicProfileSectionPayloadSchema
>
export type EconomicProfilePublicSectionPayload = z.infer<
  typeof economicProfilePublicSectionPayloadSchema
>
export type EconomicProfileGeneralPayload = z.infer<
  typeof economicProfileGeneralPayloadSchema
>
export type EconomicProfilePublicGeneralPayload = z.infer<
  typeof economicProfilePublicGeneralPayloadSchema
>
export type EconomicProfileDescriptionPayload = z.infer<
  typeof economicProfileDescriptionPayloadSchema
>
export type EconomicProfileStrategyPayload = z.infer<
  typeof economicProfileStrategyPayloadSchema
>
export type EconomicProfileLandResourcesPayload = z.infer<
  typeof economicProfileLandResourcesPayloadSchema
>
export type EconomicProfilePopulationPayload = z.infer<
  typeof economicProfilePopulationPayloadSchema
>
export type EconomicProfileWorkforcePayload = z.infer<
  typeof economicProfileWorkforcePayloadSchema
>
export type EconomicProfileMarketsPayload = z.infer<
  typeof economicProfileMarketsPayloadSchema
>
export type EconomicProfileEconomicBasePayload = z.infer<
  typeof economicProfileEconomicBasePayloadSchema
>
export type EconomicProfileEnvironmentPayload = z.infer<
  typeof economicProfileEnvironmentPayloadSchema
>
export type EconomicProfileQualityOfLifePayload = z.infer<
  typeof economicProfileQualityOfLifePayloadSchema
>
export type EconomicProfileTransportPayload = z.infer<
  typeof economicProfileTransportPayloadSchema
>
export type EconomicProfileUtilitiesPayload = z.infer<
  typeof economicProfileUtilitiesPayloadSchema
>
export type EconomicProfilePublicDescriptionPayload = z.infer<
  typeof economicProfilePublicDescriptionPayloadSchema
>
export type EconomicProfilePublicStrategyPayload = z.infer<
  typeof economicProfilePublicStrategyPayloadSchema
>
export type EconomicProfilePublicLandResourcesPayload = z.infer<
  typeof economicProfilePublicLandResourcesPayloadSchema
>
export type EconomicProfilePublicPopulationPayload = z.infer<
  typeof economicProfilePublicPopulationPayloadSchema
>
export type EconomicProfilePublicWorkforcePayload = z.infer<
  typeof economicProfilePublicWorkforcePayloadSchema
>
export type EconomicProfilePublicMarketsPayload = z.infer<
  typeof economicProfilePublicMarketsPayloadSchema
>
export type EconomicProfilePublicEconomicBasePayload = z.infer<
  typeof economicProfilePublicEconomicBasePayloadSchema
>
export type EconomicProfilePublicEnvironmentPayload = z.infer<
  typeof economicProfilePublicEnvironmentPayloadSchema
>
export type EconomicProfilePublicQualityOfLifePayload = z.infer<
  typeof economicProfilePublicQualityOfLifePayloadSchema
>
export type EconomicProfilePublicTransportPayload = z.infer<
  typeof economicProfilePublicTransportPayloadSchema
>
export type EconomicProfilePublicUtilitiesPayload = z.infer<
  typeof economicProfilePublicUtilitiesPayloadSchema
>
export type EconomicProfilePublicSection = z.infer<
  typeof economicProfilePublicSectionSchema
>
export type EconomicProfileAdminSection = z.infer<
  typeof economicProfileAdminSectionSchema
>
export type EconomicProfileSectionSummary = z.infer<
  typeof economicProfileSectionSummarySchema
>
export type EconomicProfileSectionList = z.infer<
  typeof economicProfileSectionListSchema
>
export type EconomicProfileCoreProjection = z.infer<
  typeof economicProfileCoreProjectionSchema
>
export type EconomicProfileAsset = z.infer<typeof economicProfileAssetSchema>
export type EconomicProfileAssetRole = z.infer<
  typeof economicProfileAssetRoleSchema
>
export type EconomicProfilePublicAsset = z.infer<
  typeof economicProfilePublicAssetSchema
>
export type EconomicProfilePublicAssetRole = z.infer<
  typeof economicProfilePublicAssetRoleSchema
>
export type EconomicProfileAssetTarget = z.infer<
  typeof economicProfileAssetTargetSchema
>
export type EconomicProfileAssetObject = z.infer<
  typeof economicProfileAssetObjectSchema
>
export type EconomicProfileAddress = z.infer<
  typeof economicProfileAddressSchema
>
export type EconomicProfilePublicCategory = z.infer<
  typeof economicProfilePublicCategorySchema
>
export type EconomicProfileGetCategoryInput = z.infer<
  typeof economicProfileGetCategoryInputSchema
>
export type EconomicProfileGetSectionInput = z.infer<
  typeof economicProfileGetSectionInputSchema
>
export type EconomicProfileSaveSectionInput = z.infer<
  typeof economicProfileSaveSectionInputSchema
>
export type EconomicProfileSetSectionVisibilityInput = z.infer<
  typeof economicProfileSetSectionVisibilityInputSchema
>
export type EconomicProfileAssetAttachInput = z.infer<
  typeof economicProfileAssetAttachInputSchema
>
export type EconomicProfileAssetMutationOutput = z.infer<
  typeof economicProfileAssetMutationOutputSchema
>
export type EconomicProfileAssetAttachOutput =
  EconomicProfileAssetMutationOutput
export type EconomicProfileAssetRemoveInput = z.infer<
  typeof economicProfileAssetRemoveInputSchema
>
export type EconomicProfileAssetRemoveOutput = z.infer<
  typeof economicProfileAssetRemoveOutputSchema
>
export type EconomicProfileAssetReorderInput = z.infer<
  typeof economicProfileAssetReorderInputSchema
>
export type EconomicProfileAssetReorderOutput = z.infer<
  typeof economicProfileAssetReorderOutputSchema
>
export type EconomicProfileAssetUpdateMetadataInput = z.infer<
  typeof economicProfileAssetUpdateMetadataInputSchema
>
export type EconomicProfileAssetUpdateMetadataOutput =
  EconomicProfileAssetMutationOutput

const publicReadErrors = {
  NOT_FOUND: { message: 'Economic Profile is disabled or unavailable.' },
} as const
const adminReadErrors = {
  ...publicReadErrors,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Economic Profile read permission is required.' },
} as const
const writeErrors = {
  ...adminReadErrors,
  BAD_REQUEST: {
    message: 'Economic Profile content or a reference is invalid.',
  },
  NOT_FOUND: { message: 'Economic Profile section or asset was not found.' },
  CONFLICT: { message: 'Economic Profile revision conflict.' },
  INVALID_REFERENCE: {
    message: 'Economic Profile geography or asset reference is invalid.',
  },
  UNSUPPORTED_VERSION: {
    message: 'Economic Profile payload version is not supported.',
  },
  UNSUPPORTED_MEDIA_TYPE: {
    message: 'The selected stored object is not valid for this asset role.',
  },
} as const

export const economicProfileContract = {
  getCategory: oc
    .errors(publicReadErrors)
    .input(economicProfileGetCategoryInputSchema)
    .output(economicProfilePublicCategorySchema),
  admin: {
    listSections: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(economicProfileSectionListSchema),
    getSection: oc
      .errors(adminReadErrors)
      .input(economicProfileGetSectionInputSchema)
      .output(economicProfileAdminSectionSchema),
    saveSection: oc
      .errors(writeErrors)
      .input(economicProfileSaveSectionInputSchema)
      .output(economicProfileAdminSectionSchema),
    setSectionVisibility: oc
      .errors(writeErrors)
      .input(economicProfileSetSectionVisibilityInputSchema)
      .output(economicProfileAdminSectionSchema),
    assets: {
      attach: oc
        .errors(writeErrors)
        .input(economicProfileAssetAttachInputSchema)
        .output(economicProfileAssetMutationOutputSchema),
      remove: oc
        .errors(writeErrors)
        .input(economicProfileAssetRemoveInputSchema)
        .output(economicProfileAssetRemoveOutputSchema),
      reorder: oc
        .errors(writeErrors)
        .input(economicProfileAssetReorderInputSchema)
        .output(economicProfileAssetReorderOutputSchema),
      updateMetadata: oc
        .errors(writeErrors)
        .input(economicProfileAssetUpdateMetadataInputSchema)
        .output(economicProfileAssetMutationOutputSchema),
    },
  },
}

export type EconomicProfileContractClient = ContractRouterClient<
  typeof economicProfileContract
>
