import { describe, expect, it, vi } from 'vitest'

import type { MigrationManifest } from '../migration-manifest'
import {
  executeIdentityMigration,
  type IdentityMigrationDirectoryPort,
  type IdentityMigrationProjectionTarget,
} from './identity-migration-executor'
import {
  buildIdentityMigrationPlan,
  type IdentityMigrationPlanInput,
} from './identity-migration-plan'
import { identityMigrationSourceVersion } from './identity-migration-source'

const fingerprint = `hmac-sha256:${'b'.repeat(64)}`
const input: IdentityMigrationPlanInput = {
  municipalityId: '11111111-1111-4111-8111-111111111111',
  logtoOrganizationId: 'org_test_hromada',
  source: [
    {
      kind: 'admin',
      legacyId: '10',
      email: 'admin@example.test',
      displayName: 'Адміністраторка',
      active: true,
      providerIdentities: [],
    },
    {
      kind: 'citizen',
      legacyId: '20',
      email: 'citizen@example.test',
      displayName: 'Громадянка',
      active: true,
      providerIdentities: [
        { providerKey: 'bankid-nbu', subjectFingerprint: fingerprint },
      ],
    },
  ],
  decisions: [
    {
      sourceKey: 'admin:10',
      action: 'invite-new',
      organizationRole: 'admin',
    },
    {
      sourceKey: 'citizen:20',
      action: 'link-existing-logto-user',
      organizationRole: 'member',
      logtoUserId: 'user_20',
    },
  ],
}
const plan = buildIdentityMigrationPlan(input)
const manifest: MigrationManifest = {
  municipalityId: input.municipalityId,
  municipalityKey: 'test-hromada',
  featureKey: 'identity',
  source: {
    system: 'legacy-identity',
    database: 'reviewed-export',
    version: identityMigrationSourceVersion,
    exportChecksum: '1'.repeat(64),
  },
  importerVersion: 'identity/1',
  batchSize: 1_000,
}

const target = (): IdentityMigrationProjectionTarget => ({
  applyAndReconcile: vi.fn(async ({ projections }) => ({
    inserted: projections.length,
    updated: 0,
    unchanged: 0,
    reconciliation: 'matched' as const,
  })),
})

describe('identity migration execution', () => {
  it('keeps dry-run write-free and network-free', async () => {
    const directory: IdentityMigrationDirectoryPort = {
      resolveEntry: vi.fn(),
      verifyProviderIdentity: vi.fn(),
    }
    const projectionTarget = target()

    const result = await executeIdentityMigration({
      mode: 'dry-run',
      manifest,
      plan,
      providerConnectors: { 'bankid-nbu': 'bankid-nbu-connector' },
      directory,
      target: projectionTarget,
    })

    expect(result.status).toBe('dry-run')
    expect(directory.resolveEntry).not.toHaveBeenCalled()
    expect(projectionTarget.applyAndReconcile).not.toHaveBeenCalled()
  })

  it('keeps tenant projection write-free while invitation or provider work is pending', async () => {
    const directory: IdentityMigrationDirectoryPort = {
      resolveEntry: vi.fn(async ({ entry }) =>
        entry.action === 'invite-new'
          ? {
              status: 'invitation-pending' as const,
              invitationId: 'invitation_10',
            }
          : {
              status: 'ready' as const,
              logtoUserId: 'user_20',
              invitationId: null,
            },
      ),
      verifyProviderIdentity: vi.fn(async () => 'link-pending' as const),
    }
    const projectionTarget = target()

    const result = await executeIdentityMigration({
      mode: 'apply',
      manifest,
      plan,
      providerConnectors: { 'bankid-nbu': 'bankid-nbu-connector' },
      directory,
      target: projectionTarget,
    })

    expect(result).toMatchObject({
      status: 'blocked',
      counts: {
        invitationPending: 1,
        providerLinkPending: 1,
        projected: 0,
      },
      projection: null,
    })
    expect(projectionTarget.applyAndReconcile).not.toHaveBeenCalled()
  })

  it('completes only after invitation acceptance and provider-link verification', async () => {
    const directory: IdentityMigrationDirectoryPort = {
      resolveEntry: vi.fn(async ({ entry }) => ({
        status: 'ready' as const,
        logtoUserId: entry.action === 'invite-new' ? 'user_10' : 'user_20',
        invitationId: entry.action === 'invite-new' ? 'invitation_10' : null,
      })),
      verifyProviderIdentity: vi.fn(async () => 'verified' as const),
    }

    const result = await executeIdentityMigration({
      mode: 'apply',
      manifest,
      plan,
      providerConnectors: { 'bankid-nbu': 'bankid-nbu-connector' },
      directory,
      target: target(),
    })

    expect(result).toMatchObject({
      status: 'completed',
      counts: {
        invitationPending: 0,
        providerLinkPending: 0,
        projected: 2,
      },
      projection: { reconciliation: 'matched' },
    })
  })

  it('blocks before side effects while a reviewed decision is unresolved', async () => {
    const blockedPlan = buildIdentityMigrationPlan({
      ...input,
      decisions: input.decisions.map((decision) =>
        decision.sourceKey === 'citizen:20'
          ? {
              sourceKey: decision.sourceKey,
              action: 'manual-review' as const,
              reason: 'provider collision requires owner review',
            }
          : decision,
      ),
    })
    const directory: IdentityMigrationDirectoryPort = {
      resolveEntry: vi.fn(),
      verifyProviderIdentity: vi.fn(),
    }
    const projectionTarget = target()

    const result = await executeIdentityMigration({
      mode: 'apply',
      manifest,
      plan: blockedPlan,
      providerConnectors: { 'bankid-nbu': 'bankid-nbu-connector' },
      directory,
      target: projectionTarget,
    })

    expect(result.status).toBe('blocked')
    expect(directory.resolveEntry).not.toHaveBeenCalled()
    expect(projectionTarget.applyAndReconcile).not.toHaveBeenCalled()
  })
})
