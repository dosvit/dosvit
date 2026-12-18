import { eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import type {
  MunicipalityOrganizationOperator,
  MunicipalityOrganizationRegistryPort,
} from './municipality-logto-organization'
import { municipalities, platformAuditEvents } from './platform/schema'

type PlatformDatabase = NodePgDatabase<Record<string, never>>
type PlatformTransaction = Parameters<
  Parameters<PlatformDatabase['transaction']>[0]
>[0]

const organizationBindingConstraint =
  'municipalities_logto_organization_id_unique'

const isOrganizationReuseViolation = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === '23505' &&
  'constraint' in error &&
  error.constraint === organizationBindingConstraint

const nextUpdatedAt = (current: Date, requested: Date): Date =>
  new Date(Math.max(requested.getTime(), current.getTime() + 1))

const bindOrganization = async (
  transaction: PlatformTransaction,
  municipalityId: string,
  organizationId: string,
  operator: MunicipalityOrganizationOperator,
) => {
  const [current] = await transaction
    .select({
      id: municipalities.id,
      organizationId: municipalities.logtoOrganizationId,
      updatedAt: municipalities.updatedAt,
    })
    .from(municipalities)
    .where(eq(municipalities.id, municipalityId))
    .limit(1)
    .for('update')
  if (!current) return 'not-found' as const
  if (current.organizationId) {
    return current.organizationId === organizationId
      ? ('unchanged' as const)
      : ('conflict' as const)
  }

  const [owner] = await transaction
    .select({ municipalityId: municipalities.id })
    .from(municipalities)
    .where(eq(municipalities.logtoOrganizationId, organizationId))
    .limit(1)
  if (owner && owner.municipalityId !== municipalityId) {
    return 'organization-reused' as const
  }

  const updatedAt = nextUpdatedAt(current.updatedAt, operator.occurredAt)
  await transaction
    .update(municipalities)
    .set({ logtoOrganizationId: organizationId, updatedAt })
    .where(eq(municipalities.id, municipalityId))
  await transaction.insert(platformAuditEvents).values({
    id: crypto.randomUUID(),
    municipalityId,
    actorId: operator.id,
    actorSubject: operator.subject,
    actorOrganizationId: operator.organizationId,
    actorDisplayName: operator.displayName,
    requestId: operator.requestId,
    action: 'platform.municipality.logto-organization.bound',
    targetFeatureKey: 'platform-registry',
    details: {
      changedFields: ['organizationId'],
      organizationBound: true,
    },
    occurredAt: operator.occurredAt,
    recordedAt: new Date(),
  })
  return 'bound' as const
}

/** PostgreSQL registry adapter; the binding and its audit share one commit. */
export const createPostgresMunicipalityOrganizationRegistry = (
  database: PlatformDatabase,
): MunicipalityOrganizationRegistryPort => ({
  async loadTarget(municipalityId) {
    const [row] = await database
      .select({
        municipalityId: municipalities.id,
        municipalityKey: municipalities.key,
        municipalityName: municipalities.name,
        boundOrganizationId: municipalities.logtoOrganizationId,
      })
      .from(municipalities)
      .where(eq(municipalities.id, municipalityId))
      .limit(1)
    return row ?? null
  },

  async findMunicipalityByOrganizationId(organizationId) {
    const [row] = await database
      .select({ municipalityId: municipalities.id })
      .from(municipalities)
      .where(eq(municipalities.logtoOrganizationId, organizationId))
      .limit(1)
    return row?.municipalityId ?? null
  },

  async bindOrganization(municipalityId, organizationId, operator) {
    try {
      return await database.transaction((transaction) =>
        bindOrganization(transaction, municipalityId, organizationId, operator),
      )
    } catch (error) {
      if (isOrganizationReuseViolation(error)) return 'organization-reused'
      throw error
    }
  },
})
