import type { Client } from 'pg'
import { describe, expect, it } from 'vitest'

import type { MigrationRecord } from '../migration-model'
import type { PublicDiscussionsMigrationValue } from './public-discussions-model'
import { readPublicDiscussionsTargetValue } from './public-discussions-target-values'

type ContentObjectValue = Extract<
  PublicDiscussionsMigrationValue,
  { readonly kind: 'public-discussion-content-object' }
>

const recordFor = (
  position: number,
): MigrationRecord<PublicDiscussionsMigrationValue> => ({
  identity: {
    entityType: 'PublicDiscussionContentObject',
    legacyId: `same-image-occurrence-${position}`,
  },
  mappingKey: `PublicDiscussionContentObject:same-image-occurrence-${position}`,
  targetId: `81000000-0000-4000-8000-${String(position + 1).padStart(12, '0')}`,
  value: {
    kind: 'public-discussion-content-object',
    ownerKind: 'act-intro',
    ownerId: '82000000-0000-4000-8000-000000000001',
    objectId: '83000000-0000-4000-8000-000000000001',
    position,
  },
})

describe('Public Discussions target content-object lookup', () => {
  it('identifies repeated object use by occurrence position', async () => {
    const queries: Array<{
      readonly text: string
      readonly values: readonly unknown[]
    }> = []
    const client = {
      async query(input: {
        readonly text: string
        readonly values: unknown[]
      }) {
        queries.push(input)
        const [ownerKind, ownerId, position] = input.values
        if (typeof position !== 'number') return { rows: [] }
        return {
          rows: [
            {
              owner_kind: ownerKind,
              owner_id: ownerId,
              object_id: '83000000-0000-4000-8000-000000000001',
              position,
            },
          ],
        }
      },
    } as unknown as Client
    const records = [recordFor(0), recordFor(1)]

    const values = await Promise.all(
      records.map((record) => readPublicDiscussionsTargetValue(client, record)),
    )

    expect(values).toEqual(records.map((record) => record.value))
    expect(queries).toHaveLength(2)
    for (const [position, query] of queries.entries()) {
      expect(query.text).toContain(
        'where owner_kind = $1 and owner_id = $2 and position = $3',
      )
      expect(query.values).toEqual([
        'act-intro',
        '82000000-0000-4000-8000-000000000001',
        position,
      ])
    }
    expect(
      (values as readonly ContentObjectValue[]).map((value) => value.objectId),
    ).toEqual([
      '83000000-0000-4000-8000-000000000001',
      '83000000-0000-4000-8000-000000000001',
    ])
  })
})
