import { describe, expect, it } from 'vitest'

import { createMunicipalityProfileTestFixture } from './test-fixture'

describe('Municipality Profile test fixture', () => {
  it('is deterministic and contains rich public/admin contact scenarios', () => {
    const input = [
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      'Вигадана громада',
      new Date('2026-01-01T00:00:00.000Z'),
    ] as const
    const first = createMunicipalityProfileTestFixture(...input)
    const second = createMunicipalityProfileTestFixture(...input)

    expect(first).toEqual(second)
    expect(first.profile.hotlineContacts).toHaveLength(2)
    expect(first.profile.officeHours).toHaveLength(2)
    expect(first.profile.socialLinks.facebook).toMatch(/^https:/u)
    expect(first.feedback.map(({ status }) => status)).toEqual([
      'new',
      'processed',
    ])
    expect(first.storedObjects).toHaveLength(2)
    expect(
      first.storedObjects.map(({ mediaType, ownerFeature }) => ({
        mediaType,
        ownerFeature,
      })),
    ).toEqual([
      {
        mediaType: 'application/pdf',
        ownerFeature: 'municipality-profile',
      },
      { mediaType: 'image/png', ownerFeature: 'municipality-profile' },
    ])
  })

  it('keeps disabled municipality data retained but not publicly active', () => {
    const fixture = createMunicipalityProfileTestFixture(
      '00000000-0000-4000-8000-000000000201',
      'Громада Обрій',
      'Обрій',
      new Date('2026-01-01T00:00:00.000Z'),
    )

    expect(fixture.scenario).toBe('disabled-retained')
    expect(fixture.profile.contactsEnabled).toBe(false)
    expect(fixture.profile.hotlineContacts).toEqual([])
    expect(fixture.storedObjects).toHaveLength(1)
    expect(fixture.storedObjects[0]?.mediaType).toBe('image/png')
  })
})
