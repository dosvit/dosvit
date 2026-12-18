import { describe, expect, it, vi } from 'vitest'

import {
  MunicipalityProvisioningError,
  type MunicipalityProvisioningPort,
  type MunicipalityProvisioningTarget,
  provisionMunicipality,
} from './municipality-provisioning'

const target: MunicipalityProvisioningTarget = {
  municipalityId: '10000000-0000-4000-8000-000000000001',
  municipalityKey: 'fictional-hromada',
  clusterKey: 'production-primary',
  databaseName: 'dosvit_fictional_hromada',
  databaseOwner: 'dosvit_fictional_hromada_owner',
  databaseRole: 'dosvit_fictional_hromada_app',
  status: 'provisioning',
  updatedAt: new Date('2026-08-01T12:00:00.000Z'),
}

const validPhysicalState = {
  ownerRole: 'valid' as const,
  runtimeRole: 'valid' as const,
  database: 'valid' as const,
  unexpectedRoleMembership: false,
}

const actor = {
  id: '10000000-0000-4000-8000-000000000002',
  subject: 'operator_fictional',
  organizationId: 'org_operator_hromada',
  displayName: 'Вигадана операторка',
  requestId: 'municipality-provisioning-test',
}

const port = (
  overrides: Partial<MunicipalityProvisioningPort> = {},
): MunicipalityProvisioningPort => ({
  loadTarget: vi.fn(async () => target),
  inspectPhysicalState: vi.fn(async () => validPhysicalState),
  ensurePhysicalState: vi.fn(async () => validPhysicalState),
  migrate: vi.fn(async () => ({
    before: 'empty' as const,
    after: 'current' as const,
    appliedMigrationCount: 48,
    expectedMigrationCount: 48,
  })),
  initializeTenant: vi.fn(async () => ({
    tenantIdentity: 'created' as const,
    landingSettings: 'created' as const,
  })),
  proveIsolation: vi.fn(async () => ({
    targetConnectionVerified: true,
    accessibleOtherProductDatabases: [],
  })),
  promote: vi.fn(async () => 'promoted' as const),
  ...overrides,
})

describe('municipality provisioning orchestration', () => {
  it('returns a read-only plan without requiring or exposing the runtime secret', async () => {
    const result = await provisionMunicipality({
      municipalityId: target.municipalityId,
      expectedClusterKey: target.clusterKey,
      dryRun: true,
      port: port(),
    })

    expect(result).toMatchObject({
      mode: 'dry-run',
      initialization: null,
      promotion: 'not-run',
      plan: {
        registryStatus: 'provisioning',
        databaseName: target.databaseName,
      },
    })
    expect(JSON.stringify(result)).not.toContain('password')
  })

  it('fails closed for an unsafe immutable registry target', async () => {
    const unsafePort = port({
      loadTarget: vi.fn(async () => ({
        ...target,
        databaseName: 'dosvit; drop database postgres',
      })),
    })

    await expect(
      provisionMunicipality({
        municipalityId: target.municipalityId,
        expectedClusterKey: target.clusterKey,
        dryRun: true,
        port: unsafePort,
      }),
    ).rejects.toMatchObject({ code: 'TARGET_UNSAFE' })
    expect(unsafePort.ensurePhysicalState).not.toHaveBeenCalled()
  })

  it('resumes a partial physical provision and accepts an idempotent ready retry', async () => {
    const ensurePhysicalState = vi.fn(async () => validPhysicalState)
    const firstPort = port({
      inspectPhysicalState: vi.fn(async () => ({
        ...validPhysicalState,
        database: 'missing' as const,
      })),
      ensurePhysicalState,
      migrate: vi.fn(async () => ({
        before: 'behind' as const,
        after: 'current' as const,
        appliedMigrationCount: 2,
        expectedMigrationCount: 48,
      })),
    })
    const first = await provisionMunicipality({
      municipalityId: target.municipalityId,
      expectedClusterKey: target.clusterKey,
      dryRun: false,
      runtimePassword: 'fictional-runtime-secret',
      actor,
      port: firstPort,
    })
    expect(first.promotion).toBe('promoted')
    expect(first.initialization).toEqual({
      tenantIdentity: 'created',
      landingSettings: 'created',
    })
    expect(ensurePhysicalState).toHaveBeenCalledOnce()

    const retry = await provisionMunicipality({
      municipalityId: target.municipalityId,
      expectedClusterKey: target.clusterKey,
      dryRun: false,
      runtimePassword: 'fictional-runtime-secret',
      actor,
      port: port({
        loadTarget: vi.fn(async () => ({
          ...target,
          status: 'ready' as const,
        })),
        migrate: vi.fn(async () => ({
          before: 'current' as const,
          after: 'current' as const,
          appliedMigrationCount: 0,
          expectedMigrationCount: 48,
        })),
        promote: vi.fn(async () => 'already-ready' as const),
      }),
    })
    expect(retry.promotion).toBe('already-ready')
  })

  it('rejects physical drift and concurrent registry promotion', async () => {
    await expect(
      provisionMunicipality({
        municipalityId: target.municipalityId,
        expectedClusterKey: target.clusterKey,
        dryRun: false,
        runtimePassword: 'fictional-runtime-secret',
        actor,
        port: port({
          inspectPhysicalState: vi.fn(async () => ({
            ...validPhysicalState,
            database: 'drift' as const,
          })),
        }),
      }),
    ).rejects.toMatchObject({ code: 'PHYSICAL_DRIFT' })

    const readyButMissingPort = port({
      loadTarget: vi.fn(async () => ({ ...target, status: 'ready' as const })),
      inspectPhysicalState: vi.fn(async () => ({
        ...validPhysicalState,
        runtimeRole: 'missing' as const,
      })),
    })
    await expect(
      provisionMunicipality({
        municipalityId: target.municipalityId,
        expectedClusterKey: target.clusterKey,
        dryRun: false,
        runtimePassword: 'fictional-runtime-secret',
        actor,
        port: readyButMissingPort,
      }),
    ).rejects.toMatchObject({ code: 'PHYSICAL_DRIFT' })
    expect(readyButMissingPort.ensurePhysicalState).not.toHaveBeenCalled()

    await expect(
      provisionMunicipality({
        municipalityId: target.municipalityId,
        expectedClusterKey: target.clusterKey,
        dryRun: false,
        runtimePassword: 'fictional-runtime-secret',
        actor,
        port: port({ promote: vi.fn(async () => 'conflict' as const) }),
      }),
    ).rejects.toMatchObject({ code: 'PROMOTION_CONFLICT' })
  })

  it('redacts a secret leaked by a lower-level provisioning failure', async () => {
    const secret = 'fictional-runtime-secret'
    const operation = provisionMunicipality({
      municipalityId: target.municipalityId,
      expectedClusterKey: target.clusterKey,
      dryRun: false,
      runtimePassword: secret,
      actor,
      port: port({
        ensurePhysicalState: vi.fn(async () => {
          throw new Error(`connection failed with ${secret}`)
        }),
      }),
    })

    const error = await operation.catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(MunicipalityProvisioningError)
    expect(error).toMatchObject({ code: 'PHYSICAL_PROVISIONING_FAILED' })
    expect(JSON.stringify(error)).not.toContain(secret)
    expect((error as Error).message).not.toContain(secret)
  })

  it('fails before isolation and promotion when tenant initialization fails', async () => {
    const failedPort = port({
      initializeTenant: vi.fn(async () => {
        throw new Error('tenant identity drift')
      }),
    })
    await expect(
      provisionMunicipality({
        municipalityId: target.municipalityId,
        expectedClusterKey: target.clusterKey,
        dryRun: false,
        runtimePassword: 'fictional-runtime-secret',
        actor,
        port: failedPort,
      }),
    ).rejects.toMatchObject({ code: 'INITIALIZATION_FAILED' })
    expect(failedPort.proveIsolation).not.toHaveBeenCalled()
    expect(failedPort.promote).not.toHaveBeenCalled()
  })
})
