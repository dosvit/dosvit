import {
  type PlatformMunicipalityAdministrationCreateInput,
  type PlatformMunicipalityAdministrationDetail,
  type PlatformMunicipalityAdministrationListInput,
  type PlatformMunicipalityAdministrationSummary,
  type PlatformMunicipalityAdministrationUpdateInput,
  type PlatformMunicipalityBrandingUpdateInput,
  type PlatformMunicipalityDatabaseRegistrationInput,
  type PlatformMunicipalityDomainsUpdateInput,
  type PlatformMunicipalityGeographyUpdateInput,
  type PlatformTerritorialUnitRemoveInput,
  type PlatformTerritorialUnitUpsertInput,
  platformMunicipalityAdministrationCreateInputSchema,
  platformMunicipalityAdministrationListInputSchema,
  platformMunicipalityAdministrationUpdateInputSchema,
  platformMunicipalityBrandingUpdateInputSchema,
  platformMunicipalityDatabaseRegistrationInputSchema,
  platformMunicipalityDomainsUpdateInputSchema,
  platformMunicipalityGeographyUpdateInputSchema,
  platformTerritorialUnitRemoveInputSchema,
  platformTerritorialUnitUpsertInputSchema,
} from '@dosvit/contracts/platform'
import { and, asc, count, eq, ilike, or, type SQL, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { z } from 'zod'

import {
  municipalities,
  municipalityBranding,
  municipalityDomains,
  municipalityGeography,
  platformAuditEvents,
  regions,
  settlementTypes,
  tenantDatabases,
  territorialDistricts,
  territorialUnits,
} from './schema'

export const platformAdministrationMutationSchema = z
  .object({
    actor: z
      .object({
        id: z.uuid(),
        subject: z.string().trim().min(1).max(255),
        organizationId: z.string().trim().min(1).max(80),
        displayName: z.string().trim().min(1).max(500).nullable(),
      })
      .strict(),
    requestId: z.string().trim().min(1).max(128),
    occurredAt: z.date(),
  })
  .strict()

export type PlatformAdministrationMutation = z.input<
  typeof platformAdministrationMutationSchema
>

export type PlatformGeographyReferenceData = {
  readonly regions: { readonly id: string; readonly name: string }[]
  readonly districts: {
    readonly id: string
    readonly regionId: string
    readonly name: string
  }[]
  readonly settlementTypes: {
    readonly id: string
    readonly name: string
  }[]
}

export type PlatformAdministrationMutationResult =
  | {
      readonly kind: 'updated'
      readonly value: PlatformMunicipalityAdministrationDetail
    }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'invalid-reference' }

export type PlatformDatabaseRegistrationResult =
  | {
      readonly kind: 'registered'
      readonly value: PlatformMunicipalityAdministrationDetail
    }
  | {
      readonly kind: 'unchanged'
      readonly value: PlatformMunicipalityAdministrationDetail
    }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'invalid-database-target' }

export type PlatformAdministrationRepository = {
  readonly list: (
    input: PlatformMunicipalityAdministrationListInput,
  ) => Promise<{
    readonly items: PlatformMunicipalityAdministrationSummary[]
    readonly page: number
    readonly pageSize: number
    readonly total: number
  }>
  readonly get: (
    municipalityId: string,
  ) => Promise<PlatformMunicipalityAdministrationDetail | null>
  readonly referenceData: () => Promise<PlatformGeographyReferenceData>
  readonly create: (
    input: PlatformMunicipalityAdministrationCreateInput,
    mutation: PlatformAdministrationMutation,
  ) => Promise<PlatformAdministrationMutationResult>
  readonly registerDatabase: (
    input: PlatformMunicipalityDatabaseRegistrationInput,
    mutation: PlatformAdministrationMutation,
  ) => Promise<PlatformDatabaseRegistrationResult>
  readonly update: (
    input: PlatformMunicipalityAdministrationUpdateInput,
    mutation: PlatformAdministrationMutation,
  ) => Promise<PlatformAdministrationMutationResult>
  readonly updateDomains: (
    input: PlatformMunicipalityDomainsUpdateInput,
    mutation: PlatformAdministrationMutation,
  ) => Promise<PlatformAdministrationMutationResult>
  readonly updateBranding: (
    input: PlatformMunicipalityBrandingUpdateInput,
    mutation: PlatformAdministrationMutation,
  ) => Promise<PlatformAdministrationMutationResult>
  readonly updateGeography: (
    input: PlatformMunicipalityGeographyUpdateInput,
    mutation: PlatformAdministrationMutation,
  ) => Promise<PlatformAdministrationMutationResult>
  readonly upsertTerritorialUnit: (
    input: PlatformTerritorialUnitUpsertInput,
    mutation: PlatformAdministrationMutation,
  ) => Promise<PlatformAdministrationMutationResult>
  readonly removeTerritorialUnit: (
    input: PlatformTerritorialUnitRemoveInput,
    mutation: PlatformAdministrationMutation,
  ) => Promise<PlatformAdministrationMutationResult>
}

type PlatformDatabase = NodePgDatabase<Record<string, never>>
type PlatformTransaction = Parameters<
  Parameters<PlatformDatabase['transaction']>[0]
>[0]

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === '23505'

const nextUpdatedAt = (current: Date, requested: Date): Date =>
  new Date(Math.max(requested.getTime(), current.getTime() + 1))

const expectedMatches = (current: Date, expected: string): boolean =>
  current.toISOString() === expected

const primarySelection = {
  id: municipalities.id,
  key: municipalities.key,
  name: municipalities.name,
  shortName: municipalities.shortName,
  regionName: municipalities.regionName,
  timezone: municipalities.timezone,
  theme: municipalities.theme,
  defaultFeatureKey: municipalities.defaultFeatureKey,
  organizationId: municipalities.logtoOrganizationId,
  menuEnabled: municipalities.menuEnabled,
  isTest: municipalities.isTest,
  municipalityUpdatedAt: municipalities.updatedAt,
  primaryHostname: municipalityDomains.hostname,
  clusterKey: tenantDatabases.clusterKey,
  databaseName: tenantDatabases.databaseName,
  databaseOwner: tenantDatabases.databaseOwner,
  databaseRole: tenantDatabases.databaseRole,
  databaseStatus: tenantDatabases.status,
  metaTitle: municipalityBranding.metaTitle,
  metaDescription: municipalityBranding.metaDescription,
  logoObjectId: municipalityBranding.logoObjectId,
  shareImageObjectId: municipalityBranding.shareImageObjectId,
  geographyRegionId: municipalityGeography.regionId,
  administrativeCenterId: municipalityGeography.administrativeCenterId,
} as const

const summaryFrom = (row: {
  readonly id: string
  readonly key: string
  readonly name: string
  readonly shortName: string
  readonly regionName: string
  readonly primaryHostname: string | null
  readonly organizationId: string | null
  readonly databaseStatus:
    | 'provisioning'
    | 'ready'
    | 'failed'
    | 'disabled'
    | null
  readonly isTest: boolean
  readonly municipalityUpdatedAt: Date
}): PlatformMunicipalityAdministrationSummary => ({
  id: row.id,
  key: row.key,
  name: row.name,
  shortName: row.shortName,
  regionName: row.regionName,
  primaryHostname: row.primaryHostname,
  organizationId: row.organizationId,
  databaseStatus: row.databaseStatus ?? 'missing',
  isTest: row.isTest,
  updatedAt: row.municipalityUpdatedAt.toISOString(),
})

export const createPlatformAdministrationRepository = (
  database: PlatformDatabase,
): PlatformAdministrationRepository => {
  const primaryQuery = (session: Pick<PlatformDatabase, 'select'>) =>
    session
      .select(primarySelection)
      .from(municipalities)
      .leftJoin(
        municipalityDomains,
        and(
          eq(municipalityDomains.municipalityId, municipalities.id),
          eq(municipalityDomains.isPrimary, true),
        ),
      )
      .leftJoin(
        tenantDatabases,
        eq(tenantDatabases.municipalityId, municipalities.id),
      )
      .leftJoin(
        municipalityBranding,
        eq(municipalityBranding.municipalityId, municipalities.id),
      )
      .leftJoin(
        municipalityGeography,
        eq(municipalityGeography.municipalityId, municipalities.id),
      )

  const get = async (
    rawMunicipalityId: string,
    session: PlatformDatabase | PlatformTransaction = database,
  ): Promise<PlatformMunicipalityAdministrationDetail | null> => {
    const municipalityId = z.uuid().parse(rawMunicipalityId)
    const [row] = await primaryQuery(session)
      .where(eq(municipalities.id, municipalityId))
      .limit(1)
    if (!row) return null

    const [domainRows, unitRows] = await Promise.all([
      session
        .select({
          id: municipalityDomains.id,
          hostname: municipalityDomains.hostname,
          isPrimary: municipalityDomains.isPrimary,
        })
        .from(municipalityDomains)
        .where(eq(municipalityDomains.municipalityId, municipalityId))
        .orderBy(asc(municipalityDomains.hostname)),
      session
        .select({
          id: territorialUnits.id,
          districtId: territorialUnits.districtId,
          settlementTypeId: territorialUnits.settlementTypeId,
          name: territorialUnits.name,
          legacySlug: territorialUnits.legacySlug,
          areaSquareKilometers: territorialUnits.areaSquareKilometers,
          population: territorialUnits.population,
          updatedAt: territorialUnits.updatedAt,
        })
        .from(territorialUnits)
        .where(eq(territorialUnits.municipalityId, municipalityId))
        .orderBy(asc(territorialUnits.name), asc(territorialUnits.id)),
    ])

    let databaseRoute: PlatformMunicipalityAdministrationDetail['database'] =
      null
    if (row.databaseStatus !== null) {
      const { clusterKey, databaseName, databaseOwner, databaseRole } = row
      if (
        clusterKey === null ||
        databaseName === null ||
        databaseOwner === null ||
        databaseRole === null
      ) {
        throw new Error('Platform tenant database route is incomplete.')
      }
      databaseRoute = {
        clusterKey,
        databaseName,
        databaseOwner,
        databaseRole,
        status: row.databaseStatus,
      }
    }

    return {
      municipality: {
        ...summaryFrom(row),
        timezone: row.timezone,
        theme: row.theme,
        defaultFeatureKey: row.defaultFeatureKey,
        menuEnabled: row.menuEnabled,
      },
      domains: domainRows,
      database: databaseRoute,
      branding: {
        metaTitle: row.metaTitle,
        metaDescription: row.metaDescription,
        logoObjectId: row.logoObjectId,
        shareImageObjectId: row.shareImageObjectId,
      },
      geography: {
        regionId: row.geographyRegionId,
        administrativeCenterId: row.administrativeCenterId,
      },
      territorialUnits: unitRows.map((unit) => ({
        ...unit,
        isAdministrativeCenter: row.administrativeCenterId === unit.id,
        updatedAt: unit.updatedAt.toISOString(),
      })),
    }
  }

  const lockMunicipality = async (
    transaction: PlatformTransaction,
    municipalityId: string,
  ) => {
    const [row] = await transaction
      .select({
        id: municipalities.id,
        updatedAt: municipalities.updatedAt,
        platformDatabaseName: sql<string>`current_database()`,
      })
      .from(municipalities)
      .where(eq(municipalities.id, municipalityId))
      .limit(1)
      .for('update')
    return row ?? null
  }

  const audit = async (
    transaction: PlatformTransaction,
    municipalityId: string,
    action: string,
    details: Record<string, boolean | number | string | null | string[]>,
    rawMutation: PlatformAdministrationMutation,
  ): Promise<void> => {
    const mutation = platformAdministrationMutationSchema.parse(rawMutation)
    await transaction.insert(platformAuditEvents).values({
      id: crypto.randomUUID(),
      municipalityId,
      actorId: mutation.actor.id,
      actorSubject: mutation.actor.subject,
      actorOrganizationId: mutation.actor.organizationId,
      actorDisplayName: mutation.actor.displayName,
      requestId: mutation.requestId,
      action,
      targetFeatureKey: 'platform-registry',
      details,
      occurredAt: mutation.occurredAt,
      recordedAt: new Date(),
    })
  }

  const finalize = async (
    transaction: PlatformTransaction,
    municipalityId: string,
  ): Promise<PlatformAdministrationMutationResult> => {
    const value = await get(municipalityId, transaction)
    return value ? { kind: 'updated', value } : { kind: 'not-found' }
  }

  const transactMutation = async (
    operation: () => Promise<PlatformAdministrationMutationResult>,
  ): Promise<PlatformAdministrationMutationResult> => {
    try {
      return await operation()
    } catch (error) {
      if (isUniqueViolation(error)) return { kind: 'conflict' }
      throw error
    }
  }

  const transactDatabaseRegistration = async (
    operation: () => Promise<PlatformDatabaseRegistrationResult>,
  ): Promise<PlatformDatabaseRegistrationResult> => {
    try {
      return await operation()
    } catch (error) {
      if (isUniqueViolation(error)) return { kind: 'conflict' }
      throw error
    }
  }

  return {
    async list(rawInput) {
      const input =
        platformMunicipalityAdministrationListInputSchema.parse(rawInput)
      const searchCondition: SQL | undefined = input.query
        ? or(
            ilike(municipalities.key, `%${input.query}%`),
            ilike(municipalities.name, `%${input.query}%`),
            ilike(municipalities.shortName, `%${input.query}%`),
            ilike(municipalityDomains.hostname, `%${input.query}%`),
          )
        : undefined
      const [rows, totals] = await Promise.all([
        primaryQuery(database)
          .where(searchCondition)
          .orderBy(asc(municipalities.name), asc(municipalities.id))
          .limit(input.pageSize)
          .offset((input.page - 1) * input.pageSize),
        database
          .select({ value: count() })
          .from(municipalities)
          .leftJoin(
            municipalityDomains,
            and(
              eq(municipalityDomains.municipalityId, municipalities.id),
              eq(municipalityDomains.isPrimary, true),
            ),
          )
          .where(searchCondition),
      ])
      return {
        items: rows.map(summaryFrom),
        page: input.page,
        pageSize: input.pageSize,
        total: totals[0]?.value ?? 0,
      }
    },

    get,

    async referenceData() {
      const [regionRows, districtRows, settlementTypeRows] = await Promise.all([
        database
          .select({ id: regions.id, name: regions.name })
          .from(regions)
          .orderBy(asc(regions.name), asc(regions.id)),
        database
          .select({
            id: territorialDistricts.id,
            regionId: territorialDistricts.regionId,
            name: territorialDistricts.name,
          })
          .from(territorialDistricts)
          .orderBy(
            asc(territorialDistricts.name),
            asc(territorialDistricts.id),
          ),
        database
          .select({ id: settlementTypes.id, name: settlementTypes.name })
          .from(settlementTypes)
          .orderBy(asc(settlementTypes.name), asc(settlementTypes.id)),
      ])
      return {
        regions: regionRows,
        districts: districtRows,
        settlementTypes: settlementTypeRows,
      }
    },

    async create(rawInput, rawMutation) {
      const input =
        platformMunicipalityAdministrationCreateInputSchema.parse(rawInput)
      const mutation = platformAdministrationMutationSchema.parse(rawMutation)
      return transactMutation(() =>
        database.transaction(async (transaction) => {
          if (input.regionId) {
            const [region] = await transaction
              .select({ id: regions.id })
              .from(regions)
              .where(eq(regions.id, input.regionId))
              .limit(1)
            if (!region) return { kind: 'invalid-reference' } as const
          }

          const municipalityId = crypto.randomUUID()
          const domainId = crypto.randomUUID()
          await transaction.insert(municipalities).values({
            id: municipalityId,
            key: input.key,
            name: input.name,
            shortName: input.shortName,
            regionName: input.regionName,
            timezone: input.timezone,
            theme: input.theme,
            defaultFeatureKey: input.defaultFeatureKey,
            logtoOrganizationId: input.organizationId,
            menuEnabled: input.menuEnabled,
            isTest: input.isTest,
            createdAt: mutation.occurredAt,
            updatedAt: mutation.occurredAt,
          })
          await transaction.insert(municipalityDomains).values({
            id: domainId,
            municipalityId,
            hostname: input.primaryHostname,
            isPrimary: true,
            createdAt: mutation.occurredAt,
            updatedAt: mutation.occurredAt,
          })
          await transaction.insert(tenantDatabases).values({
            municipalityId,
            ...input.database,
            status: 'provisioning',
            createdAt: mutation.occurredAt,
            updatedAt: mutation.occurredAt,
          })
          await transaction.insert(municipalityBranding).values({
            municipalityId,
            ...input.branding,
            legacyLogoSourcePath: null,
            legacyShareImageSourcePath: null,
            createdAt: mutation.occurredAt,
            updatedAt: mutation.occurredAt,
          })
          if (input.regionId) {
            await transaction.insert(municipalityGeography).values({
              municipalityId,
              regionId: input.regionId,
              administrativeCenterId: null,
              createdAt: mutation.occurredAt,
              updatedAt: mutation.occurredAt,
            })
          }
          await audit(
            transaction,
            municipalityId,
            'platform.municipality.created',
            {
              changedFields: [
                'registry',
                'primaryDomain',
                'databaseRoute',
                'branding',
                ...(input.regionId ? ['geography'] : []),
              ],
              databaseStatus: 'provisioning',
            },
            mutation,
          )
          return finalize(transaction, municipalityId)
        }),
      )
    },

    async registerDatabase(rawInput, rawMutation) {
      const input =
        platformMunicipalityDatabaseRegistrationInputSchema.parse(rawInput)
      const mutation = platformAdministrationMutationSchema.parse(rawMutation)
      return transactDatabaseRegistration(() =>
        database.transaction(async (transaction) => {
          const current = await lockMunicipality(
            transaction,
            input.municipalityId,
          )
          if (!current) return { kind: 'not-found' } as const

          const [existing] = await transaction
            .select({
              clusterKey: tenantDatabases.clusterKey,
              databaseName: tenantDatabases.databaseName,
              databaseOwner: tenantDatabases.databaseOwner,
              databaseRole: tenantDatabases.databaseRole,
            })
            .from(tenantDatabases)
            .where(eq(tenantDatabases.municipalityId, input.municipalityId))
            .limit(1)

          if (existing) {
            const routeMatches =
              existing.clusterKey === input.database.clusterKey &&
              existing.databaseName === input.database.databaseName &&
              existing.databaseOwner === input.database.databaseOwner &&
              existing.databaseRole === input.database.databaseRole
            if (!routeMatches) return { kind: 'conflict' } as const
            const value = await get(input.municipalityId, transaction)
            return value
              ? ({ kind: 'unchanged', value } as const)
              : ({ kind: 'not-found' } as const)
          }

          if (current.platformDatabaseName === input.database.databaseName) {
            return { kind: 'invalid-database-target' } as const
          }

          const updatedAt = nextUpdatedAt(
            current.updatedAt,
            mutation.occurredAt,
          )
          await transaction.insert(tenantDatabases).values({
            municipalityId: input.municipalityId,
            ...input.database,
            status: 'provisioning',
            createdAt: updatedAt,
            updatedAt,
          })
          await transaction
            .update(municipalities)
            .set({ updatedAt })
            .where(eq(municipalities.id, input.municipalityId))
          await audit(
            transaction,
            input.municipalityId,
            'platform.municipality.database.registered',
            {
              ...input.database,
              databaseStatus: 'provisioning',
            },
            mutation,
          )
          const value = await get(input.municipalityId, transaction)
          return value
            ? ({ kind: 'registered', value } as const)
            : ({ kind: 'not-found' } as const)
        }),
      )
    },

    async update(rawInput, rawMutation) {
      const input =
        platformMunicipalityAdministrationUpdateInputSchema.parse(rawInput)
      const mutation = platformAdministrationMutationSchema.parse(rawMutation)
      return transactMutation(() =>
        database.transaction(async (transaction) => {
          const current = await lockMunicipality(
            transaction,
            input.municipalityId,
          )
          if (!current) return { kind: 'not-found' } as const
          if (!expectedMatches(current.updatedAt, input.expectedUpdatedAt)) {
            return { kind: 'conflict' } as const
          }
          const updatedAt = nextUpdatedAt(
            current.updatedAt,
            mutation.occurredAt,
          )
          await transaction
            .update(municipalities)
            .set({
              key: input.key,
              name: input.name,
              shortName: input.shortName,
              regionName: input.regionName,
              timezone: input.timezone,
              theme: input.theme,
              defaultFeatureKey: input.defaultFeatureKey,
              logtoOrganizationId: input.organizationId,
              menuEnabled: input.menuEnabled,
              isTest: input.isTest,
              updatedAt,
            })
            .where(eq(municipalities.id, input.municipalityId))
          await audit(
            transaction,
            input.municipalityId,
            'platform.municipality.registry.updated',
            {
              changedFields: [
                'key',
                'name',
                'shortName',
                'regionName',
                'timezone',
                'theme',
                'defaultFeatureKey',
                'organizationId',
                'menuEnabled',
                'isTest',
              ],
            },
            mutation,
          )
          return finalize(transaction, input.municipalityId)
        }),
      )
    },

    async updateDomains(rawInput, rawMutation) {
      const input = platformMunicipalityDomainsUpdateInputSchema.parse(rawInput)
      const mutation = platformAdministrationMutationSchema.parse(rawMutation)
      return transactMutation(() =>
        database.transaction(async (transaction) => {
          const current = await lockMunicipality(
            transaction,
            input.municipalityId,
          )
          if (!current) return { kind: 'not-found' } as const
          if (!expectedMatches(current.updatedAt, input.expectedUpdatedAt)) {
            return { kind: 'conflict' } as const
          }
          const updatedAt = nextUpdatedAt(
            current.updatedAt,
            mutation.occurredAt,
          )
          await transaction
            .delete(municipalityDomains)
            .where(eq(municipalityDomains.municipalityId, input.municipalityId))
          await transaction.insert(municipalityDomains).values(
            input.domains.map((domain) => ({
              id: crypto.randomUUID(),
              municipalityId: input.municipalityId,
              ...domain,
              createdAt: updatedAt,
              updatedAt,
            })),
          )
          await transaction
            .update(municipalities)
            .set({ updatedAt })
            .where(eq(municipalities.id, input.municipalityId))
          await audit(
            transaction,
            input.municipalityId,
            'platform.municipality.domains.updated',
            { changedFields: ['domains'], domainCount: input.domains.length },
            mutation,
          )
          return finalize(transaction, input.municipalityId)
        }),
      )
    },

    async updateBranding(rawInput, rawMutation) {
      const input =
        platformMunicipalityBrandingUpdateInputSchema.parse(rawInput)
      const mutation = platformAdministrationMutationSchema.parse(rawMutation)
      return database.transaction(async (transaction) => {
        const current = await lockMunicipality(
          transaction,
          input.municipalityId,
        )
        if (!current) return { kind: 'not-found' } as const
        if (!expectedMatches(current.updatedAt, input.expectedUpdatedAt)) {
          return { kind: 'conflict' } as const
        }
        const updatedAt = nextUpdatedAt(current.updatedAt, mutation.occurredAt)
        await transaction
          .insert(municipalityBranding)
          .values({
            municipalityId: input.municipalityId,
            ...input.branding,
            legacyLogoSourcePath: null,
            legacyShareImageSourcePath: null,
            createdAt: updatedAt,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: municipalityBranding.municipalityId,
            set: { ...input.branding, updatedAt },
          })
        await transaction
          .update(municipalities)
          .set({ updatedAt })
          .where(eq(municipalities.id, input.municipalityId))
        await audit(
          transaction,
          input.municipalityId,
          'platform.municipality.branding.updated',
          {
            changedFields: [
              'metaTitle',
              'metaDescription',
              'logoObjectId',
              'shareImageObjectId',
            ],
          },
          mutation,
        )
        return finalize(transaction, input.municipalityId)
      })
    },

    async updateGeography(rawInput, rawMutation) {
      const input =
        platformMunicipalityGeographyUpdateInputSchema.parse(rawInput)
      const mutation = platformAdministrationMutationSchema.parse(rawMutation)
      return database.transaction(async (transaction) => {
        const current = await lockMunicipality(
          transaction,
          input.municipalityId,
        )
        if (!current) return { kind: 'not-found' } as const
        if (!expectedMatches(current.updatedAt, input.expectedUpdatedAt)) {
          return { kind: 'conflict' } as const
        }
        if (input.regionId) {
          const [region] = await transaction
            .select({ id: regions.id })
            .from(regions)
            .where(eq(regions.id, input.regionId))
            .limit(1)
          if (!region) return { kind: 'invalid-reference' } as const
        }
        if (input.administrativeCenterId && input.regionId) {
          const [center] = await transaction
            .select({ regionId: territorialDistricts.regionId })
            .from(territorialUnits)
            .innerJoin(
              territorialDistricts,
              eq(territorialDistricts.id, territorialUnits.districtId),
            )
            .where(
              and(
                eq(territorialUnits.id, input.administrativeCenterId),
                eq(territorialUnits.municipalityId, input.municipalityId),
              ),
            )
            .limit(1)
          if (!center || center.regionId !== input.regionId) {
            return { kind: 'invalid-reference' } as const
          }
        }
        const updatedAt = nextUpdatedAt(current.updatedAt, mutation.occurredAt)
        if (input.regionId === null) {
          await transaction
            .delete(municipalityGeography)
            .where(
              eq(municipalityGeography.municipalityId, input.municipalityId),
            )
        } else {
          await transaction
            .insert(municipalityGeography)
            .values({
              municipalityId: input.municipalityId,
              regionId: input.regionId,
              administrativeCenterId: input.administrativeCenterId,
              createdAt: updatedAt,
              updatedAt,
            })
            .onConflictDoUpdate({
              target: municipalityGeography.municipalityId,
              set: {
                regionId: input.regionId,
                administrativeCenterId: input.administrativeCenterId,
                updatedAt,
              },
            })
        }
        await transaction
          .update(municipalities)
          .set({ updatedAt })
          .where(eq(municipalities.id, input.municipalityId))
        await audit(
          transaction,
          input.municipalityId,
          'platform.municipality.geography.updated',
          { changedFields: ['regionId', 'administrativeCenterId'] },
          mutation,
        )
        return finalize(transaction, input.municipalityId)
      })
    },

    async upsertTerritorialUnit(rawInput, rawMutation) {
      const input = platformTerritorialUnitUpsertInputSchema.parse(rawInput)
      const mutation = platformAdministrationMutationSchema.parse(rawMutation)
      return database.transaction(async (transaction) => {
        const current = await lockMunicipality(
          transaction,
          input.municipalityId,
        )
        if (!current) return { kind: 'not-found' } as const
        if (!expectedMatches(current.updatedAt, input.expectedUpdatedAt)) {
          return { kind: 'conflict' } as const
        }
        const [[district], [settlementType], [geography]] = await Promise.all([
          transaction
            .select({
              id: territorialDistricts.id,
              regionId: territorialDistricts.regionId,
            })
            .from(territorialDistricts)
            .where(eq(territorialDistricts.id, input.districtId))
            .limit(1),
          transaction
            .select({ id: settlementTypes.id })
            .from(settlementTypes)
            .where(eq(settlementTypes.id, input.settlementTypeId))
            .limit(1),
          transaction
            .select({ regionId: municipalityGeography.regionId })
            .from(municipalityGeography)
            .where(
              eq(municipalityGeography.municipalityId, input.municipalityId),
            )
            .limit(1),
        ])
        if (
          !district ||
          !settlementType ||
          (geography && geography.regionId !== district.regionId)
        ) {
          return { kind: 'invalid-reference' } as const
        }
        const updatedAt = nextUpdatedAt(current.updatedAt, mutation.occurredAt)
        let territorialUnitId = input.id
        if (territorialUnitId) {
          const [existing] = await transaction
            .select({ id: territorialUnits.id })
            .from(territorialUnits)
            .where(
              and(
                eq(territorialUnits.id, territorialUnitId),
                eq(territorialUnits.municipalityId, input.municipalityId),
              ),
            )
            .limit(1)
          if (!existing) return { kind: 'not-found' } as const
          await transaction
            .update(territorialUnits)
            .set({
              districtId: input.districtId,
              settlementTypeId: input.settlementTypeId,
              name: input.name,
              legacySlug: input.legacySlug,
              areaSquareKilometers: input.areaSquareKilometers,
              population: input.population,
              updatedAt,
            })
            .where(eq(territorialUnits.id, territorialUnitId))
        } else {
          territorialUnitId = crypto.randomUUID()
          await transaction.insert(territorialUnits).values({
            id: territorialUnitId,
            municipalityId: input.municipalityId,
            districtId: input.districtId,
            settlementTypeId: input.settlementTypeId,
            name: input.name,
            legacySlug: input.legacySlug,
            areaSquareKilometers: input.areaSquareKilometers,
            population: input.population,
            createdAt: updatedAt,
            updatedAt,
          })
        }
        await transaction
          .update(municipalities)
          .set({ updatedAt })
          .where(eq(municipalities.id, input.municipalityId))
        await audit(
          transaction,
          input.municipalityId,
          input.id
            ? 'platform.municipality.territorial-unit.updated'
            : 'platform.municipality.territorial-unit.created',
          {
            changedFields: [
              'districtId',
              'settlementTypeId',
              'name',
              'legacySlug',
              'areaSquareKilometers',
              'population',
            ],
            territorialUnitId,
          },
          mutation,
        )
        return finalize(transaction, input.municipalityId)
      })
    },

    async removeTerritorialUnit(rawInput, rawMutation) {
      const input = platformTerritorialUnitRemoveInputSchema.parse(rawInput)
      const mutation = platformAdministrationMutationSchema.parse(rawMutation)
      return database.transaction(async (transaction) => {
        const current = await lockMunicipality(
          transaction,
          input.municipalityId,
        )
        if (!current) return { kind: 'not-found' } as const
        if (!expectedMatches(current.updatedAt, input.expectedUpdatedAt)) {
          return { kind: 'conflict' } as const
        }
        const deleted = await transaction
          .delete(territorialUnits)
          .where(
            and(
              eq(territorialUnits.id, input.territorialUnitId),
              eq(territorialUnits.municipalityId, input.municipalityId),
            ),
          )
          .returning({ id: territorialUnits.id })
        if (deleted.length !== 1) return { kind: 'not-found' } as const
        const updatedAt = nextUpdatedAt(current.updatedAt, mutation.occurredAt)
        await transaction
          .update(municipalities)
          .set({ updatedAt })
          .where(eq(municipalities.id, input.municipalityId))
        await audit(
          transaction,
          input.municipalityId,
          'platform.municipality.territorial-unit.removed',
          {
            changedFields: ['territorialUnits'],
            territorialUnitId: input.territorialUnitId,
          },
          mutation,
        )
        return finalize(transaction, input.municipalityId)
      })
    },
  }
}
