import { z } from 'zod'

const postgresIdentifierSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-z][a-z0-9_]*$/u)

export const municipalityProvisioningTargetSchema = z
  .object({
    municipalityId: z.uuid(),
    municipalityKey: z
      .string()
      .min(1)
      .max(80)
      .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u),
    clusterKey: z.string().trim().min(1).max(80),
    databaseName: postgresIdentifierSchema,
    databaseOwner: postgresIdentifierSchema,
    databaseRole: postgresIdentifierSchema,
    status: z.enum(['provisioning', 'ready']),
    updatedAt: z.date(),
  })
  .strict()
  .refine(
    (target) =>
      new Set([target.databaseName, target.databaseOwner, target.databaseRole])
        .size === 3,
    { message: 'Database, owner, and runtime identifiers must differ.' },
  )

export type MunicipalityProvisioningTarget = z.output<
  typeof municipalityProvisioningTargetSchema
>

export type MunicipalityPhysicalState = {
  readonly ownerRole: 'missing' | 'valid' | 'drift'
  readonly runtimeRole: 'missing' | 'valid' | 'drift'
  readonly database: 'missing' | 'valid' | 'drift'
  readonly unexpectedRoleMembership: boolean
}

export type MunicipalityProvisioningMigrationResult = {
  readonly before: 'empty' | 'behind' | 'current'
  readonly after: 'current'
  readonly appliedMigrationCount: number
  readonly expectedMigrationCount: number
}

export type MunicipalityProvisioningIsolationResult = {
  readonly targetConnectionVerified: boolean
  readonly accessibleOtherProductDatabases: readonly string[]
}

export type MunicipalityProvisioningInitializationResult = {
  readonly tenantIdentity: 'created' | 'unchanged'
  readonly landingSettings: 'created' | 'unchanged'
}

export type MunicipalityProvisioningAuditActor = {
  readonly id: string
  readonly subject: string
  readonly organizationId: string
  readonly displayName: string | null
  readonly requestId: string
}

export type MunicipalityProvisioningPort = {
  readonly loadTarget: (
    municipalityId: string,
  ) => Promise<MunicipalityProvisioningTarget | null>
  readonly inspectPhysicalState: (
    target: MunicipalityProvisioningTarget,
  ) => Promise<MunicipalityPhysicalState>
  readonly ensurePhysicalState: (
    target: MunicipalityProvisioningTarget,
    runtimePassword: string,
  ) => Promise<MunicipalityPhysicalState>
  readonly migrate: (
    target: MunicipalityProvisioningTarget,
  ) => Promise<MunicipalityProvisioningMigrationResult>
  readonly initializeTenant: (
    target: MunicipalityProvisioningTarget,
  ) => Promise<MunicipalityProvisioningInitializationResult>
  readonly proveIsolation: (
    target: MunicipalityProvisioningTarget,
    runtimePassword: string,
  ) => Promise<MunicipalityProvisioningIsolationResult>
  readonly promote: (
    target: MunicipalityProvisioningTarget,
    actor: MunicipalityProvisioningAuditActor,
    migration: MunicipalityProvisioningMigrationResult,
  ) => Promise<'promoted' | 'already-ready' | 'conflict'>
}

export type MunicipalityProvisioningPlan = {
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly clusterKey: string
  readonly databaseName: string
  readonly databaseOwner: string
  readonly databaseRole: string
  readonly registryStatus: 'provisioning' | 'ready'
  readonly physicalState: MunicipalityPhysicalState
  readonly actions: readonly (
    | 'create-or-verify-roles-and-database'
    | 'apply-checked-tenant-migrations'
    | 'initialize-tenant-identity-and-landing'
    | 'prove-product-database-isolation'
    | 'audit-and-promote-ready'
  )[]
}

export type MunicipalityProvisioningResult = {
  readonly mode: 'dry-run' | 'apply'
  readonly plan: MunicipalityProvisioningPlan
  readonly migration: MunicipalityProvisioningMigrationResult | null
  readonly initialization: MunicipalityProvisioningInitializationResult | null
  readonly promotion: 'not-run' | 'promoted' | 'already-ready'
}

export type MunicipalityProvisioningErrorCode =
  | 'TARGET_NOT_FOUND'
  | 'TARGET_UNSAFE'
  | 'CLUSTER_MISMATCH'
  | 'PHYSICAL_INSPECTION_FAILED'
  | 'PHYSICAL_DRIFT'
  | 'PHYSICAL_PROVISIONING_FAILED'
  | 'MIGRATION_FAILED'
  | 'INITIALIZATION_FAILED'
  | 'ISOLATION_PROOF_FAILED'
  | 'PROMOTION_CONFLICT'
  | 'PROMOTION_FAILED'

export class MunicipalityProvisioningError extends Error {
  readonly code: MunicipalityProvisioningErrorCode

  constructor(code: MunicipalityProvisioningErrorCode, message: string) {
    super(message)
    this.name = 'MunicipalityProvisioningError'
    this.code = code
  }
}

const hasDrift = (state: MunicipalityPhysicalState): boolean =>
  state.ownerRole === 'drift' ||
  state.runtimeRole === 'drift' ||
  state.database === 'drift' ||
  state.unexpectedRoleMembership

const hasMissingPhysicalObject = (state: MunicipalityPhysicalState): boolean =>
  state.ownerRole === 'missing' ||
  state.runtimeRole === 'missing' ||
  state.database === 'missing'

const safeStage = async <Result>(
  code: MunicipalityProvisioningErrorCode,
  message: string,
  operation: () => Promise<Result>,
): Promise<Result> => {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof MunicipalityProvisioningError) throw error
    throw new MunicipalityProvisioningError(code, message)
  }
}

export const provisionMunicipality = async (input: {
  readonly municipalityId: string
  readonly expectedClusterKey: string
  readonly dryRun: boolean
  readonly runtimePassword?: string
  readonly actor?: MunicipalityProvisioningAuditActor
  readonly port: MunicipalityProvisioningPort
}): Promise<MunicipalityProvisioningResult> => {
  const municipalityId = z.uuid().parse(input.municipalityId)
  const expectedClusterKey = z
    .string()
    .trim()
    .min(1)
    .max(80)
    .parse(input.expectedClusterKey)
  const loaded = await safeStage(
    'PHYSICAL_INSPECTION_FAILED',
    'Municipality provisioning target inspection failed.',
    () => input.port.loadTarget(municipalityId),
  )
  if (!loaded) {
    throw new MunicipalityProvisioningError(
      'TARGET_NOT_FOUND',
      'Municipality provisioning target was not found.',
    )
  }

  const parsed = municipalityProvisioningTargetSchema.safeParse(loaded)
  if (!parsed.success) {
    throw new MunicipalityProvisioningError(
      'TARGET_UNSAFE',
      'Municipality provisioning target contains unsafe routing identifiers.',
    )
  }
  const target = parsed.data
  if (target.clusterKey !== expectedClusterKey) {
    throw new MunicipalityProvisioningError(
      'CLUSTER_MISMATCH',
      'Municipality provisioning target belongs to another database cluster.',
    )
  }

  const physicalState = await safeStage(
    'PHYSICAL_INSPECTION_FAILED',
    'Municipality physical state inspection failed.',
    () => input.port.inspectPhysicalState(target),
  )
  if (
    hasDrift(physicalState) ||
    (target.status === 'ready' && hasMissingPhysicalObject(physicalState))
  ) {
    throw new MunicipalityProvisioningError(
      'PHYSICAL_DRIFT',
      'Existing database objects conflict with the immutable registry route.',
    )
  }

  const plan: MunicipalityProvisioningPlan = {
    municipalityId: target.municipalityId,
    municipalityKey: target.municipalityKey,
    clusterKey: target.clusterKey,
    databaseName: target.databaseName,
    databaseOwner: target.databaseOwner,
    databaseRole: target.databaseRole,
    registryStatus: target.status,
    physicalState,
    actions: [
      'create-or-verify-roles-and-database',
      'apply-checked-tenant-migrations',
      'initialize-tenant-identity-and-landing',
      'prove-product-database-isolation',
      'audit-and-promote-ready',
    ],
  }
  if (input.dryRun) {
    return {
      mode: 'dry-run',
      plan,
      migration: null,
      initialization: null,
      promotion: 'not-run',
    }
  }

  const runtimePassword = z
    .string()
    .min(16)
    .max(1_024)
    .parse(input.runtimePassword)
  const actor = z
    .object({
      id: z.uuid(),
      subject: z.string().trim().min(1).max(255),
      organizationId: z.string().trim().min(1).max(80),
      displayName: z.string().trim().min(1).max(500).nullable(),
      requestId: z.string().trim().min(1).max(128),
    })
    .strict()
    .parse(input.actor)

  const ensured = await safeStage(
    'PHYSICAL_PROVISIONING_FAILED',
    'Municipality role or database provisioning failed.',
    () => input.port.ensurePhysicalState(target, runtimePassword),
  )
  if (hasDrift(ensured) || hasMissingPhysicalObject(ensured)) {
    throw new MunicipalityProvisioningError(
      'PHYSICAL_DRIFT',
      'Municipality database objects are not in the required state.',
    )
  }

  const migration = await safeStage(
    'MIGRATION_FAILED',
    'Municipality tenant migration failed.',
    () => input.port.migrate(target),
  )
  if (migration.after !== 'current') {
    throw new MunicipalityProvisioningError(
      'MIGRATION_FAILED',
      'Municipality tenant migrations are not current.',
    )
  }

  const initialization = await safeStage(
    'INITIALIZATION_FAILED',
    'Municipality tenant initialization failed.',
    () => input.port.initializeTenant(target),
  )

  const isolation = await safeStage(
    'ISOLATION_PROOF_FAILED',
    'Municipality runtime database isolation proof failed.',
    () => input.port.proveIsolation(target, runtimePassword),
  )
  if (
    !isolation.targetConnectionVerified ||
    isolation.accessibleOtherProductDatabases.length > 0
  ) {
    throw new MunicipalityProvisioningError(
      'ISOLATION_PROOF_FAILED',
      'Municipality runtime role can access an unexpected product database.',
    )
  }

  const promotion = await safeStage(
    'PROMOTION_FAILED',
    'Municipality ready promotion failed.',
    () => input.port.promote(target, actor, migration),
  )
  if (promotion === 'conflict') {
    throw new MunicipalityProvisioningError(
      'PROMOTION_CONFLICT',
      'Municipality registry changed during provisioning.',
    )
  }

  return { mode: 'apply', plan, migration, initialization, promotion }
}
