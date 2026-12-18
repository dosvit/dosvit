import { describe, expect, it } from 'vitest'

import { MigrationOperationalError } from './migration-error'
import {
  type PlatformLegacyRedirectPlan,
  validatePlatformLegacyRedirectPlan,
} from './platform-legacy-redirects'

const redirect = {
  id: '00000000-0000-4000-8000-000000000001',
  municipalityId: '00000000-0000-4000-8000-000000000002',
  featureKey: 'documents',
  fromPath: '/documents/legacy-42',
  toPath: '/documents/00000000-0000-4000-8000-000000000042',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as const satisfies PlatformLegacyRedirectPlan

describe('platform legacy redirect plans', () => {
  it('accepts one exact municipality and feature scope', () => {
    expect(validatePlatformLegacyRedirectPlan([redirect])).toEqual({
      municipalityId: redirect.municipalityId,
      featureKey: redirect.featureKey,
    })
    expect(validatePlatformLegacyRedirectPlan([])).toEqual({
      municipalityId: null,
      featureKey: null,
    })
  })

  it.each([
    { fromPath: '//outside.example.test' },
    { toPath: 'https://outside.example.test' },
    { toPath: '/documents?next=https://outside.example.test' },
    { fromPath: redirect.toPath, toPath: redirect.toPath },
    { featureKey: 'Documents' },
    { municipalityId: 'not-a-uuid' },
  ])('rejects unsafe redirects %#', (override) => {
    expect(() =>
      validatePlatformLegacyRedirectPlan([{ ...redirect, ...override }]),
    ).toThrow(MigrationOperationalError)
  })

  it('rejects duplicate source paths even when IDs differ', () => {
    expect(() =>
      validatePlatformLegacyRedirectPlan([
        redirect,
        {
          ...redirect,
          id: '00000000-0000-4000-8000-000000000003',
        },
      ]),
    ).toThrowError(/repeats an ID or source path/u)
  })

  it('rejects mixed municipality or feature scopes', () => {
    expect(() =>
      validatePlatformLegacyRedirectPlan([
        redirect,
        {
          ...redirect,
          id: '00000000-0000-4000-8000-000000000003',
          fromPath: '/documents/legacy-43',
          featureKey: 'broadcasts',
        },
      ]),
    ).toThrowError(/one municipality and feature/u)
  })
})
