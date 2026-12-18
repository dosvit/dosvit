import { oc } from '@orpc/contract'
import { z } from 'zod'

const featureKeySchema = z.string().min(1).max(80)
const platformNavigationOrderSchema = z
  .number()
  .int()
  .min(-2_147_483_648)
  .max(2_147_483_647)

export const platformBootstrapInputSchema = z.object({}).strict()

export const platformFeatureManagementPermission =
  'municipality-features:manage' as const
export const platformOperatorPermission = 'platform:operate' as const

export const platformFeatureListInputSchema = z.object({}).strict()

export const platformFeatureStateSchema = z
  .object({
    key: featureKeySchema,
    enabled: z.boolean(),
    navigationEnabled: z.boolean(),
    navigationOrder: platformNavigationOrderSchema,
    adminNavigationEnabled: z.boolean(),
    extendedNavigationEnabled: z.boolean(),
    extendedNavigationOrder: platformNavigationOrderSchema.nullable(),
    isDefault: z.boolean(),
    revision: z.number().int().min(1).nullable(),
  })
  .strict()

export const platformFeatureListSchema = z
  .object({
    defaultFeatureKey: featureKeySchema,
    features: z.array(platformFeatureStateSchema),
  })
  .strict()

export const platformFeatureSetEnabledInputSchema = z
  .object({
    featureKey: featureKeySchema,
    enabled: z.boolean(),
    expectedRevision: z.number().int().min(1).nullable(),
  })
  .strict()

const platformFeatureConfigureNavigationShape = {
  featureKey: featureKeySchema,
  navigationEnabled: z.boolean(),
  navigationOrder: platformNavigationOrderSchema,
  adminNavigationEnabled: z.boolean(),
  setAsDefault: z.boolean(),
  expectedRevision: z.number().int().min(1).nullable(),
} as const

export const platformFeatureConfigureNavigationInputSchema =
  z.discriminatedUnion('extendedNavigationEnabled', [
    z
      .object({
        ...platformFeatureConfigureNavigationShape,
        extendedNavigationEnabled: z.literal(true),
        extendedNavigationOrder: platformNavigationOrderSchema,
      })
      .strict(),
    z
      .object({
        ...platformFeatureConfigureNavigationShape,
        extendedNavigationEnabled: z.literal(false),
        extendedNavigationOrder: z.null(),
      })
      .strict(),
  ])

export const platformGeographySchema = z
  .object({
    territorialUnits: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            label: z.string().trim().min(1).max(300),
            kind: z.string().trim().min(1).max(100).nullable(),
          })
          .strict(),
      )
      .max(1_000),
  })
  .strict()

export const platformLegacyRouteSchema = z
  .object({
    fromPath: z
      .string()
      .min(2)
      .max(2_048)
      .regex(/^\/(?!\/)[^?#]*$/u),
    featureKey: featureKeySchema,
    toPath: z
      .string()
      .min(1)
      .max(2_048)
      .regex(/^\/(?!\/)[^?#]*$/u),
  })
  .strict()

export const platformLegacyRedirectInputSchema = z
  .object({ fromPath: platformLegacyRouteSchema.shape.fromPath })
  .strict()

export const platformLegacyRedirectSchema = z
  .object({
    redirect: platformLegacyRouteSchema.nullable(),
  })
  .strict()

export const platformBootstrapSchema = z
  .object({
    municipality: z
      .object({
        id: z.string().uuid(),
        key: z.string().min(1).max(80),
        name: z.string().min(1),
        shortName: z.string().min(1),
        regionName: z.string().min(1),
        timezone: z.string().min(1).max(80),
        locale: z.literal('uk-UA'),
        theme: z.string().min(1).max(40),
        hostname: z.string().min(1).max(253),
        organizationId: z.string().min(1).max(80).nullable(),
        branding: z
          .object({
            metaTitle: z.string().trim().min(1).max(300).nullable(),
            metaDescription: z.string().trim().min(1).max(1_000).nullable(),
            logoUrl: z.string().url().max(4_096).nullable(),
            shareImageUrl: z.string().url().max(4_096).nullable(),
          })
          .strict(),
      })
      .strict(),
    navigation: z
      .object({
        menuEnabled: z.boolean(),
        defaultFeatureKey: featureKeySchema,
        enabledFeatures: z.array(
          z
            .object({
              key: featureKeySchema,
              navigationEnabled: z.boolean(),
              navigationOrder: platformNavigationOrderSchema,
              adminNavigationEnabled: z.boolean(),
              extendedNavigationEnabled: z.boolean(),
              extendedNavigationOrder: platformNavigationOrderSchema.nullable(),
            })
            .strict(),
        ),
      })
      .strict(),
  })
  .strict()

export type PlatformBootstrapInput = z.infer<
  typeof platformBootstrapInputSchema
>
export type PlatformBootstrap = z.infer<typeof platformBootstrapSchema>
export type PlatformFeatureState = z.infer<typeof platformFeatureStateSchema>
export type PlatformFeatureList = z.infer<typeof platformFeatureListSchema>
export type PlatformFeatureSetEnabledInput = z.infer<
  typeof platformFeatureSetEnabledInputSchema
>
export type PlatformFeatureConfigureNavigationInput = z.infer<
  typeof platformFeatureConfigureNavigationInputSchema
>
export type PlatformGeography = z.infer<typeof platformGeographySchema>
export type PlatformLegacyRoute = z.infer<typeof platformLegacyRouteSchema>

const platformIdentifierSchema = z.string().uuid()
const platformTimestampSchema = z.string().datetime({ offset: true })
const platformNullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()
const platformMunicipalityKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u)
const platformHostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(253)
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u,
  )
const postgresIdentifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(63)
  .regex(/^[a-z][a-z0-9_]*$/u)
const municipalityDatabaseStatusSchema = z.enum([
  'missing',
  'provisioning',
  'ready',
  'failed',
  'disabled',
])

const reservedPostgresDatabaseNames = new Set([
  'postgres',
  'template0',
  'template1',
])

export const platformMunicipalityDatabaseTargetSchema = z
  .object({
    clusterKey: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/u),
    databaseName: postgresIdentifierSchema,
    databaseOwner: postgresIdentifierSchema,
    databaseRole: postgresIdentifierSchema,
  })
  .strict()
  .superRefine((database, context) => {
    // PostgreSQL commonly uses the same identifier for a database and its
    // runtime login. The privilege boundary that must stay distinct is the
    // owner role versus the restricted application role.
    if (database.databaseOwner === database.databaseRole) {
      context.addIssue({
        code: 'custom',
        message: 'Owner and runtime role identifiers must differ.',
      })
    }
    if (reservedPostgresDatabaseNames.has(database.databaseName)) {
      context.addIssue({
        code: 'custom',
        path: ['databaseName'],
        message: 'A PostgreSQL maintenance database cannot be a tenant target.',
      })
    }
    for (const field of [
      'databaseName',
      'databaseOwner',
      'databaseRole',
    ] as const) {
      if (database[field].startsWith('pg_')) {
        context.addIssue({
          code: 'custom',
          path: [field],
          message: 'PostgreSQL system identifiers cannot be tenant targets.',
        })
      }
    }
  })

export const platformMunicipalityDomainSchema = z
  .object({
    id: platformIdentifierSchema,
    hostname: platformHostnameSchema,
    isPrimary: z.boolean(),
  })
  .strict()

const platformMunicipalityDomainWriteSchema = z
  .object({
    hostname: platformHostnameSchema,
    isPrimary: z.boolean(),
  })
  .strict()

const platformMunicipalityDomainsWriteSchema = z
  .array(platformMunicipalityDomainWriteSchema)
  .min(1)
  .max(20)
  .superRefine((domains, context) => {
    if (domains.filter((domain) => domain.isPrimary).length !== 1) {
      context.addIssue({
        code: 'custom',
        message: 'Exactly one municipality domain must be primary.',
      })
    }
    const hostnames = domains.map((domain) => domain.hostname)
    if (new Set(hostnames).size !== hostnames.length) {
      context.addIssue({
        code: 'custom',
        message: 'Municipality hostnames must be unique.',
      })
    }
  })

export const platformMunicipalityBrandingRecordSchema = z
  .object({
    metaTitle: platformNullableText(300),
    metaDescription: platformNullableText(1_000),
    logoObjectId: platformIdentifierSchema.nullable(),
    shareImageObjectId: platformIdentifierSchema.nullable(),
  })
  .strict()

export const platformTerritorialUnitAdministrationSchema = z
  .object({
    id: platformIdentifierSchema,
    districtId: platformIdentifierSchema,
    settlementTypeId: platformIdentifierSchema,
    name: z.string().trim().min(1).max(300),
    legacySlug: z.string().trim().min(1).max(300),
    areaSquareKilometers: z.number().finite().nonnegative().nullable(),
    population: z.number().int().nonnegative().max(2_147_483_647).nullable(),
    isAdministrativeCenter: z.boolean(),
    updatedAt: platformTimestampSchema,
  })
  .strict()

export const platformMunicipalityAdministrationSummarySchema = z
  .object({
    id: platformIdentifierSchema,
    key: platformMunicipalityKeySchema,
    name: z.string().trim().min(1).max(500),
    shortName: z.string().trim().min(1).max(300),
    regionName: z.string().trim().min(1).max(300),
    primaryHostname: platformHostnameSchema.nullable(),
    organizationId: z.string().trim().min(1).max(80).nullable(),
    databaseStatus: municipalityDatabaseStatusSchema,
    isTest: z.boolean(),
    updatedAt: platformTimestampSchema,
  })
  .strict()

export const platformMunicipalityAdministrationDetailSchema = z
  .object({
    municipality: platformMunicipalityAdministrationSummarySchema.extend({
      timezone: z.string().trim().min(1).max(80),
      theme: z.string().trim().min(1).max(40),
      defaultFeatureKey: featureKeySchema,
      menuEnabled: z.boolean(),
    }),
    domains: z.array(platformMunicipalityDomainSchema).max(20),
    database: platformMunicipalityDatabaseTargetSchema
      .safeExtend({
        status: municipalityDatabaseStatusSchema.exclude(['missing']),
      })
      .nullable(),
    branding: platformMunicipalityBrandingRecordSchema,
    geography: z
      .object({
        regionId: platformIdentifierSchema.nullable(),
        administrativeCenterId: platformIdentifierSchema.nullable(),
      })
      .strict(),
    territorialUnits: z
      .array(platformTerritorialUnitAdministrationSchema)
      .max(2_000),
  })
  .strict()

export const platformMunicipalityAdministrationListInputSchema = z
  .object({
    query: z.string().trim().max(200).default(''),
    page: z.number().int().min(1).max(100_000).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
  })
  .strict()

export const platformMunicipalityAdministrationListSchema = z
  .object({
    items: z.array(platformMunicipalityAdministrationSummarySchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(50),
    total: z.number().int().min(0),
  })
  .strict()

export const platformMunicipalityAdministrationGetInputSchema = z
  .object({ municipalityId: platformIdentifierSchema })
  .strict()

const platformMunicipalityCoreWriteFields = {
  key: platformMunicipalityKeySchema,
  name: z.string().trim().min(1).max(500),
  shortName: z.string().trim().min(1).max(300),
  regionName: z.string().trim().min(1).max(300),
  timezone: z.string().trim().min(1).max(80),
  theme: z.string().trim().min(1).max(40),
  defaultFeatureKey: featureKeySchema,
  organizationId: z.string().trim().min(1).max(80).nullable(),
  menuEnabled: z.boolean(),
  isTest: z.boolean(),
} as const

export const platformMunicipalityAdministrationCreateInputSchema = z
  .object({
    ...platformMunicipalityCoreWriteFields,
    primaryHostname: platformHostnameSchema,
    database: platformMunicipalityDatabaseTargetSchema,
    branding: platformMunicipalityBrandingRecordSchema,
    regionId: platformIdentifierSchema.nullable(),
  })
  .strict()

export const platformMunicipalityDatabaseRegistrationInputSchema = z
  .object({
    municipalityId: platformIdentifierSchema,
    database: platformMunicipalityDatabaseTargetSchema,
  })
  .strict()

export const platformMunicipalityDatabaseRegistrationSchema = z
  .object({
    outcome: z.enum(['registered', 'unchanged']),
    municipality: platformMunicipalityAdministrationDetailSchema,
  })
  .strict()

export const platformMunicipalityAdministrationUpdateInputSchema = z
  .object({
    municipalityId: platformIdentifierSchema,
    expectedUpdatedAt: platformTimestampSchema,
    ...platformMunicipalityCoreWriteFields,
  })
  .strict()

export const platformMunicipalityDomainsUpdateInputSchema = z
  .object({
    municipalityId: platformIdentifierSchema,
    expectedUpdatedAt: platformTimestampSchema,
    domains: platformMunicipalityDomainsWriteSchema,
  })
  .strict()

export const platformMunicipalityBrandingUpdateInputSchema = z
  .object({
    municipalityId: platformIdentifierSchema,
    expectedUpdatedAt: platformTimestampSchema,
    branding: platformMunicipalityBrandingRecordSchema,
  })
  .strict()

export const platformMunicipalityGeographyUpdateInputSchema = z
  .object({
    municipalityId: platformIdentifierSchema,
    expectedUpdatedAt: platformTimestampSchema,
    regionId: platformIdentifierSchema.nullable(),
    administrativeCenterId: platformIdentifierSchema.nullable(),
  })
  .strict()
  .refine(
    (value) => value.regionId !== null || value.administrativeCenterId === null,
    {
      message: 'An administrative center requires a region.',
      path: ['administrativeCenterId'],
    },
  )

export const platformTerritorialUnitUpsertInputSchema = z
  .object({
    municipalityId: platformIdentifierSchema,
    expectedUpdatedAt: platformTimestampSchema,
    id: platformIdentifierSchema.nullable(),
    districtId: platformIdentifierSchema,
    settlementTypeId: platformIdentifierSchema,
    name: z.string().trim().min(1).max(300),
    legacySlug: z.string().trim().min(1).max(300),
    areaSquareKilometers: z.number().finite().nonnegative().nullable(),
    population: z.number().int().nonnegative().max(2_147_483_647).nullable(),
  })
  .strict()

export const platformTerritorialUnitRemoveInputSchema = z
  .object({
    municipalityId: platformIdentifierSchema,
    expectedUpdatedAt: platformTimestampSchema,
    territorialUnitId: platformIdentifierSchema,
  })
  .strict()

export const platformGeographyReferenceDataSchema = z
  .object({
    regions: z.array(
      z
        .object({ id: platformIdentifierSchema, name: z.string().min(1) })
        .strict(),
    ),
    districts: z.array(
      z
        .object({
          id: platformIdentifierSchema,
          regionId: platformIdentifierSchema,
          name: z.string().min(1),
        })
        .strict(),
    ),
    settlementTypes: z.array(
      z
        .object({ id: platformIdentifierSchema, name: z.string().min(1) })
        .strict(),
    ),
  })
  .strict()

export type PlatformMunicipalityAdministrationSummary = z.output<
  typeof platformMunicipalityAdministrationSummarySchema
>
export type PlatformMunicipalityAdministrationDetail = z.output<
  typeof platformMunicipalityAdministrationDetailSchema
>
export type PlatformMunicipalityAdministrationListInput = z.input<
  typeof platformMunicipalityAdministrationListInputSchema
>
export type PlatformMunicipalityAdministrationCreateInput = z.input<
  typeof platformMunicipalityAdministrationCreateInputSchema
>
export type PlatformMunicipalityDatabaseRegistrationInput = z.input<
  typeof platformMunicipalityDatabaseRegistrationInputSchema
>
export type PlatformMunicipalityDatabaseRegistration = z.output<
  typeof platformMunicipalityDatabaseRegistrationSchema
>
export type PlatformMunicipalityAdministrationUpdateInput = z.input<
  typeof platformMunicipalityAdministrationUpdateInputSchema
>
export type PlatformMunicipalityDomainsUpdateInput = z.input<
  typeof platformMunicipalityDomainsUpdateInputSchema
>
export type PlatformMunicipalityBrandingUpdateInput = z.input<
  typeof platformMunicipalityBrandingUpdateInputSchema
>
export type PlatformMunicipalityGeographyUpdateInput = z.input<
  typeof platformMunicipalityGeographyUpdateInputSchema
>
export type PlatformTerritorialUnitUpsertInput = z.input<
  typeof platformTerritorialUnitUpsertInputSchema
>
export type PlatformTerritorialUnitRemoveInput = z.input<
  typeof platformTerritorialUnitRemoveInputSchema
>

const platformAdministrationErrors = {
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Platform operator permission is required.' },
} as const

const platformAdministrationMutationErrors = {
  ...platformAdministrationErrors,
  NOT_FOUND: { message: 'The platform registry record was not found.' },
  CONFLICT: {
    message: 'The platform registry record changed or is no longer unique.',
  },
  BAD_REQUEST: { message: 'The geography reference is invalid.' },
} as const

const platformDatabaseRegistrationErrors = {
  ...platformAdministrationErrors,
  NOT_FOUND: { message: 'The platform registry record was not found.' },
  CONFLICT: {
    message: 'A different tenant database target is already registered.',
  },
  BAD_REQUEST: { message: 'The tenant database target is unsafe.' },
} as const

const platformFeatureAdministrationErrors = {
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: {
    message: 'Municipality feature management permission is required.',
  },
} as const

export const platformContract = {
  bootstrap: oc
    .input(platformBootstrapInputSchema)
    .output(platformBootstrapSchema),
  geography: oc
    .input(platformBootstrapInputSchema)
    .output(platformGeographySchema),
  legacyRedirect: oc
    .input(platformLegacyRedirectInputSchema)
    .output(platformLegacyRedirectSchema),
  features: {
    list: oc
      .errors(platformFeatureAdministrationErrors)
      .input(platformFeatureListInputSchema)
      .output(platformFeatureListSchema),
    setEnabled: oc
      .errors({
        ...platformFeatureAdministrationErrors,
        NOT_FOUND: { message: 'The compiled feature is unavailable.' },
        CONFLICT: {
          message:
            'Feature state changed concurrently or the last enabled feature cannot be disabled.',
        },
      })
      .input(platformFeatureSetEnabledInputSchema)
      .output(platformFeatureListSchema),
    configureNavigation: oc
      .errors({
        ...platformFeatureAdministrationErrors,
        NOT_FOUND: { message: 'The compiled feature is unavailable.' },
        CONFLICT: {
          message:
            'Feature state changed concurrently or a disabled feature cannot become the default.',
        },
      })
      .input(platformFeatureConfigureNavigationInputSchema)
      .output(platformFeatureListSchema),
  },
  administration: {
    list: oc
      .errors(platformAdministrationErrors)
      .input(platformMunicipalityAdministrationListInputSchema)
      .output(platformMunicipalityAdministrationListSchema),
    get: oc
      .errors({
        ...platformAdministrationErrors,
        NOT_FOUND: { message: 'The municipality was not found.' },
      })
      .input(platformMunicipalityAdministrationGetInputSchema)
      .output(platformMunicipalityAdministrationDetailSchema),
    referenceData: oc
      .errors(platformAdministrationErrors)
      .input(platformBootstrapInputSchema)
      .output(platformGeographyReferenceDataSchema),
    create: oc
      .errors(platformAdministrationMutationErrors)
      .input(platformMunicipalityAdministrationCreateInputSchema)
      .output(platformMunicipalityAdministrationDetailSchema),
    registerDatabase: oc
      .errors(platformDatabaseRegistrationErrors)
      .input(platformMunicipalityDatabaseRegistrationInputSchema)
      .output(platformMunicipalityDatabaseRegistrationSchema),
    update: oc
      .errors(platformAdministrationMutationErrors)
      .input(platformMunicipalityAdministrationUpdateInputSchema)
      .output(platformMunicipalityAdministrationDetailSchema),
    updateDomains: oc
      .errors(platformAdministrationMutationErrors)
      .input(platformMunicipalityDomainsUpdateInputSchema)
      .output(platformMunicipalityAdministrationDetailSchema),
    updateBranding: oc
      .errors(platformAdministrationMutationErrors)
      .input(platformMunicipalityBrandingUpdateInputSchema)
      .output(platformMunicipalityAdministrationDetailSchema),
    updateGeography: oc
      .errors(platformAdministrationMutationErrors)
      .input(platformMunicipalityGeographyUpdateInputSchema)
      .output(platformMunicipalityAdministrationDetailSchema),
    upsertTerritorialUnit: oc
      .errors(platformAdministrationMutationErrors)
      .input(platformTerritorialUnitUpsertInputSchema)
      .output(platformMunicipalityAdministrationDetailSchema),
    removeTerritorialUnit: oc
      .errors(platformAdministrationMutationErrors)
      .input(platformTerritorialUnitRemoveInputSchema)
      .output(platformMunicipalityAdministrationDetailSchema),
  },
}
