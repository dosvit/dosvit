import { createHash, randomUUID } from 'node:crypto'

import { Client, type ClientConfig } from 'pg'
import { z } from 'zod'

import {
  type PlatformAdministrationMutation,
  platformAdministrationMutationSchema,
} from './platform/administration'

const clusterKeyPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/u
const postgresIdentifierPattern = /^[a-z][a-z0-9_]{0,62}$/u
const sha256Pattern = /^[a-f0-9]{64}$/u

const routeTargetSchema = z
  .object({
    clusterKey: z.string().regex(clusterKeyPattern),
    databaseName: z.string().regex(postgresIdentifierPattern),
    databaseOwner: z.string().regex(postgresIdentifierPattern),
    databaseRole: z.string().regex(postgresIdentifierPattern),
  })
  .strict()

const instantSchema = z.string().datetime({ offset: true })

export const municipalityDatabaseRouteRelocationInputSchema = z
  .object({
    operation: z.enum(['move', 'rollback']),
    municipalityId: z.uuid(),
    expectedSource: routeTargetSchema.extend({
      updatedAt: instantSchema,
    }),
    destination: routeTargetSchema,
    evidence: z
      .object({
        writeFreezeEvidenceId: z.string().trim().min(1).max(200),
        writeFreezeConfirmedAt: instantSchema,
        backupCompletedAt: instantSchema,
        destinationVerifiedAt: instantSchema,
        precedingMoveEvidenceDigest: z.string().regex(sha256Pattern).nullable(),
        backupSha256: z.string().regex(sha256Pattern),
        sourceFingerprintSha256: z.string().regex(sha256Pattern),
        destinationFingerprintSha256: z.string().regex(sha256Pattern),
        backupBytes: z.number().int().min(1_000),
        migrationCount: z.number().int().min(1),
        tableCount: z.number().int().min(1),
        rowCount: z.number().int().min(1),
      })
      .strict(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.expectedSource.clusterKey === input.destination.clusterKey) {
      context.addIssue({
        code: 'custom',
        message: 'A database relocation must change the cluster key.',
        path: ['destination', 'clusterKey'],
      })
    }
    for (const field of [
      'databaseName',
      'databaseOwner',
      'databaseRole',
    ] as const) {
      if (input.expectedSource[field] !== input.destination[field]) {
        context.addIssue({
          code: 'custom',
          message: `A database relocation must preserve ${field}.`,
          path: ['destination', field],
        })
      }
    }
    if (
      input.evidence.sourceFingerprintSha256 !==
      input.evidence.destinationFingerprintSha256
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Source and destination database fingerprints must match.',
        path: ['evidence', 'destinationFingerprintSha256'],
      })
    }
    const freezeAt = Date.parse(input.evidence.writeFreezeConfirmedAt)
    const backupAt = Date.parse(input.evidence.backupCompletedAt)
    const verifiedAt = Date.parse(input.evidence.destinationVerifiedAt)
    if (freezeAt >= backupAt || backupAt >= verifiedAt) {
      context.addIssue({
        code: 'custom',
        message:
          'Relocation evidence must be ordered write-freeze, backup, verification.',
        path: ['evidence'],
      })
    }
    if (
      input.operation === 'move' &&
      input.evidence.precedingMoveEvidenceDigest !== null
    ) {
      context.addIssue({
        code: 'custom',
        message: 'A forward move cannot claim preceding move evidence.',
        path: ['evidence', 'precedingMoveEvidenceDigest'],
      })
    }
    if (input.operation !== 'rollback') return
    if (input.evidence.precedingMoveEvidenceDigest === null) {
      context.addIssue({
        code: 'custom',
        message:
          'Rollback evidence must bind the preceding move evidence digest.',
        path: ['evidence', 'precedingMoveEvidenceDigest'],
      })
    }
    const currentRouteAt = Date.parse(input.expectedSource.updatedAt)
    if (
      freezeAt <= currentRouteAt ||
      backupAt <= currentRouteAt ||
      verifiedAt <= currentRouteAt
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Rollback requires a fresh reverse-copy freeze, backup, and verification after the current route version.',
        path: ['evidence'],
      })
    }
  })

export type MunicipalityDatabaseRouteRelocationInput = z.input<
  typeof municipalityDatabaseRouteRelocationInputSchema
>

export type MunicipalityDatabaseRouteRelocationResult =
  | {
      readonly kind: 'relocated' | 'unchanged'
      readonly evidenceDigest: string
      readonly routeUpdatedAt: string
    }
  | { readonly kind: 'not-found' | 'conflict' }

type LockedRouteRow = {
  readonly clusterKey: string
  readonly databaseName: string
  readonly databaseOwner: string
  readonly databaseRole: string
  readonly status: string
  readonly updatedAt: Date
}

type PriorAuditRow = {
  readonly details: unknown
}

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === '23505'

const routeMatches = (
  route: LockedRouteRow,
  expected: {
    readonly clusterKey: string
    readonly databaseName: string
    readonly databaseOwner: string
    readonly databaseRole: string
  },
): boolean =>
  route.clusterKey === expected.clusterKey &&
  route.databaseName === expected.databaseName &&
  route.databaseOwner === expected.databaseOwner &&
  route.databaseRole === expected.databaseRole

const readEvidenceDigest = (details: unknown): string | null => {
  if (
    typeof details !== 'object' ||
    details === null ||
    !('evidenceDigest' in details) ||
    typeof details.evidenceDigest !== 'string'
  ) {
    return null
  }
  return details.evidenceDigest
}

export const digestMunicipalityDatabaseRelocationEvidence = (
  rawInput: MunicipalityDatabaseRouteRelocationInput,
): string => {
  const input = municipalityDatabaseRouteRelocationInputSchema.parse(rawInput)
  return createHash('sha256')
    .update(
      JSON.stringify({
        municipalityId: input.municipalityId,
        operation: input.operation,
        expectedSource: input.expectedSource,
        destination: input.destination,
        evidence: input.evidence,
      }),
    )
    .digest('hex')
}

/**
 * Atomically changes only the trusted platform route after the physical copy
 * has been frozen, backed up, and fingerprinted by the relocation operator.
 * The source database is deliberately untouched and remains the rollback copy.
 */
export const relocateMunicipalityDatabaseRoute = async (options: {
  readonly platform: ClientConfig
  readonly input: MunicipalityDatabaseRouteRelocationInput
  readonly mutation: PlatformAdministrationMutation
}): Promise<MunicipalityDatabaseRouteRelocationResult> => {
  const input = municipalityDatabaseRouteRelocationInputSchema.parse(
    options.input,
  )
  const mutation = platformAdministrationMutationSchema.parse(options.mutation)
  const evidenceDigest = digestMunicipalityDatabaseRelocationEvidence(input)
  const auditAction =
    input.operation === 'move'
      ? 'platform.municipality.database.relocated'
      : 'platform.municipality.database.relocation.rolled-back'
  if (
    Date.parse(input.evidence.destinationVerifiedAt) >
    mutation.occurredAt.getTime()
  ) {
    throw new Error('Relocation verification cannot occur after route switch.')
  }

  const platform = new Client({
    ...options.platform,
    application_name: 'dosvit-municipality-database-route-relocation',
    connectionTimeoutMillis: options.platform.connectionTimeoutMillis ?? 5_000,
  })
  await platform.connect()
  await platform.query('begin')

  try {
    const routeResult = await platform.query<LockedRouteRow>({
      text: `
        select
          cluster_key as "clusterKey",
          database_name as "databaseName",
          database_owner as "databaseOwner",
          database_role as "databaseRole",
          status,
          updated_at as "updatedAt"
        from tenant_databases
        where municipality_id = $1
        for update
      `,
      values: [input.municipalityId],
    })
    const current = routeResult.rows[0]
    if (!current) {
      await platform.query('rollback')
      return { kind: 'not-found' }
    }

    const priorAudit = await platform.query<PriorAuditRow>({
      text: `
        select details
        from platform_audit_events
        where municipality_id = $1
          and request_id = $2
          and action = $3
        order by occurred_at desc
        limit 1
      `,
      values: [input.municipalityId, mutation.requestId, auditAction],
    })
    if (priorAudit.rows[0]) {
      if (
        readEvidenceDigest(priorAudit.rows[0].details) === evidenceDigest &&
        routeMatches(current, input.destination)
      ) {
        await platform.query('commit')
        return {
          kind: 'unchanged',
          evidenceDigest,
          routeUpdatedAt: current.updatedAt.toISOString(),
        }
      }
      await platform.query('rollback')
      return { kind: 'conflict' }
    }

    if (
      current.status !== 'ready' ||
      !routeMatches(current, input.expectedSource) ||
      current.updatedAt.toISOString() !== input.expectedSource.updatedAt
    ) {
      await platform.query('rollback')
      return { kind: 'conflict' }
    }

    if (input.operation === 'rollback') {
      const precedingMove = await platform.query<{ readonly exists: boolean }>({
        text: `
          select exists(
            select 1
            from platform_audit_events
            where municipality_id = $1
              and action = 'platform.municipality.database.relocated'
              and details ->> 'evidenceDigest' = $2
              and details ->> 'destinationRouteUpdatedAt' = $3
              and details ->> 'sourceClusterKey' = $4
              and details ->> 'destinationClusterKey' = $5
              and details ->> 'databaseName' = $6
              and details ->> 'databaseOwner' = $7
              and details ->> 'databaseRole' = $8
          ) as exists
        `,
        values: [
          input.municipalityId,
          input.evidence.precedingMoveEvidenceDigest,
          input.expectedSource.updatedAt,
          input.destination.clusterKey,
          input.expectedSource.clusterKey,
          input.expectedSource.databaseName,
          input.expectedSource.databaseOwner,
          input.expectedSource.databaseRole,
        ],
      })
      if (!precedingMove.rows[0]?.exists) {
        await platform.query('rollback')
        return { kind: 'conflict' }
      }
    }

    const routeUpdatedAt = new Date(
      Math.max(mutation.occurredAt.getTime(), current.updatedAt.getTime() + 1),
    )
    await platform.query({
      text: `
        update tenant_databases
        set cluster_key = $2, updated_at = $3
        where municipality_id = $1
      `,
      values: [
        input.municipalityId,
        input.destination.clusterKey,
        routeUpdatedAt,
      ],
    })
    await platform.query({
      text: `
        update municipalities
        set updated_at = greatest(updated_at + interval '1 millisecond', $2)
        where id = $1
      `,
      values: [input.municipalityId, routeUpdatedAt],
    })
    await platform.query({
      text: `
        insert into platform_audit_events (
          id,
          municipality_id,
          actor_id,
          actor_subject,
          actor_organization_id,
          actor_display_name,
          request_id,
          action,
          target_feature_key,
          details,
          occurred_at,
          recorded_at
        )
        values ($1, $2, $3, $4, $5, $6, $7, $8,
          'platform-registry', $9::jsonb, $10, $11)
      `,
      values: [
        randomUUID(),
        input.municipalityId,
        mutation.actor.id,
        mutation.actor.subject,
        mutation.actor.organizationId,
        mutation.actor.displayName,
        mutation.requestId,
        auditAction,
        JSON.stringify({
          operation: input.operation,
          sourceClusterKey: input.expectedSource.clusterKey,
          destinationClusterKey: input.destination.clusterKey,
          databaseName: input.destination.databaseName,
          databaseOwner: input.destination.databaseOwner,
          databaseRole: input.destination.databaseRole,
          sourceRouteUpdatedAt: input.expectedSource.updatedAt,
          destinationRouteUpdatedAt: routeUpdatedAt.toISOString(),
          writeFreezeEvidenceId: input.evidence.writeFreezeEvidenceId,
          backupSha256: input.evidence.backupSha256,
          sourceFingerprintSha256: input.evidence.sourceFingerprintSha256,
          destinationFingerprintSha256:
            input.evidence.destinationFingerprintSha256,
          migrationCount: input.evidence.migrationCount,
          tableCount: input.evidence.tableCount,
          rowCount: input.evidence.rowCount,
          evidenceDigest,
        }),
        mutation.occurredAt,
        new Date(),
      ],
    })
    await platform.query('commit')
    return {
      kind: 'relocated',
      evidenceDigest,
      routeUpdatedAt: routeUpdatedAt.toISOString(),
    }
  } catch (error) {
    await platform.query('rollback').catch(() => undefined)
    if (isUniqueViolation(error)) return { kind: 'conflict' }
    throw error
  } finally {
    await platform.end()
  }
}
