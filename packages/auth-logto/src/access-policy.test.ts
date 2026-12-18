import { describe, expect, it } from 'vitest'

import {
  dosvitAdminApiScopes,
  dosvitAdminOnlyApiScopes,
  dosvitManagerApiScopes,
  dosvitMemberApiScopes,
  dosvitPlatformOperatorApiScopes,
} from './access-policy'

const duplicates = (values: readonly string[]): readonly string[] =>
  values.filter((value, index) => values.indexOf(value) !== index)

describe('DOSVIT Logto access policy', () => {
  it('contains no duplicate permission names', () => {
    expect(duplicates(dosvitMemberApiScopes)).toEqual([])
    expect(duplicates(dosvitManagerApiScopes)).toEqual([])
    expect(duplicates(dosvitAdminApiScopes)).toEqual([])
    expect(duplicates(dosvitPlatformOperatorApiScopes)).toEqual([])
  })

  it('adds one explicit cross-client capability only to platform operators', () => {
    expect(dosvitPlatformOperatorApiScopes).toEqual([
      ...dosvitAdminApiScopes,
      'platform:operate',
    ])
    expect(dosvitAdminApiScopes).not.toContain('platform:operate')
  })

  it('keeps every member workflow available to staff', () => {
    expect(
      dosvitMemberApiScopes.filter(
        (scope) =>
          !dosvitManagerApiScopes.some((candidate) => candidate === scope),
      ),
    ).toEqual([])
  })

  it('assigns a distinct staff profile only to staff roles', () => {
    expect(dosvitMemberApiScopes).not.toContain('staff-profile:self')
    expect(dosvitManagerApiScopes).toContain('staff-profile:self')
    expect(dosvitAdminApiScopes).toContain('staff-profile:self')
    expect(dosvitPlatformOperatorApiScopes).toContain('staff-profile:self')
  })

  it('reserves membership, feature enablement, and upstream sync for admins', () => {
    const adminOnlyScopes = new Set<string>(dosvitAdminOnlyApiScopes)

    expect(dosvitAdminApiScopes).toEqual([
      ...dosvitManagerApiScopes,
      ...dosvitAdminOnlyApiScopes,
    ])
    expect(
      dosvitManagerApiScopes.filter((scope) => adminOnlyScopes.has(scope)),
    ).toEqual([])
    expect(
      dosvitMemberApiScopes.filter((scope) => adminOnlyScopes.has(scope)),
    ).toEqual([])
  })
})
