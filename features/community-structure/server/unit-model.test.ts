import { communityStructurePublicDetailSchema } from '@dosvit/contracts/community-structure'
import { describe, expect, it } from 'vitest'

import { createCommunityStructureTestFixture } from './test-fixture'
import { type StoredCommunityStructureUnit, toPublicDetail } from './unit-model'

describe('Community Structure public projection', () => {
  it('does not leak persistence metadata through strict media contracts', () => {
    const fixture = createCommunityStructureTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const head = fixture.units.find(
      (unit) => unit.slug === 'holova-vyhadanoi-hromady',
    )
    if (!head?.photo || !head.files[0]) {
      throw new Error('The Community Structure media fixture is incomplete.')
    }

    const persistenceMetadata = {
      municipalityId: fixture.municipalityId,
      ownerFeature: 'community-structure',
      state: 'ready',
    } as const
    const unit = {
      ...head,
      photo: { ...head.photo, ...persistenceMetadata },
      files: [
        {
          ...head.files[0],
          object: { ...head.files[0].object, ...persistenceMetadata },
        },
      ],
    } as StoredCommunityStructureUnit
    const detail = toPublicDetail(
      unit,
      new Map(fixture.units.map((item) => [item.id, item])),
      new Date('2026-08-31T09:00:00.000Z'),
      {
        parties: new Map(fixture.parties.map((item) => [item.id, item])),
        commissions: new Map(
          fixture.commissions.map((item) => [item.id, item]),
        ),
      },
    )

    expect(communityStructurePublicDetailSchema.parse(detail)).toEqual(detail)
    expect(detail.photo).not.toHaveProperty('municipalityId')
    expect(detail.files[0]?.object).not.toHaveProperty('state')
  })
})
