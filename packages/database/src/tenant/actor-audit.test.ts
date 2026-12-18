import { drizzle } from 'drizzle-orm/node-postgres'
import { describe, expect, it } from 'vitest'

import {
  createTenantActorProjectionRepository,
  type TenantActorProjection,
} from './actor-projection'
import {
  createTenantAuditEventRepository,
  snapshotTenantActor,
} from './audit-events'
import * as tenantSchema from './schema'

const scope = {
  municipalityId: '00000000-0000-4000-8000-000000000001',
  organizationId: 'org_test_hromada',
} as const

const projectedActor = {
  id: '00000000-0000-4000-8000-000000000003',
  municipalityId: scope.municipalityId,
  logtoSubject: 'user_test_hromada',
  logtoOrganizationId: scope.organizationId,
  profile: {
    displayName: 'Вигадана адміністраторка громади',
    email: 'admin.hromada@example.test',
    phone: '+380 00 000 10 00',
  },
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
} satisfies TenantActorProjection

const database = drizzle.mock({ schema: tenantSchema })

describe('tenant actor projection boundary', () => {
  it('rejects an invalid municipality scope before issuing a query', () => {
    expect(() =>
      createTenantActorProjectionRepository(database, {
        ...scope,
        municipalityId: 'not-a-uuid',
      }),
    ).toThrow()
  })

  it('rejects an incomplete external actor observation', async () => {
    const repository = createTenantActorProjectionRepository(database, scope)

    await expect(
      repository.project({
        subject: '',
        profile: {
          displayName: null,
          email: null,
          phone: null,
        },
        observedAt: new Date(),
      }),
    ).rejects.toThrow()
  })
})

describe('tenant audit boundary', () => {
  it('rejects an invalid scope before issuing a query', () => {
    expect(() =>
      createTenantAuditEventRepository(database, {
        ...scope,
        organizationId: '',
      }),
    ).toThrow()
  })

  it('creates an immutable actor snapshot without scopes or roles', () => {
    expect(snapshotTenantActor(projectedActor)).toEqual({
      kind: 'authenticated',
      id: projectedActor.id,
      municipalityId: scope.municipalityId,
      subject: projectedActor.logtoSubject,
      organizationId: scope.organizationId,
      displayName: projectedActor.profile.displayName,
    })
  })

  it('rejects an authenticated actor from another municipality', async () => {
    const repository = createTenantAuditEventRepository(database, scope)

    await expect(
      repository.append({
        actor: {
          ...snapshotTenantActor(projectedActor),
          municipalityId: '00000000-0000-4000-8000-000000000101',
        },
        requestId: 'request_test_cross_tenant',
        featureKey: 'municipality-profile',
        action: 'municipality-profile.updated',
        target: {
          type: 'municipality-profile',
          id: scope.municipalityId,
        },
        occurredAt: new Date(),
      }),
    ).rejects.toThrow(/does not belong/)
  })

  it('rejects half-specified audit targets before issuing a query', async () => {
    const repository = createTenantAuditEventRepository(database, scope)

    await expect(
      repository.append({
        actor: { kind: 'system', name: 'test-seeder' },
        requestId: null,
        featureKey: 'platform',
        action: 'test.invalid-target',
        target: {
          type: '',
          id: scope.municipalityId,
        },
        occurredAt: new Date(),
      }),
    ).rejects.toThrow()
  })
})
