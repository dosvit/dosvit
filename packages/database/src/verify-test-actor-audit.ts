import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import {
  buildDatabaseUrl,
  type LocalDatabaseConfig,
} from './local-database-config'
import { createMemberProfileTestFixture } from './member-profile-test-fixture'
import {
  createTenantActorProjectionRepository,
  type TenantIdentityScope,
} from './tenant/actor-projection'
import {
  createTenantAuditEventRepository,
  snapshotTenantActor,
} from './tenant/audit-events'
import * as tenantSchema from './tenant/schema'
import { auditEvents, tenantActors } from './tenant/schema'
import { testMunicipalities } from './test-municipality-fleet'
import { verifyImmutableActorAndAudit } from './verify-test-immutable-records'

const verifyMunicipalityActorAudit = async (
  config: LocalDatabaseConfig,
  fixtureIndex: number,
): Promise<void> => {
  const fixture = testMunicipalities[fixtureIndex]
  const identity = config.testTenants[fixtureIndex]
  if (!fixture || !identity) {
    throw new Error(`Missing actor/audit test target ${fixtureIndex}`)
  }

  const client = new Client({
    connectionString: buildDatabaseUrl(config, identity),
    application_name: 'dosvit-actor-audit-verifier',
    connectionTimeoutMillis: 5_000,
  })
  await client.connect()

  try {
    const database = drizzle({
      client,
      schema: tenantSchema,
      casing: 'snake_case',
    })
    const scope = {
      municipalityId: fixture.id,
      organizationId: fixture.logtoOrganizationId,
    } satisfies TenantIdentityScope
    const actorRepository = createTenantActorProjectionRepository(
      database,
      scope,
    )
    const auditRepository = createTenantAuditEventRepository(database, scope)
    const seededActor = await actorRepository.findByLogtoSubject(
      fixture.actor.subject,
    )
    if (
      !seededActor ||
      seededActor.id !== fixture.actor.id ||
      seededActor.profile.displayName !== fixture.actor.displayName
    ) {
      throw new Error(`Actor projection seed mismatch for ${fixture.key}`)
    }

    const appended = await auditRepository.append({
      actor: snapshotTenantActor(seededActor),
      requestId: `verify:${fixture.key}`,
      featureKey: 'municipality-profile',
      action: 'municipality-profile.verification-update',
      target: {
        type: 'municipality-profile',
        id: fixture.id,
      },
      details: { changedFields: ['displayName'] },
      occurredAt: new Date('2026-01-02T00:00:00.000Z'),
    })
    const updatedActor = await actorRepository.project({
      subject: fixture.actor.subject,
      profile: {
        displayName: `${fixture.actor.displayName} (оновлено)`,
        email: fixture.actor.email,
        phone: fixture.actor.phone,
      },
      observedAt: new Date('2026-01-02T00:00:01.000Z'),
    })
    if (updatedActor.id !== seededActor.id) {
      throw new Error(
        `Actor identity changed during projection for ${fixture.key}`,
      )
    }

    const [storedEvent] = await database
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.id, appended.id))
    if (
      storedEvent?.actorDisplayName !== fixture.actor.displayName ||
      storedEvent.actorSubject !== fixture.actor.subject ||
      storedEvent.actorOrganizationId !== fixture.logtoOrganizationId
    ) {
      throw new Error(`Audit actor snapshot changed for ${fixture.key}`)
    }

    let crossTenantRejected = false
    try {
      await auditRepository.append({
        actor: {
          ...snapshotTenantActor(updatedActor),
          organizationId: 'org_another_municipality',
        },
        requestId: `verify-cross-tenant:${fixture.key}`,
        featureKey: 'municipality-profile',
        action: 'municipality-profile.invalid-update',
        target: null,
        occurredAt: new Date('2026-01-02T00:00:02.000Z'),
      })
    } catch (error) {
      crossTenantRejected =
        error instanceof Error && error.message.includes('does not belong')
    }
    if (!crossTenantRejected) {
      throw new Error(
        `Cross-tenant audit actor was accepted for ${fixture.key}`,
      )
    }

    await auditRepository.append({
      actor: { kind: 'system', name: 'actor-audit-verifier' },
      requestId: null,
      featureKey: 'platform',
      action: 'actor-audit.verification-completed',
      target: null,
      details: { municipalityKey: fixture.key },
      occurredAt: new Date('2026-01-02T00:00:03.000Z'),
    })

    await verifyImmutableActorAndAudit(client, fixture.actor.id, appended.id)

    const restoredActor = await actorRepository.project({
      subject: fixture.actor.subject,
      profile: {
        displayName: fixture.actor.displayName,
        email: fixture.actor.email,
        phone: fixture.actor.phone,
      },
      observedAt: new Date('2026-01-02T00:00:04.000Z'),
    })
    if (restoredActor.id !== fixture.actor.id) {
      throw new Error(`Actor projection restore changed ID for ${fixture.key}`)
    }

    const actorRows = await database
      .select({ id: tenantActors.id })
      .from(tenantActors)
    const expectedActorIds = new Set(
      createMemberProfileTestFixture(fixture).actors.map(({ id }) => id),
    )
    if (
      actorRows.length !== expectedActorIds.size ||
      actorRows.some(({ id }) => !expectedActorIds.has(id))
    ) {
      throw new Error(`Actor projection is not idempotent for ${fixture.key}`)
    }
  } finally {
    await client.end()
  }
}

export const verifyTestActorAudit = async (
  config: LocalDatabaseConfig,
): Promise<void> => {
  for (const fixtureIndex of testMunicipalities.keys()) {
    await verifyMunicipalityActorAudit(config, fixtureIndex)
  }
}
