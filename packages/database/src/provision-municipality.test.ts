import { describe, expect, it, vi } from 'vitest'

import { MunicipalityProvisioningError } from './municipality-provisioning'
import {
  loadMunicipalityProvisioningCliConfig,
  municipalityProvisioningFailure,
  parseMunicipalityProvisioningArguments,
} from './provision-municipality'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const baseEnvironment = {
  DOSVIT_PLATFORM_DATABASE_URL:
    'postgresql://platform-user:platform-secret@db.example.test/dosvit_platform',
  DOSVIT_PROVISION_ADMIN_DATABASE_URL:
    'postgresql://cluster-admin:admin-secret@db.example.test/postgres',
  DOSVIT_PROVISION_CLUSTER_KEY: 'production-primary',
}

describe('municipality provisioning CLI boundary', () => {
  it('requires one explicit target and supports a side-effect-free plan mode', () => {
    expect(
      parseMunicipalityProvisioningArguments([
        '--municipality-id',
        municipalityId,
        '--dry-run',
      ]),
    ).toEqual({ municipalityId, dryRun: true })
    expect(() =>
      parseMunicipalityProvisioningArguments(['--dry-run']),
    ).toThrow()
    expect(() =>
      parseMunicipalityProvisioningArguments([
        '--municipality-id',
        municipalityId,
        '--all',
      ]),
    ).toThrow(/Unknown/)
  })

  it('does not read a municipality password during dry-run', () => {
    const readSecretFile = vi.fn(() => 'must-not-be-read')
    const config = loadMunicipalityProvisioningCliConfig(
      {
        ...baseEnvironment,
        DOSVIT_PROVISION_TENANT_PASSWORD_FILE: '/run/secrets/municipality',
      },
      true,
      readSecretFile,
    )
    expect(readSecretFile).not.toHaveBeenCalled()
    expect(config).not.toHaveProperty('runtimePassword')
    expect(config).not.toHaveProperty('actor')
  })

  it('reads exactly one secret source and explicit audit identity for apply', () => {
    const secret = 'fictional-runtime-secret'
    const config = loadMunicipalityProvisioningCliConfig(
      {
        ...baseEnvironment,
        DOSVIT_PROVISION_TENANT_PASSWORD_FILE: '/run/secrets/municipality',
        DOSVIT_PROVISION_OPERATOR_ID: '10000000-0000-4000-8000-000000000002',
        DOSVIT_PROVISION_OPERATOR_SUBJECT: 'operator_fictional',
        DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID: 'org_operator_hromada',
        DOSVIT_PROVISION_REQUEST_ID: 'provision-test-request',
      },
      false,
      () => secret,
    )
    expect(config.runtimePassword).toBe(secret)
    expect(config.actor).toMatchObject({
      subject: 'operator_fictional',
      requestId: 'provision-test-request',
    })
    expect(() =>
      loadMunicipalityProvisioningCliConfig(
        {
          ...baseEnvironment,
          DOSVIT_PROVISION_TENANT_PASSWORD: secret,
          DOSVIT_PROVISION_TENANT_PASSWORD_FILE: '/run/secrets/municipality',
        },
        false,
      ),
    ).toThrow(/one municipality runtime password source/)
  })

  it('emits code-only diagnostics without connection URLs or secrets', () => {
    const secret = 'fictional-runtime-secret'
    const failure = municipalityProvisioningFailure(
      new MunicipalityProvisioningError(
        'MIGRATION_FAILED',
        `lower-level failure ${secret} ${baseEnvironment.DOSVIT_PROVISION_ADMIN_DATABASE_URL}`,
      ),
      municipalityId,
    )
    const serialized = JSON.stringify(failure)
    expect(failure).toEqual({
      status: 'failed',
      code: 'MIGRATION_FAILED',
      municipalityId,
    })
    expect(serialized).not.toContain(secret)
    expect(serialized).not.toContain('admin-secret')
  })
})
