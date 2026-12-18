import { and, asc, eq } from 'drizzle-orm'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Pool, type PoolConfig } from 'pg'
import { createPlatformAdministrationRepository } from './platform/administration'
import { planMunicipalityFeatureNavigation } from './platform/municipality-feature-navigation-policy'
import { planMunicipalityFeatureToggle } from './platform/municipality-feature-policy'
import { createLogtoMembershipOperationRepository } from './platform/organization-membership-operations'
import {
  municipalities,
  municipalityBranding,
  municipalityDomains,
  municipalityFeatures,
  municipalityGeography,
  municipalityLegacyRoutes,
  platformAuditEvents,
  settlementTypes,
  tenantDatabases,
  territorialUnits,
} from './platform/schema'
import * as tenantSchema from './tenant/schema'

const postgresIdentifierPattern = /^[a-z][a-z0-9_]{0,62}$/
const featureKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u
const municipalityIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const hostnamePattern =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const legacyPathPattern = /^\/(?!\/)[^?#]*$/u

export const defaultMaxCachedTenantPools = 8

export type TenantDatabaseRoute = {
  readonly municipalityId: string
  readonly clusterKey: string
  readonly databaseName: string
  readonly databaseRole: string
}

export type ReadyMunicipality = {
  readonly id: string
  readonly key: string
  readonly name: string
  readonly shortName: string
  readonly regionName: string
  readonly timezone: string
  readonly theme: string
  readonly defaultFeatureKey: string
  readonly logtoOrganizationId: string | null
  readonly menuEnabled: boolean
  readonly hostname: string
  readonly branding: {
    readonly metaTitle: string | null
    readonly metaDescription: string | null
    readonly logoObjectId: string | null
    readonly shareImageObjectId: string | null
  }
  readonly enabledFeatures: readonly {
    readonly key: string
    readonly navigationEnabled: boolean
    readonly navigationOrder: number
    readonly adminNavigationEnabled: boolean
    readonly extendedNavigationEnabled: boolean
    readonly extendedNavigationOrder: number | null
  }[]
  readonly databaseRoute: TenantDatabaseRoute
}

export type MunicipalityFeatureState = {
  readonly key: string
  readonly enabled: boolean
  readonly navigationEnabled: boolean
  readonly navigationOrder: number
  readonly adminNavigationEnabled: boolean
  readonly extendedNavigationEnabled: boolean
  readonly extendedNavigationOrder: number | null
  readonly isDefault: boolean
  readonly revision: number | null
}

export type MunicipalityLegacyRoute = {
  readonly fromPath: string
  readonly featureKey: string
  readonly toPath: string
}

export type MunicipalityFeatureSnapshot = {
  readonly defaultFeatureKey: string
  readonly features: MunicipalityFeatureState[]
}

export type MunicipalityFeatureMutation = {
  readonly actor: {
    readonly id: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type MunicipalityFeatureSetEnabledResult =
  | { readonly kind: 'updated'; readonly value: MunicipalityFeatureSnapshot }
  | { readonly kind: 'unchanged'; readonly value: MunicipalityFeatureSnapshot }
  | { readonly kind: 'feature-unavailable' }
  | { readonly kind: 'last-enabled-feature' }
  | { readonly kind: 'revision-conflict' }

export type MunicipalityFeatureConfigureNavigationInput = {
  readonly featureKey: string
  readonly navigationEnabled: boolean
  readonly navigationOrder: number
  readonly adminNavigationEnabled: boolean
  readonly setAsDefault: boolean
  readonly expectedRevision: number | null
} & (
  | {
      readonly extendedNavigationEnabled: true
      readonly extendedNavigationOrder: number
    }
  | {
      readonly extendedNavigationEnabled: false
      readonly extendedNavigationOrder: null
    }
)

export type MunicipalityFeatureConfigureNavigationResult =
  | { readonly kind: 'updated'; readonly value: MunicipalityFeatureSnapshot }
  | { readonly kind: 'unchanged'; readonly value: MunicipalityFeatureSnapshot }
  | { readonly kind: 'feature-unavailable' }
  | { readonly kind: 'disabled-feature-default' }
  | { readonly kind: 'revision-conflict' }

export type TenantServerConnection = {
  readonly host: string
  readonly port?: number
  readonly password: string
  readonly ssl?: PoolConfig['ssl']
  readonly connectionTimeoutMillis?: number
}

export type TenantDatabaseConnection = {
  readonly pool: Pool
  readonly database: NodePgDatabase<typeof tenantSchema>
}

export type DatabaseOperationName =
  | 'database.platform.readiness'
  | 'database.platform.resolve-host'
  | 'database.platform.resolve-id'
  | 'database.platform.list-ready'
  | 'database.tenant.session'

export type DatabaseOperationCorrelation = {
  readonly municipalityId?: string
  readonly municipalityKey?: string
}

/**
 * A privacy-bounded port for observing database runtime operations. It never
 * exposes SQL, hostnames, database names, credentials, or query parameters.
 */
export type DatabaseOperationObserver = {
  readonly run: <Result>(
    name: DatabaseOperationName,
    correlation: DatabaseOperationCorrelation,
    operation: () => Promise<Result>,
  ) => Promise<Result>
  readonly recordPoolState?: (state: DatabasePoolState) => void
}

export type DatabasePoolEvent =
  | 'acquired'
  | 'closed'
  | 'evicted'
  | 'open-failed'
  | 'opened'
  | 'released'
  | 'saturated'

/**
 * A bounded, credential-free tenant-pool snapshot. Municipality and database
 * identifiers are intentionally absent so metric labels stay low-cardinality.
 */
export type DatabasePoolState = {
  readonly event: DatabasePoolEvent
  readonly cachedPoolCount: number
  readonly busyPoolCount: number
  readonly leaseCount: number
  readonly maxCachedPoolCount: number
  readonly connectionCount: number | null
  readonly idleConnectionCount: number | null
  readonly waitingRequestCount: number | null
}

export type MunicipalityTerritorialUnit = {
  readonly id: string
  readonly label: string
  readonly kind: string
  readonly areaSquareKilometres: string | null
  readonly population: number | null
  readonly isAdministrativeCentre: boolean
}

export type MunicipalityDatabaseRuntimeOptions = {
  readonly platform: PoolConfig
  readonly maxCachedTenantPools?: number
  readonly resolveTenantConnection: (
    route: TenantDatabaseRoute,
  ) => TenantServerConnection | Promise<TenantServerConnection>
  readonly onPoolError?: (
    error: Error,
    route: TenantDatabaseRoute | null,
  ) => void
  readonly observer?: DatabaseOperationObserver
}

type TenantPoolEntry = {
  readonly cacheKey: string
  readonly connection: Promise<TenantDatabaseConnection>
  leases: number
  failed: boolean
}

export const normalizeTrustedHostname = (
  rawHostname: string,
): string | null => {
  const hostname = rawHostname.trim().toLowerCase().replace(/\.$/, '')
  return hostnamePattern.test(hostname) ? hostname : null
}

type MunicipalityFeatureRow = typeof municipalityFeatures.$inferSelect

const assertAvailableFeatureKeys = (
  availableFeatureKeys: readonly string[],
): void => {
  const keys = new Set<string>()
  for (const key of availableFeatureKeys) {
    if (!featureKeyPattern.test(key) || keys.has(key)) {
      throw new Error(`Invalid compiled municipality feature key ${key}`)
    }
    keys.add(key)
  }
}

const toMunicipalityFeatureSnapshot = (
  rows: readonly MunicipalityFeatureRow[],
  defaultFeatureKey: string,
  availableFeatureKeys: readonly string[],
): MunicipalityFeatureSnapshot => {
  const rowsByKey = new Map(rows.map((row) => [row.featureKey, row]))
  const greatestNavigationOrder = rows.reduce(
    (greatest, row) => Math.max(greatest, row.navigationOrder),
    -1,
  )

  return {
    defaultFeatureKey,
    features: availableFeatureKeys.map((key, index) => {
      const row = rowsByKey.get(key)
      return {
        key,
        enabled: row?.enabled ?? false,
        navigationEnabled: row?.navigationEnabled ?? false,
        navigationOrder:
          row?.navigationOrder ?? greatestNavigationOrder + index + 1,
        adminNavigationEnabled: row?.adminNavigationEnabled ?? false,
        extendedNavigationEnabled: row?.extendedNavigationEnabled ?? false,
        extendedNavigationOrder: row?.extendedNavigationOrder ?? null,
        isDefault: key === defaultFeatureKey,
        revision: row?.revision ?? null,
      }
    }),
  }
}

const assertDatabaseRoute = (route: TenantDatabaseRoute): void => {
  if (
    !postgresIdentifierPattern.test(route.databaseName) ||
    !postgresIdentifierPattern.test(route.databaseRole) ||
    !route.clusterKey
  ) {
    throw new Error(
      `Invalid database routing metadata for municipality ${route.municipalityId}`,
    )
  }
}

export const createMunicipalityDatabaseRuntime = (
  options: MunicipalityDatabaseRuntimeOptions,
) => {
  const maxCachedTenantPools =
    options.maxCachedTenantPools ?? defaultMaxCachedTenantPools
  if (!Number.isInteger(maxCachedTenantPools) || maxCachedTenantPools < 1) {
    throw new Error('maxCachedTenantPools must be a positive integer')
  }

  const platformPool = new Pool({
    ...options.platform,
    max: options.platform.max ?? 4,
    connectionTimeoutMillis: options.platform.connectionTimeoutMillis ?? 5_000,
    idleTimeoutMillis: options.platform.idleTimeoutMillis ?? 30_000,
  })
  platformPool.on('error', (error) => {
    options.onPoolError?.(error, null)
  })

  const platform = drizzle({
    client: platformPool,
    casing: 'snake_case',
  })
  const platformAdministrationRepository =
    createPlatformAdministrationRepository(platform)
  const logtoMembershipOperationRepository =
    createLogtoMembershipOperationRepository(platform)
  const tenantConnections = new Map<string, TenantPoolEntry>()
  let mutationQueue = Promise.resolve()
  let closed = false
  let closePromise: Promise<void> | undefined

  const recordTenantPoolState = (
    event: DatabasePoolEvent,
    connectionPool?: Pool,
  ): void => {
    let busyPoolCount = 0
    let leaseCount = 0
    for (const entry of tenantConnections.values()) {
      leaseCount += entry.leases
      if (entry.leases > 0) busyPoolCount += 1
    }
    options.observer?.recordPoolState?.({
      event,
      cachedPoolCount: tenantConnections.size,
      busyPoolCount,
      leaseCount,
      maxCachedPoolCount: maxCachedTenantPools,
      connectionCount: connectionPool?.totalCount ?? null,
      idleConnectionCount: connectionPool?.idleCount ?? null,
      waitingRequestCount: connectionPool?.waitingCount ?? null,
    })
  }

  const withPoolMutation = async <Result>(
    operation: () => Result | Promise<Result>,
  ): Promise<Result> => {
    const previousMutation = mutationQueue
    let releaseMutation!: () => void
    mutationQueue = new Promise<void>((resolve) => {
      releaseMutation = resolve
    })
    await previousMutation

    try {
      return await operation()
    } finally {
      releaseMutation()
    }
  }

  const assertOpen = (): void => {
    if (closed) {
      throw new Error('Municipality database runtime is closed')
    }
  }

  const observeDatabaseOperation = <Result>(
    name: DatabaseOperationName,
    correlation: DatabaseOperationCorrelation,
    operation: () => Promise<Result>,
  ): Promise<Result> =>
    options.observer
      ? options.observer.run(name, correlation, operation)
      : operation()

  const checkPlatformConnection = (): Promise<void> =>
    observeDatabaseOperation('database.platform.readiness', {}, async () => {
      assertOpen()
      await platformPool.query('select 1')
    })

  const loadEnabledFeatures = async (
    municipalityId: string,
  ): Promise<ReadyMunicipality['enabledFeatures']> =>
    platform
      .select({
        key: municipalityFeatures.featureKey,
        navigationEnabled: municipalityFeatures.navigationEnabled,
        navigationOrder: municipalityFeatures.navigationOrder,
        adminNavigationEnabled: municipalityFeatures.adminNavigationEnabled,
        extendedNavigationEnabled:
          municipalityFeatures.extendedNavigationEnabled,
        extendedNavigationOrder: municipalityFeatures.extendedNavigationOrder,
      })
      .from(municipalityFeatures)
      .where(
        and(
          eq(municipalityFeatures.municipalityId, municipalityId),
          eq(municipalityFeatures.enabled, true),
        ),
      )
      .orderBy(
        asc(municipalityFeatures.navigationOrder),
        asc(municipalityFeatures.featureKey),
      )

  const listMunicipalityLegacyRoutes = async (
    municipalityId: string,
  ): Promise<readonly MunicipalityLegacyRoute[]> => {
    assertOpen()
    if (!municipalityIdPattern.test(municipalityId)) {
      return []
    }

    const routes = await platform
      .select({
        fromPath: municipalityLegacyRoutes.fromPath,
        featureKey: municipalityLegacyRoutes.featureKey,
        toPath: municipalityLegacyRoutes.toPath,
      })
      .from(municipalityLegacyRoutes)
      .where(eq(municipalityLegacyRoutes.municipalityId, municipalityId))
      .orderBy(
        asc(municipalityLegacyRoutes.fromPath),
        asc(municipalityLegacyRoutes.featureKey),
      )
      .limit(201)

    if (routes.length > 200) {
      throw new Error(
        `Municipality ${municipalityId} exceeds the 200 legacy-route safety limit`,
      )
    }

    return routes
  }

  const findMunicipalityLegacyRedirect = async (
    municipalityId: string,
    fromPath: string,
  ): Promise<MunicipalityLegacyRoute | null> => {
    assertOpen()
    if (
      !municipalityIdPattern.test(municipalityId) ||
      fromPath.length > 2_048 ||
      !legacyPathPattern.test(fromPath)
    ) {
      return null
    }

    const [route] = await platform
      .select({
        fromPath: municipalityLegacyRoutes.fromPath,
        featureKey: municipalityLegacyRoutes.featureKey,
        toPath: municipalityLegacyRoutes.toPath,
      })
      .from(municipalityLegacyRoutes)
      .where(
        and(
          eq(municipalityLegacyRoutes.municipalityId, municipalityId),
          eq(municipalityLegacyRoutes.fromPath, fromPath),
        ),
      )
      .limit(1)

    return route ?? null
  }

  const listMunicipalityFeatures = async (
    municipalityId: string,
    availableFeatureKeys: readonly string[],
  ): Promise<MunicipalityFeatureSnapshot> => {
    assertOpen()
    assertAvailableFeatureKeys(availableFeatureKeys)
    const [municipalityRows, featureRows] = await Promise.all([
      platform
        .select({ defaultFeatureKey: municipalities.defaultFeatureKey })
        .from(municipalities)
        .where(eq(municipalities.id, municipalityId))
        .limit(2),
      platform
        .select()
        .from(municipalityFeatures)
        .where(eq(municipalityFeatures.municipalityId, municipalityId)),
    ])
    const municipality = municipalityRows[0]
    if (!municipality || municipalityRows.length !== 1) {
      throw new Error(`Municipality ${municipalityId} is unavailable`)
    }

    return toMunicipalityFeatureSnapshot(
      featureRows,
      municipality.defaultFeatureKey,
      availableFeatureKeys,
    )
  }

  const setMunicipalityFeatureEnabled = async (
    municipalityId: string,
    organizationId: string | null,
    availableFeatureKeys: readonly string[],
    input: {
      readonly featureKey: string
      readonly enabled: boolean
      readonly expectedRevision: number | null
    },
    mutation: MunicipalityFeatureMutation,
  ): Promise<MunicipalityFeatureSetEnabledResult> => {
    assertOpen()
    assertAvailableFeatureKeys(availableFeatureKeys)
    if (!availableFeatureKeys.includes(input.featureKey)) {
      return { kind: 'feature-unavailable' }
    }
    if (
      organizationId === null ||
      organizationId !== mutation.actor.organizationId
    ) {
      throw new Error('Feature mutation actor belongs to another municipality')
    }

    return platform.transaction(async (transaction) => {
      const municipalityRows = await transaction
        .select({ defaultFeatureKey: municipalities.defaultFeatureKey })
        .from(municipalities)
        .where(eq(municipalities.id, municipalityId))
        .limit(2)
        .for('update')
      const municipality = municipalityRows[0]
      if (!municipality || municipalityRows.length !== 1) {
        throw new Error(`Municipality ${municipalityId} is unavailable`)
      }

      const featureRows = await transaction
        .select()
        .from(municipalityFeatures)
        .where(eq(municipalityFeatures.municipalityId, municipalityId))
        .for('update')
      const current = featureRows.find(
        (row) => row.featureKey === input.featureKey,
      )
      const plan = planMunicipalityFeatureToggle({
        assignments: featureRows,
        availableFeatureKeys,
        defaultFeatureKey: municipality.defaultFeatureKey,
        featureKey: input.featureKey,
        enabled: input.enabled,
        expectedRevision: input.expectedRevision,
      })
      if (plan.kind === 'feature-unavailable') {
        return { kind: 'feature-unavailable' as const }
      }
      if (plan.kind === 'revision-conflict') {
        return { kind: 'revision-conflict' as const }
      }
      if (plan.kind === 'last-enabled-feature') {
        return { kind: 'last-enabled-feature' as const }
      }
      if (plan.kind === 'unchanged') {
        return {
          kind: 'unchanged' as const,
          value: toMunicipalityFeatureSnapshot(
            featureRows,
            municipality.defaultFeatureKey,
            availableFeatureKeys,
          ),
        }
      }

      const previousDefaultFeatureKey = municipality.defaultFeatureKey
      const defaultFeatureKey = plan.defaultFeatureKey

      let updatedRow: MunicipalityFeatureRow
      if (current) {
        const updatedRows = await transaction
          .update(municipalityFeatures)
          .set({
            enabled: input.enabled,
            revision: plan.revision,
            updatedAt: mutation.occurredAt,
          })
          .where(
            and(
              eq(municipalityFeatures.municipalityId, municipalityId),
              eq(municipalityFeatures.featureKey, input.featureKey),
              eq(municipalityFeatures.revision, current.revision),
            ),
          )
          .returning()
        const updated = updatedRows[0]
        if (!updated || updatedRows.length !== 1) {
          return { kind: 'revision-conflict' as const }
        }
        updatedRow = updated
      } else {
        const insertedRows = await transaction
          .insert(municipalityFeatures)
          .values({
            municipalityId,
            featureKey: input.featureKey,
            enabled: true,
            navigationEnabled: false,
            navigationOrder: plan.navigationOrder,
            adminNavigationEnabled: true,
            extendedNavigationEnabled: false,
            extendedNavigationOrder: null,
            revision: plan.revision,
            createdAt: mutation.occurredAt,
            updatedAt: mutation.occurredAt,
          })
          .returning()
        const inserted = insertedRows[0]
        if (!inserted || insertedRows.length !== 1) {
          throw new Error('Feature assignment insert returned no row')
        }
        updatedRow = inserted
      }

      if (defaultFeatureKey !== previousDefaultFeatureKey) {
        await transaction
          .update(municipalities)
          .set({
            defaultFeatureKey,
            updatedAt: mutation.occurredAt,
          })
          .where(eq(municipalities.id, municipalityId))
      }

      await transaction.insert(platformAuditEvents).values({
        id: crypto.randomUUID(),
        municipalityId,
        actorId: mutation.actor.id,
        actorSubject: mutation.actor.subject,
        actorOrganizationId: mutation.actor.organizationId,
        actorDisplayName: mutation.actor.displayName,
        requestId: mutation.requestId,
        action: 'municipality-feature.enabled-state.changed',
        targetFeatureKey: input.featureKey,
        details: {
          previousEnabled: plan.previousEnabled,
          enabled: input.enabled,
          previousDefaultFeatureKey,
          defaultFeatureKey,
          previousRevision: plan.previousRevision,
          revision: updatedRow.revision,
        },
        occurredAt: mutation.occurredAt,
        recordedAt: new Date(),
      })

      const updatedFeatureRows = featureRows
        .filter((row) => row.featureKey !== input.featureKey)
        .concat(updatedRow)
      return {
        kind: 'updated' as const,
        value: toMunicipalityFeatureSnapshot(
          updatedFeatureRows,
          defaultFeatureKey,
          availableFeatureKeys,
        ),
      }
    })
  }

  const configureMunicipalityFeatureNavigation = async (
    municipalityId: string,
    organizationId: string | null,
    availableFeatureKeys: readonly string[],
    input: MunicipalityFeatureConfigureNavigationInput,
    mutation: MunicipalityFeatureMutation,
  ): Promise<MunicipalityFeatureConfigureNavigationResult> => {
    assertOpen()
    assertAvailableFeatureKeys(availableFeatureKeys)
    const navigationOrderIsValid =
      Number.isInteger(input.navigationOrder) &&
      input.navigationOrder >= -2_147_483_648 &&
      input.navigationOrder <= 2_147_483_647
    const extendedNavigationOrderIsValid = input.extendedNavigationEnabled
      ? Number.isInteger(input.extendedNavigationOrder) &&
        input.extendedNavigationOrder >= -2_147_483_648 &&
        input.extendedNavigationOrder <= 2_147_483_647
      : input.extendedNavigationOrder === null
    if (!navigationOrderIsValid || !extendedNavigationOrderIsValid) {
      throw new RangeError('Feature navigation order is invalid')
    }
    if (!availableFeatureKeys.includes(input.featureKey)) {
      return { kind: 'feature-unavailable' }
    }
    if (
      organizationId === null ||
      organizationId !== mutation.actor.organizationId
    ) {
      throw new Error('Feature mutation actor belongs to another municipality')
    }

    return platform.transaction(async (transaction) => {
      const municipalityRows = await transaction
        .select({ defaultFeatureKey: municipalities.defaultFeatureKey })
        .from(municipalities)
        .where(eq(municipalities.id, municipalityId))
        .limit(2)
        .for('update')
      const municipality = municipalityRows[0]
      if (!municipality || municipalityRows.length !== 1) {
        throw new Error(`Municipality ${municipalityId} is unavailable`)
      }

      const featureRows = await transaction
        .select()
        .from(municipalityFeatures)
        .where(eq(municipalityFeatures.municipalityId, municipalityId))
        .for('update')
      const current = featureRows.find(
        (row) => row.featureKey === input.featureKey,
      )
      const plan = planMunicipalityFeatureNavigation({
        assignments: featureRows,
        availableFeatureKeys,
        defaultFeatureKey: municipality.defaultFeatureKey,
        ...input,
      })
      if (plan.kind === 'feature-unavailable') {
        return { kind: 'feature-unavailable' as const }
      }
      if (plan.kind === 'revision-conflict') {
        return { kind: 'revision-conflict' as const }
      }
      if (plan.kind === 'disabled-feature-default') {
        return { kind: 'disabled-feature-default' as const }
      }
      if (plan.kind === 'unchanged') {
        return {
          kind: 'unchanged' as const,
          value: toMunicipalityFeatureSnapshot(
            featureRows,
            municipality.defaultFeatureKey,
            availableFeatureKeys,
          ),
        }
      }

      let updatedRow: MunicipalityFeatureRow
      if (current) {
        const updatedRows = await transaction
          .update(municipalityFeatures)
          .set({
            navigationEnabled: input.navigationEnabled,
            navigationOrder: input.navigationOrder,
            adminNavigationEnabled: input.adminNavigationEnabled,
            extendedNavigationEnabled: input.extendedNavigationEnabled,
            extendedNavigationOrder: input.extendedNavigationOrder,
            revision: plan.revision,
            updatedAt: mutation.occurredAt,
          })
          .where(
            and(
              eq(municipalityFeatures.municipalityId, municipalityId),
              eq(municipalityFeatures.featureKey, input.featureKey),
              eq(municipalityFeatures.revision, current.revision),
            ),
          )
          .returning()
        const updated = updatedRows[0]
        if (!updated || updatedRows.length !== 1) {
          return { kind: 'revision-conflict' as const }
        }
        updatedRow = updated
      } else {
        const insertedRows = await transaction
          .insert(municipalityFeatures)
          .values({
            municipalityId,
            featureKey: input.featureKey,
            enabled: false,
            navigationEnabled: input.navigationEnabled,
            navigationOrder: input.navigationOrder,
            adminNavigationEnabled: input.adminNavigationEnabled,
            extendedNavigationEnabled: input.extendedNavigationEnabled,
            extendedNavigationOrder: input.extendedNavigationOrder,
            revision: plan.revision,
            createdAt: mutation.occurredAt,
            updatedAt: mutation.occurredAt,
          })
          .returning()
        const inserted = insertedRows[0]
        if (!inserted || insertedRows.length !== 1) {
          throw new Error('Feature assignment insert returned no row')
        }
        updatedRow = inserted
      }

      const previousDefaultFeatureKey = municipality.defaultFeatureKey
      if (plan.defaultFeatureKey !== previousDefaultFeatureKey) {
        await transaction
          .update(municipalities)
          .set({
            defaultFeatureKey: plan.defaultFeatureKey,
            updatedAt: mutation.occurredAt,
          })
          .where(eq(municipalities.id, municipalityId))
      }

      await transaction.insert(platformAuditEvents).values({
        id: crypto.randomUUID(),
        municipalityId,
        actorId: mutation.actor.id,
        actorSubject: mutation.actor.subject,
        actorOrganizationId: mutation.actor.organizationId,
        actorDisplayName: mutation.actor.displayName,
        requestId: mutation.requestId,
        action: 'municipality-feature.navigation.changed',
        targetFeatureKey: input.featureKey,
        details: {
          enabled: plan.enabled,
          previousNavigationEnabled: plan.previousNavigationEnabled,
          navigationEnabled: input.navigationEnabled,
          previousNavigationOrder: plan.previousNavigationOrder,
          navigationOrder: input.navigationOrder,
          previousAdminNavigationEnabled: plan.previousAdminNavigationEnabled,
          adminNavigationEnabled: input.adminNavigationEnabled,
          previousExtendedNavigationEnabled:
            plan.previousExtendedNavigationEnabled,
          extendedNavigationEnabled: input.extendedNavigationEnabled,
          previousExtendedNavigationOrder: plan.previousExtendedNavigationOrder,
          extendedNavigationOrder: input.extendedNavigationOrder,
          previousDefaultFeatureKey,
          defaultFeatureKey: plan.defaultFeatureKey,
          previousRevision: plan.previousRevision,
          revision: updatedRow.revision,
        },
        occurredAt: mutation.occurredAt,
        recordedAt: new Date(),
      })

      const updatedFeatureRows = featureRows
        .filter((row) => row.featureKey !== input.featureKey)
        .concat(updatedRow)
      return {
        kind: 'updated' as const,
        value: toMunicipalityFeatureSnapshot(
          updatedFeatureRows,
          plan.defaultFeatureKey,
          availableFeatureKeys,
        ),
      }
    })
  }

  const resolveReadyMunicipalityUnobserved = async (
    rawHostname: string,
  ): Promise<ReadyMunicipality | null> => {
    assertOpen()
    const hostname = normalizeTrustedHostname(rawHostname)
    if (!hostname) {
      return null
    }

    const routes = await platform
      .select({
        id: municipalities.id,
        key: municipalities.key,
        name: municipalities.name,
        shortName: municipalities.shortName,
        regionName: municipalities.regionName,
        timezone: municipalities.timezone,
        theme: municipalities.theme,
        defaultFeatureKey: municipalities.defaultFeatureKey,
        logtoOrganizationId: municipalities.logtoOrganizationId,
        menuEnabled: municipalities.menuEnabled,
        brandingMetaTitle: municipalityBranding.metaTitle,
        brandingMetaDescription: municipalityBranding.metaDescription,
        brandingLogoObjectId: municipalityBranding.logoObjectId,
        brandingShareImageObjectId: municipalityBranding.shareImageObjectId,
        clusterKey: tenantDatabases.clusterKey,
        databaseName: tenantDatabases.databaseName,
        databaseRole: tenantDatabases.databaseRole,
      })
      .from(municipalityDomains)
      .innerJoin(
        municipalities,
        eq(municipalityDomains.municipalityId, municipalities.id),
      )
      .innerJoin(
        tenantDatabases,
        and(
          eq(tenantDatabases.municipalityId, municipalities.id),
          eq(tenantDatabases.status, 'ready'),
        ),
      )
      .leftJoin(
        municipalityBranding,
        eq(municipalityBranding.municipalityId, municipalities.id),
      )
      .where(eq(municipalityDomains.hostname, hostname))
      .limit(2)

    if (routes.length === 0) {
      return null
    }
    if (routes.length !== 1 || !routes[0]) {
      throw new Error(`Ambiguous municipality routing for ${hostname}`)
    }

    const route = routes[0]
    const features = await loadEnabledFeatures(route.id)

    return {
      id: route.id,
      key: route.key,
      name: route.name,
      shortName: route.shortName,
      regionName: route.regionName,
      timezone: route.timezone,
      theme: route.theme,
      defaultFeatureKey: route.defaultFeatureKey,
      logtoOrganizationId: route.logtoOrganizationId,
      menuEnabled: route.menuEnabled,
      hostname,
      branding: {
        metaTitle: route.brandingMetaTitle,
        metaDescription: route.brandingMetaDescription,
        logoObjectId: route.brandingLogoObjectId,
        shareImageObjectId: route.brandingShareImageObjectId,
      },
      enabledFeatures: features,
      databaseRoute: {
        municipalityId: route.id,
        clusterKey: route.clusterKey,
        databaseName: route.databaseName,
        databaseRole: route.databaseRole,
      },
    }
  }

  const resolveReadyMunicipality = (
    rawHostname: string,
  ): Promise<ReadyMunicipality | null> =>
    observeDatabaseOperation('database.platform.resolve-host', {}, () =>
      resolveReadyMunicipalityUnobserved(rawHostname),
    )

  const resolveReadyMunicipalityByIdUnobserved = async (
    municipalityId: string,
  ): Promise<ReadyMunicipality | null> => {
    assertOpen()
    if (!municipalityIdPattern.test(municipalityId)) {
      return null
    }

    const routes = await platform
      .select({
        id: municipalities.id,
        key: municipalities.key,
        name: municipalities.name,
        shortName: municipalities.shortName,
        regionName: municipalities.regionName,
        timezone: municipalities.timezone,
        theme: municipalities.theme,
        defaultFeatureKey: municipalities.defaultFeatureKey,
        logtoOrganizationId: municipalities.logtoOrganizationId,
        menuEnabled: municipalities.menuEnabled,
        brandingMetaTitle: municipalityBranding.metaTitle,
        brandingMetaDescription: municipalityBranding.metaDescription,
        brandingLogoObjectId: municipalityBranding.logoObjectId,
        brandingShareImageObjectId: municipalityBranding.shareImageObjectId,
        hostname: municipalityDomains.hostname,
        clusterKey: tenantDatabases.clusterKey,
        databaseName: tenantDatabases.databaseName,
        databaseRole: tenantDatabases.databaseRole,
      })
      .from(municipalities)
      .innerJoin(
        municipalityDomains,
        and(
          eq(municipalityDomains.municipalityId, municipalities.id),
          eq(municipalityDomains.isPrimary, true),
        ),
      )
      .innerJoin(
        tenantDatabases,
        and(
          eq(tenantDatabases.municipalityId, municipalities.id),
          eq(tenantDatabases.status, 'ready'),
        ),
      )
      .leftJoin(
        municipalityBranding,
        eq(municipalityBranding.municipalityId, municipalities.id),
      )
      .where(eq(municipalities.id, municipalityId))
      .limit(2)

    if (routes.length === 0) {
      return null
    }
    if (routes.length !== 1 || !routes[0]) {
      throw new Error(`Ambiguous municipality routing for ${municipalityId}`)
    }
    const route = routes[0]
    return {
      id: route.id,
      key: route.key,
      name: route.name,
      shortName: route.shortName,
      regionName: route.regionName,
      timezone: route.timezone,
      theme: route.theme,
      defaultFeatureKey: route.defaultFeatureKey,
      logtoOrganizationId: route.logtoOrganizationId,
      menuEnabled: route.menuEnabled,
      hostname: route.hostname,
      branding: {
        metaTitle: route.brandingMetaTitle,
        metaDescription: route.brandingMetaDescription,
        logoObjectId: route.brandingLogoObjectId,
        shareImageObjectId: route.brandingShareImageObjectId,
      },
      enabledFeatures: await loadEnabledFeatures(route.id),
      databaseRoute: {
        municipalityId: route.id,
        clusterKey: route.clusterKey,
        databaseName: route.databaseName,
        databaseRole: route.databaseRole,
      },
    }
  }

  const resolveReadyMunicipalityById = (
    municipalityId: string,
  ): Promise<ReadyMunicipality | null> => {
    if (!municipalityIdPattern.test(municipalityId)) {
      return Promise.resolve(null)
    }
    return observeDatabaseOperation(
      'database.platform.resolve-id',
      { municipalityId },
      () => resolveReadyMunicipalityByIdUnobserved(municipalityId),
    )
  }

  const listReadyMunicipalitiesUnobserved = async (): Promise<
    readonly ReadyMunicipality[]
  > => {
    assertOpen()
    const routes = await platform
      .select({
        id: municipalities.id,
        key: municipalities.key,
        name: municipalities.name,
        shortName: municipalities.shortName,
        regionName: municipalities.regionName,
        timezone: municipalities.timezone,
        theme: municipalities.theme,
        defaultFeatureKey: municipalities.defaultFeatureKey,
        logtoOrganizationId: municipalities.logtoOrganizationId,
        menuEnabled: municipalities.menuEnabled,
        brandingMetaTitle: municipalityBranding.metaTitle,
        brandingMetaDescription: municipalityBranding.metaDescription,
        brandingLogoObjectId: municipalityBranding.logoObjectId,
        brandingShareImageObjectId: municipalityBranding.shareImageObjectId,
        hostname: municipalityDomains.hostname,
        clusterKey: tenantDatabases.clusterKey,
        databaseName: tenantDatabases.databaseName,
        databaseRole: tenantDatabases.databaseRole,
      })
      .from(municipalities)
      .innerJoin(
        municipalityDomains,
        and(
          eq(municipalityDomains.municipalityId, municipalities.id),
          eq(municipalityDomains.isPrimary, true),
        ),
      )
      .innerJoin(
        tenantDatabases,
        and(
          eq(tenantDatabases.municipalityId, municipalities.id),
          eq(tenantDatabases.status, 'ready'),
        ),
      )
      .leftJoin(
        municipalityBranding,
        eq(municipalityBranding.municipalityId, municipalities.id),
      )
      .orderBy(asc(municipalities.id))

    return Promise.all(
      routes.map(async (route) => ({
        id: route.id,
        key: route.key,
        name: route.name,
        shortName: route.shortName,
        regionName: route.regionName,
        timezone: route.timezone,
        theme: route.theme,
        defaultFeatureKey: route.defaultFeatureKey,
        logtoOrganizationId: route.logtoOrganizationId,
        menuEnabled: route.menuEnabled,
        hostname: route.hostname,
        branding: {
          metaTitle: route.brandingMetaTitle,
          metaDescription: route.brandingMetaDescription,
          logoObjectId: route.brandingLogoObjectId,
          shareImageObjectId: route.brandingShareImageObjectId,
        },
        enabledFeatures: await loadEnabledFeatures(route.id),
        databaseRoute: {
          municipalityId: route.id,
          clusterKey: route.clusterKey,
          databaseName: route.databaseName,
          databaseRole: route.databaseRole,
        },
      })),
    )
  }

  const listReadyMunicipalities = (): Promise<readonly ReadyMunicipality[]> =>
    observeDatabaseOperation('database.platform.list-ready', {}, () =>
      listReadyMunicipalitiesUnobserved(),
    )

  const territorialUnitBelongsToMunicipality = async (
    municipalityId: string,
    territorialUnitId: string,
  ): Promise<boolean> => {
    assertOpen()
    const rows = await platform
      .select({ id: territorialUnits.id })
      .from(territorialUnits)
      .where(
        and(
          eq(territorialUnits.id, territorialUnitId),
          eq(territorialUnits.municipalityId, municipalityId),
        ),
      )
      .limit(1)

    return rows.length === 1
  }

  const listMunicipalityTerritorialUnits = async (
    municipalityId: string,
  ): Promise<readonly MunicipalityTerritorialUnit[]> => {
    assertOpen()
    const [units, geographyRows] = await Promise.all([
      platform
        .select({
          id: territorialUnits.id,
          label: territorialUnits.name,
          kind: settlementTypes.name,
          areaSquareKilometres: territorialUnits.areaSquareKilometers,
          population: territorialUnits.population,
        })
        .from(territorialUnits)
        .innerJoin(
          settlementTypes,
          eq(territorialUnits.settlementTypeId, settlementTypes.id),
        )
        .where(eq(territorialUnits.municipalityId, municipalityId))
        .orderBy(asc(territorialUnits.name), asc(territorialUnits.id)),
      platform
        .select({
          administrativeCentreId: municipalityGeography.administrativeCenterId,
        })
        .from(municipalityGeography)
        .where(eq(municipalityGeography.municipalityId, municipalityId))
        .limit(1),
    ])
    const administrativeCentreId =
      geographyRows[0]?.administrativeCentreId ?? null

    return units.map((unit) => ({
      id: unit.id,
      label: unit.label,
      kind: unit.kind,
      areaSquareKilometres:
        unit.areaSquareKilometres === null
          ? null
          : String(unit.areaSquareKilometres),
      population: unit.population,
      isAdministrativeCentre: unit.id === administrativeCentreId,
    }))
  }

  const openTenantConnection = async (
    route: TenantDatabaseRoute,
  ): Promise<TenantDatabaseConnection> => {
    assertOpen()
    assertDatabaseRoute(route)
    const server = await options.resolveTenantConnection(route)
    const pool = new Pool({
      ...server,
      database: route.databaseName,
      user: route.databaseRole,
      max: 2,
      connectionTimeoutMillis: server.connectionTimeoutMillis ?? 5_000,
      idleTimeoutMillis: 30_000,
      allowExitOnIdle: true,
    })
    pool.on('error', (error) => {
      options.onPoolError?.(error, route)
    })

    return {
      pool,
      database: drizzle({
        client: pool,
        schema: tenantSchema,
        casing: 'snake_case',
      }),
    }
  }

  const acquireTenantPool = async (
    municipality: ReadyMunicipality,
  ): Promise<TenantPoolEntry> =>
    withPoolMutation(async () => {
      assertOpen()
      const route = municipality.databaseRoute
      const cacheKey = [
        route.municipalityId,
        route.clusterKey,
        route.databaseName,
        route.databaseRole,
      ].join('\u0000')
      const cached = tenantConnections.get(cacheKey)
      if (cached) {
        cached.leases += 1
        tenantConnections.delete(cacheKey)
        tenantConnections.set(cacheKey, cached)
        return cached
      }

      if (tenantConnections.size >= maxCachedTenantPools) {
        const oldestUnusedEntry = [...tenantConnections.values()].find(
          (entry) => entry.leases === 0,
        )
        if (!oldestUnusedEntry) {
          recordTenantPoolState('saturated')
          throw new Error(
            `Tenant database pool capacity (${maxCachedTenantPools}) is fully in use`,
          )
        }

        tenantConnections.delete(oldestUnusedEntry.cacheKey)
        const settledConnection = await Promise.allSettled([
          oldestUnusedEntry.connection,
        ])
        const previousConnection = settledConnection[0]
        if (previousConnection?.status === 'fulfilled') {
          await previousConnection.value.pool.end()
        }
        recordTenantPoolState('evicted')
      }

      let entry!: TenantPoolEntry
      const connection = openTenantConnection(route).catch((error: unknown) => {
        entry.failed = true
        recordTenantPoolState('open-failed')
        throw error
      })
      entry = {
        cacheKey,
        connection,
        leases: 1,
        failed: false,
      }
      tenantConnections.set(cacheKey, entry)
      recordTenantPoolState('opened')
      return entry
    })

  const releaseTenantPool = async (entry: TenantPoolEntry): Promise<void> => {
    await withPoolMutation(() => {
      entry.leases -= 1
      if (entry.leases < 0) {
        throw new Error('Tenant database pool lease underflow')
      }

      if (tenantConnections.get(entry.cacheKey) !== entry) {
        return
      }
      if (entry.failed && entry.leases === 0) {
        tenantConnections.delete(entry.cacheKey)
        return
      }

      tenantConnections.delete(entry.cacheKey)
      tenantConnections.set(entry.cacheKey, entry)
    })
  }

  const withTenantDatabase = async <Result>(
    municipality: ReadyMunicipality,
    operation: (
      database: NodePgDatabase<typeof tenantSchema>,
    ) => Result | Promise<Result>,
  ): Promise<Result> => {
    const route = municipality.databaseRoute
    assertDatabaseRoute(route)
    return observeDatabaseOperation(
      'database.tenant.session',
      {
        municipalityId: municipality.id,
        municipalityKey: municipality.key,
      },
      async () => {
        const entry = await acquireTenantPool(municipality)

        try {
          const connection = await entry.connection
          recordTenantPoolState('acquired', connection.pool)
          return await operation(connection.database)
        } finally {
          const settledConnection = await Promise.allSettled([entry.connection])
          await releaseTenantPool(entry)
          const connection = settledConnection[0]
          recordTenantPoolState(
            'released',
            connection?.status === 'fulfilled'
              ? connection.value.pool
              : undefined,
          )
        }
      },
    )
  }

  const close = (): Promise<void> => {
    if (closePromise) {
      return closePromise
    }
    closed = true
    closePromise = (async () => {
      const entries = await withPoolMutation(() => {
        const snapshot = [...tenantConnections.values()]
        tenantConnections.clear()
        return snapshot
      })
      const settledConnections = await Promise.allSettled(
        entries.map((entry) => entry.connection),
      )
      const tenantPools = settledConnections.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value.pool] : [],
      )
      const closeResults = await Promise.allSettled([
        platformPool.end(),
        ...tenantPools.map(async (pool) => pool.end()),
      ])
      const failures = closeResults.flatMap((result) =>
        result.status === 'rejected' ? [result.reason] : [],
      )

      if (failures.length > 0) {
        throw new AggregateError(
          failures,
          'Failed to close one or more database pools',
        )
      }
      recordTenantPoolState('closed')
    })()
    return closePromise
  }

  return {
    checkPlatformConnection,
    resolveReadyMunicipality,
    resolveReadyMunicipalityById,
    listReadyMunicipalities,
    platformAdministrationRepository,
    logtoMembershipOperationRepository,
    listMunicipalityFeatures,
    listMunicipalityLegacyRoutes,
    findMunicipalityLegacyRedirect,
    configureMunicipalityFeatureNavigation,
    setMunicipalityFeatureEnabled,
    territorialUnitBelongsToMunicipality,
    listMunicipalityTerritorialUnits,
    withTenantDatabase,
    close,
  }
}

export type MunicipalityDatabaseRuntime = ReturnType<
  typeof createMunicipalityDatabaseRuntime
>
