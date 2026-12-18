import { describe, expect, it } from 'vitest'

import { MunicipalityLogtoOrganizationError } from './municipality-logto-organization'
import {
  loadMunicipalityOrganizationCliConfig,
  municipalityOrganizationApplyConfirmation,
  municipalityOrganizationFailure,
  parseMunicipalityOrganizationArguments,
} from './provision-municipality-logto-organization'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const baseEnvironment = {
  DOSVIT_PLATFORM_DATABASE_URL:
    'postgresql://platform-user:platform-secret@db.example.test/dosvit_platform',
  DOSVIT_LOGTO_ENDPOINT: 'https://identity.example.test',
  DOSVIT_LOGTO_API_RESOURCE: 'https://api.example.test',
  DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE: 'https://identity.example.test/api',
  DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: 'private-management-client',
  DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET: 'private-management-secret',
}

describe('municipality Logto organization CLI boundary', () => {
  it('defaults to dry-run and guards apply with an exact confirmation', () => {
    expect(
      parseMunicipalityOrganizationArguments([
        '--municipality-id',
        municipalityId,
      ]),
    ).toEqual({ municipalityId, mode: 'dry-run' })
    expect(
      parseMunicipalityOrganizationArguments([
        '--municipality-id',
        municipalityId,
        '--apply',
        '--confirm',
        municipalityOrganizationApplyConfirmation,
      ]),
    ).toEqual({ municipalityId, mode: 'apply' })

    expect(() =>
      parseMunicipalityOrganizationArguments([
        '--municipality-id',
        municipalityId,
        '--apply',
      ]),
    ).toThrow(/requires confirmation/)
    expect(() =>
      parseMunicipalityOrganizationArguments([
        '--municipality-id',
        municipalityId,
        '--confirm',
        municipalityOrganizationApplyConfirmation,
      ]),
    ).toThrow(/Dry-run/)
    expect(() =>
      parseMunicipalityOrganizationArguments(['--municipality-id', 'not-uuid']),
    ).toThrow()
  })

  it('requires audit identity only for apply and keeps credentials private', () => {
    const dryRun = loadMunicipalityOrganizationCliConfig(
      baseEnvironment,
      'dry-run',
    )
    expect(dryRun.operator).toBeUndefined()

    const occurredAt = new Date('2026-08-01T12:00:00.000Z')
    const apply = loadMunicipalityOrganizationCliConfig(
      {
        ...baseEnvironment,
        DOSVIT_PROVISION_OPERATOR_ID: '20000000-0000-4000-8000-000000000002',
        DOSVIT_PROVISION_OPERATOR_SUBJECT: 'operator_private_subject',
        DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID: 'operator_private_org',
        DOSVIT_PROVISION_REQUEST_ID: 'operator-request',
      },
      'apply',
      occurredAt,
    )
    expect(apply.operator).toEqual({
      id: '20000000-0000-4000-8000-000000000002',
      subject: 'operator_private_subject',
      organizationId: 'operator_private_org',
      displayName: null,
      requestId: 'operator-request',
      occurredAt,
    })
    expect(() =>
      loadMunicipalityOrganizationCliConfig(baseEnvironment, 'apply'),
    ).toThrow()
    expect(() =>
      loadMunicipalityOrganizationCliConfig(
        { ...baseEnvironment, DOSVIT_PLATFORM_DATABASE_URL: undefined },
        'dry-run',
      ),
    ).toThrow(/explicit platform URL/)
  })

  it('emits stable code-only failures without errors, subjects, or secrets', () => {
    const error = new MunicipalityLogtoOrganizationError(
      'LOGTO_ORGANIZATION_DRIFT',
      `private failure ${baseEnvironment.DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET} operator_private_subject`,
    )
    const failure = municipalityOrganizationFailure(
      error,
      municipalityId,
      'apply',
    )
    const serialized = JSON.stringify(failure)

    expect(failure).toEqual({
      status: 'failed',
      code: 'LOGTO_ORGANIZATION_DRIFT',
      municipalityId,
      mode: 'apply',
    })
    expect(serialized).not.toContain('private-management-secret')
    expect(serialized).not.toContain('operator_private_subject')
  })
})
