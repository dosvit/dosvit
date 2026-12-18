import { randomUUID } from 'node:crypto'

import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client, Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  buildDatabaseUrl,
  loadLocalDatabaseConfig,
} from './local-database-config'
import type { MunicipalityOrganizationOperator } from './municipality-logto-organization'
import { municipalities, platformAuditEvents } from './platform/schema'
import { createPostgresMunicipalityOrganizationRegistry } from './postgres-municipality-logto-registry'

const local = loadLocalDatabaseConfig()
const suffix = randomUUID().replaceAll('-', '').slice(0, 12)
const municipalityIds = [randomUUID(), randomUUID(), randomUUID()] as const
const organizationId = `org_binding_${suffix}`
const platformAdminUrl = new URL(buildDatabaseUrl(local, local.admin))
platformAdminUrl.pathname = `/${local.platform.database}`
const pool = new Pool({
  connectionString: buildDatabaseUrl(local, local.platform),
  application_name: 'dosvit-logto-organization-binding-integration',
  connectionTimeoutMillis: 5_000,
  max: 3,
})
const platformAdmin = new Client({
  connectionString: platformAdminUrl.toString(),
  application_name: 'dosvit-logto-organization-binding-cleanup',
  connectionTimeoutMillis: 5_000,
})
const platform = drizzle({ client: pool, casing: 'snake_case' })
const registry = createPostgresMunicipalityOrganizationRegistry(platform)
const occurredAt = new Date('2026-08-01T12:00:00.000Z')
const operator: MunicipalityOrganizationOperator = {
  id: randomUUID(),
  subject: `operator_logto_binding_${suffix}`,
  organizationId: `org_operator_${suffix}`,
  displayName: 'Вигаданий оператор прив’язки',
  requestId: `logto-binding-${suffix}`,
  occurredAt,
}

beforeAll(async () => {
  await platformAdmin.connect()
  await platform.insert(municipalities).values(
    municipalityIds.map((id, index) => ({
      id,
      key: `logto-binding-${suffix}-${index + 1}`,
      name: `Вигадана громада прив’язки ${index + 1}`,
      shortName: `Громада ${index + 1}`,
      regionName: 'Неіснуюча область',
      timezone: 'Europe/Kyiv',
      theme: 'sirius',
      defaultFeatureKey: 'landing',
      logtoOrganizationId: null,
      menuEnabled: true,
      isTest: true,
      createdAt: occurredAt,
      updatedAt: occurredAt,
    })),
  )
})

afterAll(async () => {
  try {
    await platformAdmin.query('begin')
    await platformAdmin.query('set local session_replication_role = replica')
    await platformAdmin.query({
      text: 'delete from platform_audit_events where municipality_id = any($1::uuid[])',
      values: [[...municipalityIds]],
    })
    await platformAdmin.query('set local session_replication_role = origin')
    await platformAdmin.query({
      text: 'delete from municipalities where id = any($1::uuid[])',
      values: [[...municipalityIds]],
    })
    await platformAdmin.query('commit')
  } catch (error) {
    await platformAdmin.query('rollback').catch(() => undefined)
    throw error
  } finally {
    await Promise.all([pool.end(), platformAdmin.end()])
  }
})

describe('PostgreSQL municipality Logto organization registry', () => {
  it('binds and audits once, rejects reuse, and rolls back an audit failure', async () => {
    const firstMunicipalityId = municipalityIds[0]
    const secondMunicipalityId = municipalityIds[1]
    const rollbackMunicipalityId = municipalityIds[2]

    await expect(
      registry.loadTarget(firstMunicipalityId),
    ).resolves.toMatchObject({
      municipalityId: firstMunicipalityId,
      boundOrganizationId: null,
    })
    await expect(
      registry.bindOrganization(firstMunicipalityId, organizationId, operator),
    ).resolves.toBe('bound')
    await expect(
      registry.bindOrganization(firstMunicipalityId, organizationId, {
        ...operator,
        requestId: `logto-binding-rerun-${suffix}`,
      }),
    ).resolves.toBe('unchanged')
    await expect(
      registry.bindOrganization(secondMunicipalityId, organizationId, operator),
    ).resolves.toBe('organization-reused')
    await expect(
      registry.bindOrganization(
        firstMunicipalityId,
        `org_conflict_${suffix}`,
        operator,
      ),
    ).resolves.toBe('conflict')

    const storedAudit = await platform
      .select({
        action: platformAuditEvents.action,
        actorSubject: platformAuditEvents.actorSubject,
        requestId: platformAuditEvents.requestId,
        details: platformAuditEvents.details,
      })
      .from(platformAuditEvents)
      .where(eq(platformAuditEvents.municipalityId, firstMunicipalityId))
    expect(storedAudit).toEqual([
      {
        action: 'platform.municipality.logto-organization.bound',
        actorSubject: operator.subject,
        requestId: operator.requestId,
        details: {
          changedFields: ['organizationId'],
          organizationBound: true,
        },
      },
    ])
    expect(JSON.stringify(storedAudit[0]?.details)).not.toContain(
      organizationId,
    )

    await expect(
      registry.bindOrganization(
        rollbackMunicipalityId,
        `org_rollback_${suffix}`,
        { ...operator, id: 'not-a-uuid' },
      ),
    ).rejects.toThrow()
    await expect(
      registry.loadTarget(rollbackMunicipalityId),
    ).resolves.toMatchObject({ boundOrganizationId: null })
    const rollbackAudits = await platform
      .select({ id: platformAuditEvents.id })
      .from(platformAuditEvents)
      .where(eq(platformAuditEvents.municipalityId, rollbackMunicipalityId))
    expect(rollbackAudits).toEqual([])
  })
})
