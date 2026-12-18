import { Buffer } from 'node:buffer'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { checksumExpectedMunicipalityCandidateImportRoleSeal } from '@dosvit/database/municipality-candidate-import-role-model'
import type { ClientConfig } from 'pg'
import { describe, expect, it, vi } from 'vitest'

import { checksumJson } from './canonical-json'
import {
  checksumMunicipalityFreshTargetBundle,
  municipalityMigrationCatalogChecksum,
} from './municipality-blue-green-model'
import { createTestCandidateSchemaExpectation } from './municipality-blue-green-test-fixture'
import {
  checksumMunicipalityRuntimeFleetAuthorities,
  createMunicipalityPreviewCandidateProbe,
  createMunicipalityWritableCandidateProbe,
  digestMunicipalityRuntimeFleetReadinessAttestation,
  digestMunicipalityRuntimePreviewFleetReadinessAttestation,
  MunicipalityRuntimeCredentialReadinessError,
  verifyMunicipalityRuntimeCredentialReadiness,
  verifyMunicipalityRuntimePreviewReadiness,
} from './municipality-runtime-credential-readiness'

const checksum = (character: string): string => character.repeat(64)
const municipalityId = '00000000-0000-4000-8000-000000000701'
const fleetKeyPairs = {
  api: generateKeyPairSync('ed25519'),
  jobs: generateKeyPairSync('ed25519'),
}
const fleetAuthorities = (['api', 'jobs'] as const).map((consumer) => {
  const publicKey = fleetKeyPairs[consumer].publicKey.export({
    format: 'der',
    type: 'spki',
  })
  return {
    consumer,
    keyId: createHash('sha256').update(publicKey).digest('hex'),
    publicKeySpkiBase64: publicKey.toString('base64'),
  }
})

const bundle = {
  kind: 'dosvit-municipality-fresh-target/v1',
  municipalityId,
  municipalityKey: 'fictional-blue-green',
  logtoOrganizationId: 'org_fictional_blue_green',
  catalogVersion: 1,
  catalogChecksum: municipalityMigrationCatalogChecksum,
  currentRoute: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_fictional_blue',
    databaseOwner: 'dosvit_fictional_blue_owner',
    databaseRole: 'dosvit_fictional_blue_app',
    updatedAt: '2026-08-02T09:00:00.000Z',
  },
  candidateRoute: {
    clusterKey: 'local-primary',
    databaseName: 'dosvit_fictional_green',
    databaseOwner: 'dosvit_fictional_green_owner',
    databaseRole: 'dosvit_fictional_green_preview',
  },
  candidateWritableRole: 'dosvit_fictional_green_app',
  candidateRolePrivilegeChecksum: checksum('e'),
  candidateImportRole: 'dosvit_fictional_green_import',
  candidateImportRolePrivilegeChecksum: checksum('b'),
  candidateImportRoleSealChecksum:
    checksumExpectedMunicipalityCandidateImportRoleSeal({
      databaseName: 'dosvit_fictional_green',
      databaseOwner: 'dosvit_fictional_green_owner',
      importRole: 'dosvit_fictional_green_import',
    }),
  runtimeFleetAuthorityChecksum:
    checksumMunicipalityRuntimeFleetAuthorities(fleetAuthorities),
  candidateSchema: createTestCandidateSchemaExpectation(checksum('1')),
  tenantMigrationPlan: {
    checksum: checksum('1'),
    migrationCount: 52,
    tailMigrationId: '0051_ambitious_jigsaw',
  },
  core: {
    manifestChecksum: checksum('2'),
    reconciliationChecksum: checksum('3'),
    completionEvidenceChecksum: checksum('4'),
  },
  municipalityAuthority: {
    featureKey: 'core-shell',
    manifestChecksum: checksum('2'),
    cutoverPlanChecksum: checksum('f'),
    writeOpenApprovalKey: {
      keyId: checksum('d'),
      publicKeySpkiBase64: 'ZmFrZQ==',
    },
  },
  identity: {
    manifestChecksum: checksum('5'),
    reconciliationChecksum: checksum('6'),
    completionEvidenceChecksum: checksum('7'),
  },
  identityAuthority: {
    featureKey: 'identity',
    manifestChecksum: checksum('5'),
    cutoverPlanChecksum: checksum('e'),
    writeOpenApprovalKey: {
      keyId: checksum('c'),
      publicKeySpkiBase64: 'ZmFrZQ==',
    },
  },
  featureAssignments: [],
  featureManifests: [],
  allowedBaselineRows: [
    { table: 'audit_events', rowCount: 0 },
    { table: 'dosvit_tenant_identity', rowCount: 1 },
    { table: 'landing_settings', rowCount: 1 },
    { table: 'legacy_actor_source_mappings', rowCount: 2 },
    { table: 'legacy_identity_mappings', rowCount: 0 },
    { table: 'legacy_migration_checkpoints', rowCount: 1 },
    { table: 'legacy_migration_staged_records', rowCount: 0 },
    { table: 'tenant_actors', rowCount: 2 },
  ],
  objectNamespace: {
    kind: 'empty-production-prefix',
    bucket: 'dosvit-production-objects',
    prefix: `originals/${municipalityId}/`,
  },
  cutover: { strategy: 'short-write-freeze', maximumFreezeMinutes: 30 },
} as const

const probe = {
  read: { text: 'select id from public.cutover_write_probe limit 1' },
  writes: [
    {
      kind: 'insert',
      text: 'insert into public.cutover_write_probe (id, note) values ($1, $2)',
      values: ['00000000-0000-4000-8000-000000000702', 'credential-secret'],
    },
    {
      kind: 'update',
      text: 'update public.cutover_write_probe set note = $2 where id = $1',
      values: ['00000000-0000-4000-8000-000000000702', 'updated-secret'],
    },
    {
      kind: 'delete',
      text: 'delete from public.cutover_write_probe where id = $1',
      values: ['00000000-0000-4000-8000-000000000702'],
    },
  ],
} as const

const routeChecksum = (databaseRole: string): string =>
  checksumJson({
    clusterKey: bundle.candidateRoute.clusterKey,
    databaseName: bundle.candidateRoute.databaseName,
    databaseRole,
  })

const fleetReadiness = () => {
  const consumers = ['api', 'jobs'] as const
  const authorities = fleetAuthorities
  const attestations = consumers.map((consumer, index) => {
    const authority = authorities[index]
    if (!authority) throw new Error('missing test authority')
    const payload = {
      kind: 'dosvit-municipality-runtime-fleet-readiness/v1' as const,
      consumer,
      municipalityId,
      bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
      activationEvidenceDigest: checksum('a'),
      candidateRouteUpdatedAt: '2026-08-02T10:09:00.000Z',
      routeKeyChecksums: {
        preview: routeChecksum(bundle.candidateRoute.databaseRole),
        writable: routeChecksum(bundle.candidateWritableRole),
      },
      credentialRevisionChecksum: checksum(consumer === 'api' ? 'b' : 'c'),
      deploymentRevisionChecksum: checksum(consumer === 'api' ? 'd' : 'e'),
      readyInstanceSetChecksum: checksum(consumer === 'api' ? 'f' : '1'),
      readyInstanceCount: 2,
      desiredInstanceCount: 2,
      attestedAt: '2026-08-02T10:10:00.000Z',
    }
    return {
      payload,
      keyId: authority.keyId,
      signatureBase64: sign(
        null,
        Buffer.from(
          digestMunicipalityRuntimeFleetReadinessAttestation(payload),
          'ascii',
        ),
        fleetKeyPairs[consumer].privateKey,
      ).toString('base64'),
    }
  })
  return {
    fleetAuthorities: authorities,
    fleetAttestations: attestations,
    now: () => new Date('2026-08-02T10:11:00.000Z'),
  }
}

const previewFleetReadiness = () => {
  const attestations = (['api', 'jobs'] as const).map((consumer, index) => {
    const authority = fleetAuthorities[index]
    if (!authority) throw new Error('missing test authority')
    const payload = {
      kind: 'dosvit-municipality-runtime-preview-fleet-readiness/v1' as const,
      consumer,
      municipalityId,
      bundleChecksum: checksumMunicipalityFreshTargetBundle(bundle),
      completionChecksum: checksum('7'),
      importCompletedAt: '2026-08-02T10:08:00.000Z',
      previewRouteKeyChecksum: routeChecksum(
        bundle.candidateRoute.databaseRole,
      ),
      credentialRevisionChecksum: checksum(consumer === 'api' ? 'b' : 'c'),
      deploymentRevisionChecksum: checksum(consumer === 'api' ? 'd' : 'e'),
      readyInstanceSetChecksum: checksum(consumer === 'api' ? 'f' : '1'),
      readyInstanceCount: 2,
      desiredInstanceCount: 2,
      attestedAt: '2026-08-02T10:10:00.000Z',
    }
    return {
      payload,
      keyId: authority.keyId,
      signatureBase64: sign(
        null,
        Buffer.from(
          digestMunicipalityRuntimePreviewFleetReadinessAttestation(payload),
          'ascii',
        ),
        fleetKeyPairs[consumer].privateKey,
      ).toString('base64'),
    }
  })
  return {
    fleetAuthorities,
    fleetAttestations: attestations,
    now: () => new Date('2026-08-02T10:11:00.000Z'),
  }
}

const createClientFactory = (
  options: { readonly denyWritableConsumer?: 'api' | 'jobs' } = {},
) => {
  const statements: string[] = []
  const factory = vi.fn((config: ClientConfig) => {
    const role = config.user
    const applicationName = String(config.application_name)
    const access = applicationName.endsWith('-preview') ? 'preview' : 'writable'
    const consumer = applicationName.includes('-jobs-') ? 'jobs' : 'api'
    return {
      connect: async () => undefined,
      end: async () => undefined,
      query: async (raw: string | { readonly text: string }) => {
        const text = typeof raw === 'string' ? raw : raw.text
        statements.push(`${applicationName}:${text.trim()}`)
        if (text.includes('current_database()')) {
          return {
            rows: [
              {
                currentDatabase: bundle.candidateRoute.databaseName,
                currentRole: role,
                identityCount: '1',
                municipalityId,
                identityDatabaseName: bundle.candidateRoute.databaseName,
              },
            ],
            rowCount: 1,
          }
        }
        if (/^\s*(?:insert|update|delete)\b/iu.test(text)) {
          if (
            access === 'preview' ||
            options.denyWritableConsumer === consumer
          ) {
            throw Object.assign(new Error('permission denied'), {
              code: '42501',
            })
          }
          return { rows: [], rowCount: 1 }
        }
        return { rows: [], rowCount: 1 }
      },
    } as never
  })
  return { factory, statements }
}

describe('municipality runtime credential readiness', () => {
  it('proves both live fleets mounted the read-only preview credential before activation', async () => {
    const { factory } = createClientFactory()
    const resolver = {
      resolve: vi.fn(() => ({
        host: 'candidate.internal',
        password: 'must-not-appear',
      })),
    }
    const result = await verifyMunicipalityRuntimePreviewReadiness({
      bundle,
      completionChecksum: checksum('7'),
      importCompletedAt: '2026-08-02T10:08:00.000Z',
      resolver,
      probe,
      ...previewFleetReadiness(),
      clientFactory: factory,
    })

    expect(resolver.resolve).toHaveBeenCalledTimes(2)
    expect(
      result.checks.map(({ consumer, writeResult }) => [consumer, writeResult]),
    ).toEqual([
      ['api', 'denied'],
      ['jobs', 'denied'],
    ])
    expect(result.previewReadinessChecksum).toMatch(/^[a-f0-9]{64}$/u)
    expect(JSON.stringify(result)).not.toContain('must-not-appear')
  })

  it('fails closed before probing when the preview authority root is not bundle-pinned', async () => {
    const { factory } = createClientFactory()
    const candidateProbe = createMunicipalityPreviewCandidateProbe({
      resolver: { resolve: () => ({ password: 'not-evidence' }) },
      probe,
      ...previewFleetReadiness(),
      clientFactory: factory,
    })

    await expect(
      candidateProbe.verify({
        bundle: { ...bundle, runtimeFleetAuthorityChecksum: checksum('9') },
        completionChecksum: checksum('7'),
        importCompletedAt: '2026-08-02T10:08:00.000Z',
      }),
    ).rejects.toBeInstanceOf(MunicipalityRuntimeCredentialReadinessError)
    expect(factory).not.toHaveBeenCalled()
  })

  it('proves API/jobs preview denial and writable rollback without exposing secrets', async () => {
    const { factory, statements } = createClientFactory()
    const resolver = {
      resolve: vi.fn(() => ({
        host: 'candidate.internal',
        password: 'must-not-appear',
      })),
    }
    const result = await verifyMunicipalityRuntimeCredentialReadiness({
      bundle,
      activationEvidenceDigest: checksum('a'),
      candidateRouteUpdatedAt: '2026-08-02T10:09:00.000Z',
      resolver,
      probe,
      ...fleetReadiness(),
      clientFactory: factory,
    })

    expect(resolver.resolve).toHaveBeenCalledTimes(4)
    expect(factory).toHaveBeenCalledTimes(4)
    expect(
      result.checks.map(
        ({ consumer, access, writeResult }) =>
          `${consumer}/${access}/${writeResult}`,
      ),
    ).toEqual([
      'api/preview/denied',
      'api/writable/rollback-passed',
      'jobs/preview/denied',
      'jobs/writable/rollback-passed',
    ])
    expect(result.writeReadinessChecksum).toMatch(/^[a-f0-9]{64}$/u)
    expect(JSON.stringify(result)).not.toContain('must-not-appear')
    expect(JSON.stringify(result)).not.toContain('credential-secret')
    expect(statements.some((statement) => statement.endsWith(':commit'))).toBe(
      false,
    )
    expect(
      statements.filter((statement) => statement.endsWith(':rollback')),
    ).toHaveLength(8)
  })

  it('fails closed when one fleet has no working writable DML credential', async () => {
    const { factory } = createClientFactory({ denyWritableConsumer: 'jobs' })
    const candidateProbe = createMunicipalityWritableCandidateProbe({
      resolver: {
        resolve: () => ({ password: 'not-evidence' }),
      },
      probe,
      ...fleetReadiness(),
      clientFactory: factory,
    })

    await expect(
      candidateProbe.verify({
        bundle,
        activationEvidenceDigest: checksum('a'),
        candidateRouteUpdatedAt: '2026-08-02T10:09:00.000Z',
      }),
    ).rejects.toBeInstanceOf(MunicipalityRuntimeCredentialReadinessError)
  })

  it('rejects missing or tampered live fleet rollout attestations', async () => {
    const live = fleetReadiness()
    const { factory } = createClientFactory()
    const common = {
      bundle,
      activationEvidenceDigest: checksum('a'),
      candidateRouteUpdatedAt: '2026-08-02T10:09:00.000Z',
      resolver: { resolve: () => ({ password: 'not-evidence' }) },
      probe,
      fleetAuthorities: live.fleetAuthorities,
      now: live.now,
      clientFactory: factory,
    } as const

    await expect(
      verifyMunicipalityRuntimeCredentialReadiness({
        ...common,
        fleetAttestations: live.fleetAttestations.slice(0, 1),
      }),
    ).rejects.toBeInstanceOf(MunicipalityRuntimeCredentialReadinessError)
    await expect(
      verifyMunicipalityRuntimeCredentialReadiness({
        ...common,
        fleetAttestations: live.fleetAttestations.map((attestation, index) =>
          index === 0
            ? {
                ...attestation,
                payload: {
                  ...attestation.payload,
                  readyInstanceSetChecksum: checksum('9'),
                },
              }
            : attestation,
        ),
      }),
    ).rejects.toBeInstanceOf(MunicipalityRuntimeCredentialReadinessError)
    expect(factory).not.toHaveBeenCalled()
  })

  it('rejects a probe contract that can escape its managed transactions', async () => {
    await expect(
      verifyMunicipalityRuntimeCredentialReadiness({
        bundle,
        activationEvidenceDigest: checksum('a'),
        candidateRouteUpdatedAt: '2026-08-02T10:09:00.000Z',
        resolver: { resolve: () => ({ password: 'not-evidence' }) },
        probe: {
          ...probe,
          read: { text: 'select 1; commit' },
        },
        ...fleetReadiness(),
      }),
    ).rejects.toBeInstanceOf(MunicipalityRuntimeCredentialReadinessError)
  })

  it('returns a stable checksum for identical route-key proof', async () => {
    const first = createClientFactory()
    const second = createClientFactory()
    const options = {
      bundle,
      activationEvidenceDigest: checksum('a'),
      candidateRouteUpdatedAt: '2026-08-02T10:09:00.000Z',
      resolver: { resolve: () => ({ password: 'different-private-value' }) },
      probe,
      ...fleetReadiness(),
    } as const
    const one = await verifyMunicipalityRuntimeCredentialReadiness({
      ...options,
      clientFactory: first.factory,
    })
    const two = await verifyMunicipalityRuntimeCredentialReadiness({
      ...options,
      clientFactory: second.factory,
    })
    expect(one.writeReadinessChecksum).toBe(two.writeReadinessChecksum)
    expect(one.writeReadinessChecksum).toBe(
      checksumJson({
        kind: one.kind,
        municipalityId: one.municipalityId,
        bundleChecksum: one.bundleChecksum,
        activationEvidenceDigest: one.activationEvidenceDigest,
        candidateRouteUpdatedAt: one.candidateRouteUpdatedAt,
        probeContractChecksum: one.probeContractChecksum,
        fleetAttestations: one.fleetAttestations,
        checks: one.checks,
      }),
    )
  })
})
