import {
  economicProfileAssetRoleSchema,
  economicProfileSectionKeySchema,
  economicProfileSectionKeys,
} from '@dosvit/contracts/economic-profile'
import { z } from 'zod'

import { economicProfileBeta5BusinessTableNames } from './economic-profile-schema-inventory'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObject = z.string().regex(/^[a-f0-9]{40}$/u)
const timestamp = z.string().datetime({ offset: true })
const legacyId = z.string().min(1).max(500)
const optionalText = (maximum: number) => z.string().max(maximum).nullish()
const optionalInteger = z.number().int().safe().nullish()
const optionalNumber = z.number().finite().nullish()
const position = z.number().int().nonnegative().max(1_000_000)
const sourceItem = {
  id: legacyId,
  position,
  createdAt: timestamp,
  updatedAt: timestamp,
} as const
const translatedItem = {
  ...sourceItem,
  translationId: legacyId,
  translationLang: z.literal('uk'),
} as const

const sourceAddressSchema = z
  .object({
    id: legacyId,
    lat: optionalNumber,
    lon: optionalNumber,
    postcode: optionalText(10_000),
    country: optionalText(10_000),
    country_code: optionalText(10_000),
    city: optionalText(10_000),
    state: optionalText(10_000),
    district: optionalText(10_000),
    street: optionalText(10_000),
    building: optionalText(10_000),
    apartment: optionalText(10_000),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .strict()

const generalContentSchema = z
  .object({
    foundationYear: optionalInteger,
    legalEntitiesNumber: optionalInteger,
    agriculturalSquare: optionalNumber,
    livingSquare: optionalNumber,
    recreationalSquare: optionalNumber,
    forestsSquare: optionalNumber,
    aquaSquare: optionalNumber,
    distanceToRegionalCenter: optionalNumber,
    culturalInstitutionsNumber: optionalInteger,
    educationalInstitutionsNumber: optionalInteger,
    healthcareInstitutionsNumber: optionalInteger,
    entrepreneursNumber: optionalInteger,
  })
  .strict()

const historyTimelineSchema = z
  .object({
    ...translatedItem,
    date: z.string().max(10_000),
    excerpt: optionalText(2_000_000),
    body: optionalText(2_000_000),
    images: z
      .array(
        z
          .object({
            ...sourceItem,
            fileId: legacyId,
          })
          .strict(),
      )
      .max(5),
  })
  .strict()

const brotherCitySchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    country: optionalText(10_000),
    collaboration: optionalText(2_000_000),
    url: optionalText(10_000),
    imageFileId: legacyId.nullish(),
  })
  .strict()

const descriptionContentSchema = z
  .object({
    translationId: legacyId,
    translationLang: z.literal('uk'),
    historicBrief: optionalText(2_000_000),
    traditions: z
      .array(z.object({ position, value: z.string().max(100_000) }).strict())
      .max(500),
    locationDescription: optionalText(2_000_000),
    regionalMeaning: optionalText(2_000_000),
    historyTimeline: z.array(historyTimelineSchema).max(500),
    brotherCities: z.array(brotherCitySchema).max(500),
  })
  .strict()

const tacticSchema = z
  .object({
    ...translatedItem,
    order: optionalInteger,
    title: z.string().max(10_000),
    actions: optionalText(2_000_000),
  })
  .strict()

const strategicTargetSchema = z
  .object({
    ...translatedItem,
    order: optionalInteger,
    title: z.string().max(10_000),
    tactics: z.array(tacticSchema).max(500),
  })
  .strict()

const financialSourceSchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    collaboration: optionalText(2_000_000),
    url: optionalText(10_000),
    logoFileId: legacyId.nullish(),
  })
  .strict()

const strategyContentSchema = z
  .object({
    translationId: legacyId,
    translationLang: z.literal('uk'),
    selfPositioning: optionalText(2_000_000),
    mainValues: z
      .array(z.object({ position, value: z.string().max(100_000) }).strict())
      .max(500),
    economicalActivity: optionalText(2_000_000),
    strategyBriefFileId: legacyId.nullish(),
    economicalDevelopmentFileId: legacyId.nullish(),
    serviceImprovementFileId: legacyId.nullish(),
    targets: z.array(strategicTargetSchema).max(500),
    financialSources: z.array(financialSourceSchema).max(500),
  })
  .strict()

const landGroupSchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    area: optionalNumber,
  })
  .strict()

const landCategorySchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    square: optionalNumber,
    groups: z.array(landGroupSchema).max(500),
  })
  .strict()

const commercialLandSchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    predestination: optionalText(100_000),
    square: optionalNumber,
    no: optionalText(10_000),
    generalPlan: optionalText(100_000),
    possibleElectricPower: optionalInteger,
    possibleGas: z.boolean().nullish(),
  })
  .strict()

const landResourcesContentSchema = z
  .object({
    translationId: legacyId.nullish(),
    translationLang: z.literal('uk').nullish(),
    categories: z.array(landCategorySchema).max(500),
    freeLandFileId: legacyId.nullish(),
    commercial: z.array(commercialLandSchema).max(1_000),
  })
  .strict()

const populationYearSchema = z
  .object({
    ...sourceItem,
    year: optionalInteger,
    number: optionalInteger,
    median: optionalText(10_000),
    density: optionalNumber,
    growth: optionalNumber,
  })
  .strict()

const ageStatSchema = z
  .object({
    ...sourceItem,
    ageGroupId: legacyId,
    from: optionalInteger,
    to: optionalInteger,
    color: optionalText(500),
    malesCount: optionalNumber,
    malesPercent: optionalNumber,
    femalesCount: optionalNumber,
    femalesPercent: optionalNumber,
  })
  .strict()

const unitPopulationSchema = z
  .object({
    ...sourceItem,
    unit: legacyId,
    year: optionalInteger,
    number: optionalInteger,
  })
  .strict()

const populationGroupSchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    percent: optionalNumber,
  })
  .strict()

const migrationYearSchema = z
  .object({
    ...sourceItem,
    year: optionalInteger,
    immigrated: optionalInteger,
    emmigrated: optionalInteger,
    localImmigrated: optionalInteger,
    born: optionalInteger,
    died: optionalInteger,
  })
  .strict()

const migrationDestinationSchema = z
  .object({
    ...translatedItem,
    year: optionalInteger,
    country: optionalText(10_000),
    emmigrated: optionalInteger,
  })
  .strict()

const populationContentSchema = z
  .object({
    translationId: legacyId.nullish(),
    translationLang: z.literal('uk').nullish(),
    demographicTrends: optionalText(2_000_000),
    stats: z.array(populationYearSchema).max(1_000),
    ages: z.array(ageStatSchema).max(100),
    unitsPopulation: z.array(unitPopulationSchema).max(10_000),
    ethnicities: z.array(populationGroupSchema).max(500),
    confessions: z.array(populationGroupSchema).max(500),
    migrationRootId: legacyId.nullish(),
    migrationStats: z.array(migrationYearSchema).max(1_000),
    migrationCountries: z.array(migrationDestinationSchema).max(5_000),
  })
  .strict()

const ableBodiedPopulationSchema = z
  .object({ ...sourceItem, year: optionalInteger, number: optionalInteger })
  .strict()

const employmentAreaSchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    value: optionalInteger,
    percent: optionalNumber,
  })
  .strict()

const workersEducationSchema = z
  .object({
    ...translatedItem,
    alias: optionalText(500),
    education: optionalText(10_000),
    value: optionalInteger,
    percent: optionalNumber,
  })
  .strict()

const unemploymentStatSchema = z
  .object({
    ...sourceItem,
    sex: z.enum(['MALE', 'FEMALE']).nullish(),
    ageGroupId: legacyId.nullish(),
    from: optionalInteger,
    to: optionalInteger,
    value: optionalNumber,
    percent: optionalNumber,
  })
  .strict()

const unemploymentDurationSchema = z
  .object({ ...sourceItem, year: optionalInteger, duration: optionalNumber })
  .strict()

const territorialYearlySchema = z
  .object({
    ...sourceItem,
    year: optionalInteger,
    value: optionalNumber,
    unemployed: optionalInteger,
    activePercent: optionalNumber,
    growthPercent: optionalNumber,
  })
  .strict()

const territorialSeriesSchema = z
  .object({
    ...sourceItem,
    unit: legacyId,
    stats: z.array(territorialYearlySchema).max(1_000),
  })
  .strict()

const employmentSphereSchema = z
  .object({
    ...translatedItem,
    alias: optionalText(500),
    title: optionalText(10_000),
    stats: z
      .array(
        z
          .object({
            ...sourceItem,
            year: optionalInteger,
            value: optionalInteger,
            percent: optionalNumber,
          })
          .strict(),
      )
      .max(1_000),
  })
  .strict()

const workforceContentSchema = z
  .object({
    ableBodiedPopulation: optionalInteger,
    ableBodiedPopulationYearly: z.array(ableBodiedPopulationSchema).max(1_000),
    numberOfWorking: optionalInteger,
    comfortSalary: optionalNumber,
    employmentAreas: z.array(employmentAreaSchema).max(500),
    workersEducation: z.array(workersEducationSchema).max(100),
    dailyMigration: optionalNumber,
    selfEmployed: optionalInteger,
    unemploymentRootId: legacyId.nullish(),
    unemploymentStats: z.array(unemploymentStatSchema).max(500),
    unemploymentMeanDurations: z.array(unemploymentDurationSchema).max(1_000),
    meanSalaries: z.array(territorialSeriesSchema).max(1_000),
    unemploymentByUnit: z.array(territorialSeriesSchema).max(1_000),
    employmentSpheres: z.array(employmentSphereSchema).max(500),
  })
  .strict()

const employerSchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    activityKinds: optionalText(100_000),
    employees: optionalInteger,
    location: sourceAddressSchema.nullish(),
  })
  .strict()

const marketsContentSchema = z
  .object({
    tradingArea: optionalNumber,
    tradingCompanies: optionalInteger,
    localEconomicSupport: optionalText(2_000_000),
    marketsRegistered: optionalInteger,
    registeredMarketsArea: optionalNumber,
    groceryStores: optionalInteger,
    otherStores: optionalInteger,
    entertainmentCenters: optionalInteger,
    supermarkets: optionalInteger,
    caterings: optionalInteger,
    biggestEmployers: z.array(employerSchema).max(1_000),
  })
  .strict()

const yearlyDecimalSchema = z
  .object({ ...sourceItem, year: optionalInteger, value: optionalNumber })
  .strict()

const productionCategorySchema = z
  .object({
    ...translatedItem,
    alias: optionalText(500),
    title: optionalText(10_000),
    stats: z.array(yearlyDecimalSchema).max(1_000),
  })
  .strict()

const investmentSchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    description: optionalText(2_000_000),
    location: sourceAddressSchema.nullish(),
    yearFrom: optionalInteger,
    yearTo: optionalInteger,
    worth: optionalNumber,
    financeTotal: optionalNumber,
    financeDFRR: optionalNumber,
    financeMB: optionalNumber,
    financeOther: optionalNumber,
  })
  .strict()

const businessSchema = z
  .object({
    ...translatedItem,
    category: optionalText(10_000),
    number: optionalInteger,
  })
  .strict()

const exportStatSchema = z
  .object({
    ...translatedItem,
    category: optionalText(10_000),
    year: optionalInteger,
    value: optionalNumber,
  })
  .strict()

const activitySubjectSchema = z
  .object({
    ...translatedItem,
    parentId: legacyId.nullish(),
    title: optionalText(10_000),
    stats: z
      .array(
        z
          .object({
            ...sourceItem,
            year: optionalInteger,
            value: optionalText(10_000),
          })
          .strict(),
      )
      .max(1_000),
  })
  .strict()

const companySchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    employees: optionalInteger,
    location: sourceAddressSchema.nullish(),
  })
  .strict()

const economicBaseContentSchema = z
  .object({
    translationId: legacyId.nullish(),
    translationLang: z.literal('uk').nullish(),
    overview: optionalText(2_000_000),
    forecast: optionalText(2_000_000),
    production: z.array(productionCategorySchema).max(500),
    investements: z.array(investmentSchema).max(1_000),
    businesses: z.array(businessSchema).max(1_000),
    exports: z.array(exportStatSchema).max(1_000),
    subjects: z.array(activitySubjectSchema).max(5_000),
    bigCompanies: z.array(companySchema).max(1_000),
  })
  .strict()

const constructionSchema = z
  .object({
    ...translatedItem,
    type: optionalText(10_000),
    ownershipType: z.enum(['PRIVATE', 'COMMUNAL', 'MIXED']).nullish(),
    objectsCount: optionalInteger,
    averageMeterPrice: optionalNumber,
    ocupied: optionalInteger,
    free: optionalInteger,
    notFinished: optionalInteger,
  })
  .strict()

const housingStockSchema = z
  .object({
    ...sourceItem,
    year: optionalInteger,
    privateHousesOccupied: optionalInteger,
    apartmentHousesOccupied: optionalInteger,
    area: optionalNumber,
    haveWater: optionalNumber,
    haveGas: optionalNumber,
    haveSewerage: optionalNumber,
    haveHeating: optionalNumber,
  })
  .strict()

const environmentContentSchema = z
  .object({
    translationId: legacyId.nullish(),
    translationLang: z.literal('uk').nullish(),
    environmentalStrategy: optionalText(2_000_000),
    commercialBuildDevelopment: z.array(constructionSchema).max(1_000),
    livingBuildDevelopment: z.array(constructionSchema).max(1_000),
    housingStock: z.array(housingStockSchema).max(1_000),
  })
  .strict()

const educationalInstitutionSchema = z
  .object({
    ...translatedItem,
    type: optionalText(10_000),
    number: optionalInteger,
    comment: optionalText(100_000),
  })
  .strict()

const institutionSchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    head: optionalText(10_000),
    phone: optionalText(1_000),
    address: sourceAddressSchema.nullish(),
    clients: optionalInteger,
  })
  .strict()

const financialInstitutionSchema = institutionSchema
  .omit({ clients: true })
  .strict()

const schoolSchema = z
  .object({
    ...translatedItem,
    year: optionalInteger,
    metricTitle: optionalText(10_000),
  })
  .strict()

const culturalInstitutionSchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    capacity: optionalInteger,
    massEvents: optionalText(2_000_000),
  })
  .strict()

const sportsInstitutionSchema = z
  .object({
    ...translatedItem,
    title: optionalText(10_000),
    monthlyVisitors: optionalInteger,
  })
  .strict()

const qualityCountsSchema = z
  .object({
    fireStations: optionalInteger,
    policeStations: optionalInteger,
    emergencyUnits: optionalInteger,
    livingBuildings: optionalInteger,
    osbb: optionalInteger,
    healthcareInstitutions: optionalInteger,
    medicalSocialInstitutions: optionalInteger,
    sanatories: optionalInteger,
    libraries: optionalInteger,
    natureMonuments: optionalInteger,
    architecturalMonuments: optionalInteger,
    stadiums: optionalInteger,
    sportPlaces: optionalInteger,
    gyms: optionalInteger,
    playgrounds: optionalInteger,
    hotels: optionalInteger,
    caterings: optionalInteger,
    museums: optionalInteger,
    historicalMonuments: optionalInteger,
    entertainingEstablishments: optionalInteger,
    massMediaNumber: optionalInteger,
  })
  .strict()

const qualityOfLifeContentSchema = z
  .object({
    educationalInstitutions: z.array(educationalInstitutionSchema).max(500),
    counts: qualityCountsSchema,
    communications: z.array(institutionSchema).max(1_000),
    financials: z.array(financialInstitutionSchema).max(1_000),
    schools: z.array(schoolSchema).max(1_000),
    culturalBuildingsCapacity: z.array(culturalInstitutionSchema).max(1_000),
    sportObjects: z.array(sportsInstitutionSchema).max(1_000),
  })
  .strict()

const stationSchema = z
  .object({
    ...translatedItem,
    name: optionalText(10_000),
    body: optionalText(2_000_000),
  })
  .strict()

const transportContentSchema = z
  .object({
    generalRoadsTotal: optionalNumber,
    generalRigidRoadsTotal: optionalNumber,
    railwayStations: z.array(stationSchema).max(1_000),
    autoStations: z.array(stationSchema).max(1_000),
  })
  .strict()

const waterSchema = z
  .object({
    id: legacyId,
    networkLength: optionalNumber,
    volume: optionalNumber,
    wasteNetworkLength: optionalNumber,
    drinkWaterConsumptionTotal: optionalNumber,
    drinkWaterConsumptionByPopulation: optionalNumber,
    drinkWaterConsumptionByEnterprises: optionalNumber,
    translationId: legacyId.nullish(),
    translationLang: z.literal('uk').nullish(),
    type: optionalText(2_000_000),
    quality: optionalText(2_000_000),
    state: optionalText(2_000_000),
  })
  .strict()

const sewerageSchema = z
  .object({
    id: legacyId,
    volume: optionalNumber,
    networkLength: optionalNumber,
    treatmentPlants: optionalInteger,
    translationId: legacyId.nullish(),
    translationLang: z.literal('uk').nullish(),
    networkState: optionalText(2_000_000),
    treatmentPlantsState: optionalText(2_000_000),
  })
  .strict()

const utilitiesContentSchema = z
  .object({
    translationId: legacyId.nullish(),
    translationLang: z.literal('uk').nullish(),
    waterSupply: waterSchema.nullish(),
    sewerage: sewerageSchema.nullish(),
    heatSupply: z
      .object({
        id: legacyId,
        networkLengthTotal: optionalNumber,
        networkLengthForPopulation: optionalNumber,
        networkLengthForEnterprises: optionalNumber,
      })
      .strict()
      .nullish(),
    electricitySupplyId: legacyId.nullish(),
    electricityConsumption: z
      .array(
        z
          .object({
            ...sourceItem,
            year: optionalInteger,
            kwts: optionalNumber,
          })
          .strict(),
      )
      .max(1_000),
    gasSupply: z
      .object({
        id: legacyId,
        networkLengthTotal: optionalNumber,
        gasifiedHouseholds: optionalInteger,
      })
      .strict()
      .nullish(),
    householdsWithWasteUtilization: optionalNumber,
    wasteSortingStations: optionalInteger,
    wasteUtilization: optionalText(2_000_000),
    wasteGrounds: optionalText(2_000_000),
  })
  .strict()

const sectionEnvelope = <
  Key extends string,
  Root extends string,
  Schema extends z.ZodTypeAny,
>(
  sectionKey: Key,
  sourceRoot: Root,
  content: Schema,
) =>
  z
    .object({
      sectionKey: z.literal(sectionKey),
      sourceRoot: z.literal(sourceRoot),
      sourceRootId: legacyId.nullable(),
      sourceCreatedAt: timestamp.nullable(),
      sourceUpdatedAt: timestamp.nullable(),
      content: content.nullable(),
    })
    .strict()

export const economicProfileSourceSectionSchema = z.discriminatedUnion(
  'sectionKey',
  [
    sectionEnvelope('general', 'General', generalContentSchema),
    sectionEnvelope('description', 'General', descriptionContentSchema),
    sectionEnvelope('strategy', 'General', strategyContentSchema),
    sectionEnvelope('land-resources', 'LandFund', landResourcesContentSchema),
    sectionEnvelope(
      'population',
      'Population+Migration',
      populationContentSchema,
    ),
    sectionEnvelope('workforce', 'WorkForce', workforceContentSchema),
    sectionEnvelope('markets', 'Markets', marketsContentSchema),
    sectionEnvelope('economic-base', 'Basis', economicBaseContentSchema),
    sectionEnvelope('environment', 'Society', environmentContentSchema),
    sectionEnvelope('quality-of-life', 'Society', qualityOfLifeContentSchema),
    sectionEnvelope('transport', 'Infrastructure', transportContentSchema),
    sectionEnvelope('utilities', 'Infrastructure', utilitiesContentSchema),
  ],
)

const sourceObjectSchema = z
  .object({
    storageArea: z.string().min(1).max(500),
    objectKey: z.string().min(1).max(4_096),
    byteSize: z
      .number()
      .int()
      .nonnegative()
      .max(100 * 1024 * 1024),
    sha256: checksum,
    detectedMediaType: z.enum([
      'image/gif',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.oasis.opendocument.text',
    ]),
    snapshotStable: z.literal(true),
  })
  .strict()

const sourceFileSchema = z
  .object({
    id: legacyId,
    path: z.string().min(1).max(4_096),
    filename: z.string().min(1).max(1_024),
    mimetype: z.string().min(1).max(255),
    encoding: z.string().min(1).max(100),
    size: z.number().int().nonnegative().nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
    sourceObject: sourceObjectSchema,
  })
  .strict()

const assetBindingSchema = z
  .object({
    sectionKey: economicProfileSectionKeySchema,
    itemLegacyId: z.string().min(1).max(500),
    role: economicProfileAssetRoleSchema,
    position,
    fileId: legacyId,
    sourceEdgeLegacyId: legacyId.nullish(),
    sourceRelation: z.string().min(1).max(500),
    alt: optionalText(500),
    caption: optionalText(1_000),
  })
  .strict()

const territorialUnitMappingSchema = z
  .object({ legacyId, targetId: z.string().uuid() })
  .strict()

const sourceExceptionSchema = z
  .object({
    table: z.string().min(1).max(200),
    legacyId,
    reason: z.enum([
      'rootless-row',
      'ambiguous-relation',
      'unconnected-file',
      'non-uk-translation',
    ]),
    row: z.json(),
    rowChecksum: checksum,
  })
  .strict()

const rootRowCountsSchema = z
  .object({
    General: z.number().int().min(0).max(1),
    LandFund: z.number().int().min(0).max(1),
    Population: z.number().int().min(0).max(1),
    Migration: z.number().int().min(0).max(1),
    WorkForce: z.number().int().min(0).max(1),
    Markets: z.number().int().min(0).max(1),
    Basis: z.number().int().min(0).max(1),
    Society: z.number().int().min(0).max(1),
    Infrastructure: z.number().int().min(0).max(1),
  })
  .strict()

export const economicProfileSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-economic-profile-export/v1'),
        snapshotKind: z.literal('full'),
        collectorVersion: z.literal('economic-profile-collector/1'),
        snapshotIsolation: z.literal('REPEATABLE READ'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.string().min(1).max(120),
        sourceCommit: gitObject,
        sourceRootTree: gitObject,
        datamodelTreeFingerprint: gitObject,
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        mysqlSessionTimeZone: z.string().min(1).max(100),
        schemaInventoryFingerprint: checksum,
        tableEnvelope: z
          .object({
            format: z.literal('dosvit-prisma1-table-envelope/v1'),
            businessTableNames: z
              .array(z.string().min(1).max(200))
              .length(economicProfileBeta5BusinessTableNames.length),
            businessTableNamesChecksum: checksum,
            rootRowCounts: rootRowCountsSchema,
            snapshotRowsChecksum: checksum,
          })
          .strict(),
        unexpectedBusinessTables: z
          .array(z.string().min(1).max(200))
          .max(1_000),
        abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(1_000),
        contentManifest: z
          .object({
            sectionKeys: z.tuple(
              economicProfileSectionKeys.map((key) => z.literal(key)) as [
                z.ZodLiteral<'general'>,
                z.ZodLiteral<'description'>,
                z.ZodLiteral<'strategy'>,
                z.ZodLiteral<'land-resources'>,
                z.ZodLiteral<'population'>,
                z.ZodLiteral<'workforce'>,
                z.ZodLiteral<'markets'>,
                z.ZodLiteral<'economic-base'>,
                z.ZodLiteral<'environment'>,
                z.ZodLiteral<'quality-of-life'>,
                z.ZodLiteral<'transport'>,
                z.ZodLiteral<'utilities'>,
              ],
            ),
            sectionCount: z.literal(12),
            sectionsChecksum: checksum,
          })
          .strict(),
        assetManifest: z
          .object({
            fileCount: z.number().int().nonnegative(),
            bindingCount: z.number().int().nonnegative(),
            totalBytes: z
              .number()
              .int()
              .nonnegative()
              .max(Number.MAX_SAFE_INTEGER),
            filesChecksum: checksum,
            bindingsChecksum: checksum,
          })
          .strict(),
        referenceManifest: z
          .object({
            territorialUnitMappingCount: z.number().int().nonnegative(),
            territorialUnitMappingsChecksum: checksum,
          })
          .strict(),
        exceptionManifest: z
          .object({
            count: z.number().int().nonnegative(),
            checksum,
          })
          .strict(),
      })
      .strict(),
    sections: z.array(economicProfileSourceSectionSchema).length(12),
    assets: z
      .object({
        files: z.array(sourceFileSchema).max(100_000),
        bindings: z.array(assetBindingSchema).max(200_000),
      })
      .strict(),
    territorialUnitMappings: z.array(territorialUnitMappingSchema).max(100_000),
    exceptions: z.array(sourceExceptionSchema).max(100_000),
  })
  .strict()

export type EconomicProfileSourceExport = z.infer<
  typeof economicProfileSourceExportSchema
>
export type EconomicProfileSourceSection = z.infer<
  typeof economicProfileSourceSectionSchema
>
export type EconomicProfileSourceFile =
  EconomicProfileSourceExport['assets']['files'][number]
export type EconomicProfileSourceAssetBinding =
  EconomicProfileSourceExport['assets']['bindings'][number]
