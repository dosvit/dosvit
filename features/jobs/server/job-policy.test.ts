import { describe, expect, it } from 'vitest'

import {
  acceptsApplications,
  ageOn,
  canTransitionApplication,
  documentText,
  memberProfileEligible,
  validJobsPdf,
} from './job-policy'
import { createJobsTestFixture } from './test-fixture'

const fixture = createJobsTestFixture(
  '00000000-0000-4000-8000-000000000001',
  'Вигадана тестова громада',
  { id: '00000000-0000-4000-8000-000000009001', label: 'Тестове' },
  new Date('2026-01-01T00:00:00.000Z'),
)

describe('Jobs domain policy', () => {
  it('uses the server clock and a strict future deadline', () => {
    const open = fixture.vacancies.find(
      ({ id }) => id === fixture.ids.openVacancy,
    )
    if (!open?.applicationsCloseAt) throw new Error('Open vacancy is missing.')

    expect(acceptsApplications(open, new Date('2026-08-01T00:00:00Z'))).toBe(
      true,
    )
    expect(acceptsApplications(open, new Date(open.applicationsCloseAt))).toBe(
      false,
    )
  })

  it('checks configured missing fields instead of only supplied fields', () => {
    const profile = fixture.members.find(
      ({ actorId }) => actorId === fixture.ids.owner,
    )
    if (!profile) throw new Error('Member profile is missing.')

    expect(memberProfileEligible(profile, fixture.settings)).toBe(true)
    expect(
      memberProfileEligible(
        { ...profile, registrationAddress: null, livingAddress: null },
        fixture.settings,
      ),
    ).toBe(false)
    expect(
      memberProfileEligible(profile, {
        ...fixture.settings,
        addressMode: 'none',
      }),
    ).toBe(true)
  })

  it('accepts only ready, owned, bounded PDFs with verified signatures', () => {
    const object = fixture.storedObjects.find(
      ({ id }) => id === fixture.ids.resumeObject,
    )
    const wrong = fixture.storedObjects.find(
      ({ id }) => id === fixture.ids.wrongFeatureObject,
    )
    expect(validJobsPdf(object, fixture.municipalityId)).toBe(true)
    expect(validJobsPdf(wrong, fixture.municipalityId)).toBe(false)
    expect(
      validJobsPdf(
        object ? { ...object, hasPdfSignature: false } : object,
        fixture.municipalityId,
      ),
    ).toBe(false)
  })

  it('defines the application state graph and derives an immutable age', () => {
    expect(canTransitionApplication('new', 'in-work')).toBe(true)
    expect(canTransitionApplication('new', 'winner')).toBe(false)
    expect(canTransitionApplication('winner', 'rejected')).toBe(false)
    expect(ageOn('2000-08-02', new Date('2026-08-01T23:59:59Z'))).toBe(25)
    expect(ageOn('2000-08-02', new Date('2026-08-02T00:00:00Z'))).toBe(26)
  })

  it('extracts visible text without trusting rendered HTML', () => {
    expect(
      documentText({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: '  Тестова ' }],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'вакансія' }],
          },
        ],
      }),
    ).toBe('Тестова вакансія')
  })
})
