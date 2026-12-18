import type { LogtoOrganization } from '@dosvit/auth-logto/management'
import { describe, expect, it } from 'vitest'

import { reconcileFictionalOrganizationInventory } from './local-logto-organization-inventory'

const municipalities = [
  { id: '00000000-0000-4000-8000-000000000001', key: 'test-one' },
  { id: '00000000-0000-4000-8000-000000000002', key: 'test-two' },
  { id: '00000000-0000-4000-8000-000000000003', key: 'test-three' },
] as const

const organization = (
  id: string,
  key: string,
  municipalityId?: string,
): LogtoOrganization => ({
  id,
  name: key,
  description: null,
  customData: {
    dosvitMunicipalityKey: key,
    ...(municipalityId ? { dosvitMunicipalityId: municipalityId } : {}),
  },
})

const fictionalOrganizations = municipalities.map((municipality, index) =>
  organization(`fictional-${index}`, municipality.key),
)

describe('local fictional Logto organization inventory', () => {
  it('accepts the exact fictional subset alongside imported organizations', () => {
    const result = reconcileFictionalOrganizationInventory({
      municipalities,
      organizations: [
        ...fictionalOrganizations,
        organization(
          'imported',
          'imported-municipality',
          '10000000-0000-4000-8000-000000000001',
        ),
      ],
    })

    expect([...result.keys()]).toEqual(['test-one', 'test-two', 'test-three'])
  })

  it('accepts matching UUID metadata on fictional organizations', () => {
    expect(() =>
      reconcileFictionalOrganizationInventory({
        municipalities,
        organizations: municipalities.map((municipality, index) =>
          organization(`fictional-${index}`, municipality.key, municipality.id),
        ),
      }),
    ).not.toThrow()
  })

  it('rejects missing and duplicated fictional keys', () => {
    expect(() =>
      reconcileFictionalOrganizationInventory({
        municipalities,
        organizations: fictionalOrganizations.slice(0, 2),
      }),
    ).toThrow(/test-three.*missing/u)

    expect(() =>
      reconcileFictionalOrganizationInventory({
        municipalities,
        organizations: [
          ...fictionalOrganizations,
          organization('duplicate', 'test-one'),
        ],
      }),
    ).toThrow(/test-one.*duplicated/u)
  })

  it('rejects a fictional key carrying another municipality UUID', () => {
    expect(() =>
      reconcileFictionalOrganizationInventory({
        municipalities,
        organizations: [
          organization('wrong', 'test-one', municipalities[1].id),
          ...fictionalOrganizations.slice(1),
        ],
      }),
    ).toThrow(/test-one.*another municipality identity/u)
  })

  it('rejects an imported organization claiming a fictional UUID', () => {
    expect(() =>
      reconcileFictionalOrganizationInventory({
        municipalities,
        organizations: [
          ...fictionalOrganizations,
          organization(
            'imported',
            'imported-municipality',
            municipalities[0].id,
          ),
        ],
      }),
    ).toThrow(/test-one.*claimed by another organization/u)
  })
})
