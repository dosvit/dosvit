import { describe, expect, it } from 'vitest'

import { createNotificationTestFixture } from './notification-test-fixture'
import { testMunicipalities } from './test-municipality-fleet'

describe('notification test fixture', () => {
  it('uses stable, test-only data for every fake municipality', () => {
    const fixtures = testMunicipalities.map(createNotificationTestFixture)

    expect(fixtures.map((fixture) => fixture.requests.length)).toEqual([
      2, 1, 1,
    ])
    expect(fixtures.map((fixture) => fixture.attempts.length)).toEqual([
      1, 1, 0,
    ])
    expect(fixtures.map((fixture) => fixture.suppressions.length)).toEqual([
      1, 1, 0,
    ])
    expect(
      fixtures.every((fixture) =>
        fixture.requests.every((item) =>
          item.recipientEmail.endsWith('@example.test'),
        ),
      ),
    ).toBe(true)
  })

  it('retains a queued Petitions request for the disabled-feature tenant', () => {
    const municipality = testMunicipalities[2]
    const fixture = createNotificationTestFixture(municipality)

    expect(
      municipality.disabledFeatures.some(({ key }) => key === 'petitions'),
    ).toBe(true)
    expect(fixture.requests).toEqual([
      expect.objectContaining({
        id: fixture.queuedRequestId,
        featureKey: 'petitions',
        state: 'pending',
      }),
    ])
  })
})
