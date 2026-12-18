import { describe, expect, it } from 'vitest'

import { createPetitionsTestFixture } from './test-fixture'

const municipalities = {
  rich: '00000000-0000-4000-8000-000000000001',
  sparse: '00000000-0000-4000-8000-000000000101',
  disabled: '00000000-0000-4000-8000-000000000201',
} as const

describe('Petitions fictional fixtures', () => {
  it('is byte-for-byte deterministic for every registered municipality', () => {
    for (const municipalityId of Object.values(municipalities)) {
      expect(createPetitionsTestFixture(municipalityId)).toEqual(
        createPetitionsTestFixture(municipalityId),
      )
    }
  })

  it('provides rich, sparse, and disabled-retained scenarios', () => {
    const rich = createPetitionsTestFixture(municipalities.rich)
    const sparse = createPetitionsTestFixture(municipalities.sparse)
    const disabled = createPetitionsTestFixture(municipalities.disabled)

    expect(rich).toMatchObject({
      scenario: 'rich',
      featureEnabled: true,
      numberSequence: 107,
    })
    expect(new Set(rich.petitions.map(({ lifecycle }) => lifecycle))).toEqual(
      new Set([
        'pending-moderation',
        'collecting',
        'insufficient-support',
        'awaiting-response',
        'answered',
        'rejected',
      ]),
    )
    expect(rich.receptionPoints[0]?.schedules).toMatchObject([
      { position: 20, normalizedDay: null },
      { position: 10, normalizedDay: 'monday' },
    ])
    expect(sparse).toMatchObject({
      scenario: 'sparse',
      featureEnabled: true,
      numberSequence: 506,
      receptionPoints: [],
    })
    expect(disabled).toMatchObject({
      scenario: 'disabled-retained',
      featureEnabled: false,
      numberSequence: 9,
    })
    expect(disabled.petitions).toHaveLength(1)
    expect(disabled.petitions[0]?.votes).toHaveLength(1)
  })

  it('rejects unregistered municipalities instead of inventing tenant data', () => {
    expect(() =>
      createPetitionsTestFixture('00000000-0000-4000-8000-000000009999'),
    ).toThrow(/restricted to registered test municipalities/u)
  })

  it('contains only unmistakably fictional external destinations', () => {
    const fixture = createPetitionsTestFixture(municipalities.rich)
    expect(
      fixture.members.every(
        ({ actor }) => actor.email === null || actor.email.endsWith('.test'),
      ),
    ).toBe(true)
    expect(
      fixture.storedObjects.every(
        ({ objectKey, municipalityId, ownerFeature, id }) =>
          objectKey.startsWith(
            `originals/${municipalityId}/${ownerFeature}/${id}.`,
          ),
      ),
    ).toBe(true)
  })
})
