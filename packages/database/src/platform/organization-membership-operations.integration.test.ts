import { randomUUID } from 'node:crypto'

import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client, Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from '../local-database-config'
import { createLogtoMembershipOperationRepository } from './organization-membership-operations'
import {
  logtoMembershipOperations,
  municipalities,
  platformAuditEvents,
} from './schema'

const local = loadLocalDatabaseConfig()
const suffix = randomUUID().replaceAll('-', '').slice(0, 12)
const municipalityId = randomUUID()
const operationId = randomUUID()
const actorId = randomUUID()
const organizationId = `org_membership_journal_${suffix}`
const privateEmail = `private-${suffix}@example.test`
const occurredAt = new Date('2026-08-01T15:00:00.000Z')
const platformAdminUrl = new URL(buildDatabaseUrl(local, local.admin))
platformAdminUrl.pathname = `/${local.platform.database}`
const pool = new Pool({
  connectionString: buildDatabaseUrl(local, local.platform),
  application_name: 'dosvit-membership-operation-journal-integration',
  connectionTimeoutMillis: 5_000,
  max: 2,
})
const platformAdmin = new Client({
  connectionString: platformAdminUrl.toString(),
  application_name: 'dosvit-membership-operation-journal-cleanup',
  connectionTimeoutMillis: 5_000,
})
const platform = drizzle({ client: pool, casing: 'snake_case' })
const repository = createLogtoMembershipOperationRepository(platform)

const acquireInput = {
  id: operationId,
  municipalityId,
  organizationId,
  actor: {
    id: actorId,
    subject: `membership_operator_${suffix}`,
    organizationId,
    displayName: 'Вигадана адміністраторка',
  },
  requestId: `membership-journal-${suffix}`,
  kind: 'invite',
  desiredRole: 'manager',
  invitationExpiresAt: new Date('2026-08-08T15:00:00.000Z'),
  idempotencyInput: JSON.stringify({
    kind: 'invite',
    email: privateEmail,
    role: 'manager',
    expiresInDays: 7,
  }),
  occurredAt,
} as const

beforeAll(async () => {
  await platformAdmin.connect()
  await platform.insert(municipalities).values({
    id: municipalityId,
    key: `membership-journal-${suffix}`,
    name: 'Вигадана громада журналу',
    shortName: 'Громада журналу',
    regionName: 'Неіснуюча область',
    timezone: 'Europe/Kyiv',
    theme: 'sirius',
    defaultFeatureKey: 'landing',
    logtoOrganizationId: organizationId,
    menuEnabled: true,
    isTest: true,
    createdAt: occurredAt,
    updatedAt: occurredAt,
  })
})

afterAll(async () => {
  try {
    await platformAdmin.query('begin')
    await platformAdmin.query('set local session_replication_role = replica')
    await platformAdmin.query({
      text: 'delete from platform_audit_events where municipality_id = $1',
      values: [municipalityId],
    })
    await platformAdmin.query('set local session_replication_role = origin')
    await platformAdmin.query({
      text: 'delete from logto_membership_operations where municipality_id = $1',
      values: [municipalityId],
    })
    await platformAdmin.query({
      text: 'delete from municipalities where id = $1',
      values: [municipalityId],
    })
    await platformAdmin.query('commit')
  } catch (error) {
    await platformAdmin.query('rollback').catch(() => undefined)
    throw error
  } finally {
    await Promise.all([pool.end(), platformAdmin.end()])
  }
})

describe('PostgreSQL Logto membership operation journal', () => {
  it('deduplicates input privately and audits only durable outcomes', async () => {
    const first = await repository.acquire(acquireInput)
    expect(first).toMatchObject({
      kind: 'acquired',
      operation: { id: operationId, status: 'pending', kind: 'invite' },
    })

    await expect(
      repository.acquire({
        ...acquireInput,
        requestId: `membership-journal-retry-${suffix}`,
        occurredAt: new Date('2026-08-02T15:00:00.000Z'),
        invitationExpiresAt: new Date('2026-08-09T15:00:00.000Z'),
      }),
    ).resolves.toMatchObject({
      kind: 'existing',
      operation: {
        invitationExpiresAt: acquireInput.invitationExpiresAt,
        status: 'pending',
      },
    })
    await expect(
      repository.acquire({
        ...acquireInput,
        idempotencyInput: JSON.stringify({
          kind: 'invite',
          email: `different-${suffix}@example.test`,
          role: 'manager',
          expiresInDays: 7,
        }),
      }),
    ).resolves.toEqual({ kind: 'conflict' })

    const storedRows = await platform
      .select()
      .from(logtoMembershipOperations)
      .where(eq(logtoMembershipOperations.id, operationId))
    expect(storedRows).toHaveLength(1)
    expect(JSON.stringify(storedRows)).not.toContain(privateEmail)

    await expect(
      repository.settle({
        operationId,
        municipalityId,
        outcome: 'ambiguous',
        failureCode: 'remote-outcome-unknown',
        settledAt: new Date('2026-08-01T15:01:00.000Z'),
      }),
    ).resolves.toMatchObject({
      kind: 'settled',
      operation: { status: 'ambiguous' },
    })
    await repository.settle({
      operationId,
      municipalityId,
      outcome: 'ambiguous',
      failureCode: 'remote-outcome-unknown',
      settledAt: new Date('2026-08-01T15:02:00.000Z'),
    })
    await expect(
      repository.settle({
        operationId,
        municipalityId,
        outcome: 'applied',
        remoteTargetId: `invitation_${suffix}`,
        settledAt: new Date('2026-08-01T15:03:00.000Z'),
      }),
    ).resolves.toMatchObject({
      kind: 'settled',
      operation: { status: 'applied', remoteTargetId: `invitation_${suffix}` },
    })

    const audits = await platform
      .select({
        action: platformAuditEvents.action,
        details: platformAuditEvents.details,
      })
      .from(platformAuditEvents)
      .where(eq(platformAuditEvents.municipalityId, municipalityId))
    expect(audits).toEqual([
      {
        action: 'identity.membership.invite.ambiguous',
        details: {
          operationId,
          outcome: 'ambiguous',
          failureCode: 'remote-outcome-unknown',
        },
      },
      {
        action: 'identity.membership.invite.applied',
        details: { operationId, outcome: 'applied' },
      },
    ])
    const serializedAudits = JSON.stringify(audits)
    expect(serializedAudits).not.toContain(privateEmail)
    expect(serializedAudits).not.toContain(acquireInput.actor.subject)
    expect(serializedAudits).not.toContain(organizationId)
  })
})
