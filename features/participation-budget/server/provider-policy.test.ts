import { describe, expect, it } from 'vitest'

import { resolveParticipationBudgetPresentation } from './provider-policy'
import { createParticipationBudgetTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')
const fixture = createParticipationBudgetTestFixture(
  '00000000-0000-4000-8000-000000000001',
  seededAt,
)

describe('Participation Budget provider policy', () => {
  it('derives only provider-origin links and exposes a matching snapshot', () => {
    expect(
      resolveParticipationBudgetPresentation(
        fixture.settings.providerBaseUrl,
        fixture.snapshot,
      ),
    ).toMatchObject({
      status: 'cached-summary',
      links: {
        home: 'https://participation.example.test/',
        projects: 'https://participation.example.test/projects',
        submitProject: 'https://participation.example.test/projects/create',
      },
    })
  })

  it('retains but does not expose a snapshot after the provider changes', () => {
    expect(
      resolveParticipationBudgetPresentation(
        'https://replacement.example.test/',
        fixture.snapshot,
      ),
    ).toEqual({
      status: 'external-link-only',
      links: {
        home: 'https://replacement.example.test/',
        projects: 'https://replacement.example.test/projects',
        submitProject: 'https://replacement.example.test/projects/create',
      },
      snapshot: null,
      reason: 'provider-changed',
    })
  })

  it('does not expose a project link from another origin', () => {
    if (!fixture.snapshot) throw new Error('Expected rich snapshot.')
    const poisoned = structuredClone(fixture.snapshot)
    const first = poisoned.projects[0]
    if (!first) throw new Error('Expected project fixture.')
    poisoned.projects[0] = {
      ...first,
      externalUrl: 'https://elsewhere.example.test/projects/unsafe',
    }
    expect(
      resolveParticipationBudgetPresentation(
        fixture.settings.providerBaseUrl,
        poisoned,
      ),
    ).toMatchObject({
      status: 'external-link-only',
      reason: 'provider-changed',
    })
  })
})
