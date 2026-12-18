import { describe, expect, it } from 'vitest'
import {
  localIdentityResult,
  municipalityBindingsToUpdate,
} from './provision-local-logto-identity'
import { testMunicipalities } from './test-municipality-fleet'

const organizationIds = Object.fromEntries(
  testMunicipalities.map(({ key }, index) => [
    key,
    `organization-${index + 1}`,
  ]),
)

describe('local Logto identity provisioning outcome', () => {
  it('reports an actual no-op as unchanged without synthetic changes', () => {
    expect(localIdentityResult([])).toEqual({
      status: 'succeeded',
      mode: 'apply',
      outcome: 'unchanged',
      changes: [],
    })
  })

  it('reports sanitized, deterministic mutation counts', () => {
    expect(
      localIdentityResult([
        'user',
        'resource-scope',
        'user',
        'municipality-binding',
      ]),
    ).toEqual({
      status: 'succeeded',
      mode: 'apply',
      outcome: 'changed',
      changes: [
        { resource: 'municipality-binding', count: 1 },
        { resource: 'resource-scope', count: 1 },
        { resource: 'user', count: 2 },
      ],
    })
  })

  it('does not schedule a municipality write when every binding is current', () => {
    const bindings = testMunicipalities.map(({ key }) => ({
      key,
      isTest: true,
      logtoOrganizationId: organizationIds[key] ?? null,
    }))

    expect(municipalityBindingsToUpdate(bindings, organizationIds)).toEqual([])
  })

  it('updates only stale municipality bindings', () => {
    const staleKey = testMunicipalities[1]?.key
    expect(staleKey).toBeDefined()
    const bindings = testMunicipalities.map(({ key }) => ({
      key,
      isTest: true,
      logtoOrganizationId:
        key === staleKey
          ? 'stale-organization'
          : (organizationIds[key] ?? null),
    }))

    expect(municipalityBindingsToUpdate(bindings, organizationIds)).toEqual([
      staleKey,
    ])
  })
})
