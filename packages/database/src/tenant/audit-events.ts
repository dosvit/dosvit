import { z } from 'zod'
import type {
  TenantActorProjection,
  TenantIdentityScope,
} from './actor-projection'
import { tenantIdentityScopeSchema } from './actor-projection'
import { type AuditJsonValue, auditEvents } from './audit-schema'
import type { TenantDatabaseSession } from './tenant-database-session'

const authenticatedAuditActorSchema = z
  .object({
    kind: z.literal('authenticated'),
    id: z.uuid(),
    municipalityId: z.uuid(),
    subject: z.string().trim().min(1).max(255),
    organizationId: z.string().trim().min(1).max(80),
    displayName: z.string().trim().min(1).max(500).nullable(),
  })
  .strict()

const systemAuditActorSchema = z
  .object({
    kind: z.literal('system'),
    name: z.string().trim().min(1).max(120),
  })
  .strict()

const appendAuditEventSchema = z
  .object({
    id: z.uuid().optional(),
    actor: z.discriminatedUnion('kind', [
      authenticatedAuditActorSchema,
      systemAuditActorSchema,
    ]),
    requestId: z.string().trim().min(1).max(128).nullable(),
    featureKey: z.string().trim().min(1).max(80),
    action: z.string().trim().min(1).max(120),
    target: z
      .object({
        type: z.string().trim().min(1).max(120),
        id: z.string().trim().min(1).max(255),
      })
      .strict()
      .nullable(),
    details: z.json().optional().default({}),
    occurredAt: z.date(),
  })
  .strict()

export type AuthenticatedAuditActor = z.infer<
  typeof authenticatedAuditActorSchema
>
export type SystemAuditActor = z.infer<typeof systemAuditActorSchema>
export type AuditActor = AuthenticatedAuditActor | SystemAuditActor

export type AppendAuditEvent = Omit<
  z.input<typeof appendAuditEventSchema>,
  'details'
> & {
  readonly details?: AuditJsonValue
}

export type AppendedAuditEvent = {
  readonly id: string
  readonly municipalityId: string
  readonly recordedAt: Date
}

export type TenantAuditEventRepository = {
  readonly append: (event: AppendAuditEvent) => Promise<AppendedAuditEvent>
}

export const snapshotTenantActor = (
  actor: TenantActorProjection,
): AuthenticatedAuditActor => ({
  kind: 'authenticated',
  id: actor.id,
  municipalityId: actor.municipalityId,
  subject: actor.logtoSubject,
  organizationId: actor.logtoOrganizationId,
  displayName: actor.profile.displayName,
})

/**
 * Creates an append-only writer for one municipality database. Construct this
 * with the same Drizzle transaction as the domain repository when the audit
 * event must commit atomically with a write.
 */
export const createTenantAuditEventRepository = (
  database: TenantDatabaseSession,
  rawScope: TenantIdentityScope,
): TenantAuditEventRepository => {
  const scope = tenantIdentityScopeSchema.parse(rawScope)

  return {
    async append(rawEvent) {
      const event = appendAuditEventSchema.parse(rawEvent)
      if (
        event.actor.kind === 'authenticated' &&
        (event.actor.municipalityId !== scope.municipalityId ||
          event.actor.organizationId !== scope.organizationId)
      ) {
        throw new Error(
          'Authenticated audit actor does not belong to this municipality',
        )
      }

      const actor =
        event.actor.kind === 'authenticated'
          ? {
              actorType: event.actor.kind,
              actorId: event.actor.id,
              actorSubject: event.actor.subject,
              actorOrganizationId: event.actor.organizationId,
              actorDisplayName: event.actor.displayName,
              systemActor: null,
            }
          : {
              actorType: event.actor.kind,
              actorId: null,
              actorSubject: null,
              actorOrganizationId: null,
              actorDisplayName: null,
              systemActor: event.actor.name,
            }
      const recordedAt = new Date()
      const rows = await database
        .insert(auditEvents)
        .values({
          id: event.id ?? crypto.randomUUID(),
          municipalityId: scope.municipalityId,
          ...actor,
          requestId: event.requestId,
          featureKey: event.featureKey,
          action: event.action,
          targetType: event.target?.type ?? null,
          targetId: event.target?.id ?? null,
          details: event.details,
          occurredAt: event.occurredAt,
          recordedAt,
        })
        .returning({
          id: auditEvents.id,
          municipalityId: auditEvents.municipalityId,
          recordedAt: auditEvents.recordedAt,
        })

      const row = rows[0]
      if (!row || rows.length !== 1) {
        throw new Error('Audit append did not return exactly one row')
      }
      return row
    },
  }
}
