import { describe, expect, it } from 'vitest'

import {
  loadMunicipalityDatabaseRegistrationCliConfig,
  municipalityDatabaseRegistrationFailure,
  parseMunicipalityDatabaseRegistrationArguments,
} from './register-municipality-database'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const argumentsFixture = [
  '--municipality-id',
  municipalityId,
  '--cluster-key',
  'production-primary',
  '--database-name',
  'dosvit_target',
  '--database-owner',
  'dosvit_target_owner',
  '--database-role',
  'dosvit_target_app',
  '--confirm',
  'REGISTER_TENANT_DATABASE_TARGET',
] as const

describe('municipality database registration CLI boundary', () => {
  it('requires every explicit route identifier and an exact confirmation', () => {
    expect(
      parseMunicipalityDatabaseRegistrationArguments(argumentsFixture),
    ).toEqual({
      municipalityId,
      database: {
        clusterKey: 'production-primary',
        databaseName: 'dosvit_target',
        databaseOwner: 'dosvit_target_owner',
        databaseRole: 'dosvit_target_app',
      },
    })

    expect(() =>
      parseMunicipalityDatabaseRegistrationArguments(
        argumentsFixture.slice(0, -2),
      ),
    ).toThrow(/confirmation/)
    expect(() =>
      parseMunicipalityDatabaseRegistrationArguments([
        ...argumentsFixture,
        '--database-name',
        'dosvit_other',
      ]),
    ).toThrow(/repeated/)
  })

  it('rejects unsafe routing rather than deriving or normalizing it', () => {
    const maintenanceDatabase = argumentsFixture.map((value) =>
      value === 'dosvit_target' ? 'postgres' : value,
    )
    expect(() =>
      parseMunicipalityDatabaseRegistrationArguments(maintenanceDatabase),
    ).toThrow()
    expect(() =>
      parseMunicipalityDatabaseRegistrationArguments([
        '--municipality-id',
        municipalityId,
        '--confirm',
        'REGISTER_TENANT_DATABASE_TARGET',
      ]),
    ).toThrow()
  })

  it('requires an explicit audit identity and PostgreSQL platform URL', () => {
    const occurredAt = new Date('2026-08-01T12:00:00.000Z')
    const config = loadMunicipalityDatabaseRegistrationCliConfig(
      {
        DOSVIT_PLATFORM_DATABASE_URL:
          'postgresql://platform:secret@db.example.test/dosvit_platform',
        DOSVIT_PROVISION_OPERATOR_ID: '10000000-0000-4000-8000-000000000002',
        DOSVIT_PROVISION_OPERATOR_SUBJECT: 'operator_fictional',
        DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID: 'org_operator_hromada',
        DOSVIT_PROVISION_REQUEST_ID: 'registration-test-request',
      },
      occurredAt,
    )

    expect(config.mutation).toEqual({
      actor: {
        id: '10000000-0000-4000-8000-000000000002',
        subject: 'operator_fictional',
        organizationId: 'org_operator_hromada',
        displayName: null,
      },
      requestId: 'registration-test-request',
      occurredAt,
    })
    expect(() =>
      loadMunicipalityDatabaseRegistrationCliConfig({
        DOSVIT_PLATFORM_DATABASE_URL: 'https://db.example.test/dosvit_platform',
        DOSVIT_PROVISION_OPERATOR_ID: '10000000-0000-4000-8000-000000000002',
        DOSVIT_PROVISION_OPERATOR_SUBJECT: 'operator_fictional',
        DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID: 'org_operator_hromada',
      }),
    ).toThrow(/PostgreSQL/)
  })

  it('emits code-only failures', () => {
    expect(
      municipalityDatabaseRegistrationFailure(
        'DATABASE_TARGET_CONFLICT',
        municipalityId,
      ),
    ).toEqual({
      status: 'failed',
      code: 'DATABASE_TARGET_CONFLICT',
      municipalityId,
    })
  })
})
