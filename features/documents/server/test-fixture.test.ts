import { describe, expect, it } from 'vitest'

import { createDocumentsTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('Documents test fixture', () => {
  it('is deterministic and covers files, governance, relations, and archives', () => {
    const first = createDocumentsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )
    const second = createDocumentsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )

    expect(second).toEqual(first)
    expect(first.documents.map((document) => document.state)).toEqual([
      'published',
      'published',
      'draft',
      'archived',
    ])
    expect(first.documents.some((document) => document.number === null)).toBe(
      true,
    )
    expect(first.documents[0]?.relatedDocumentIds).toEqual([
      first.documents[1]?.id,
    ])
    expect(first.documents[1]?.relatedDocumentIds).toEqual([])
    expect(first.archives[0]?.directories).toHaveLength(2)
    expect(
      first.archives[0]?.files.some((file) => file.objectId === null),
    ).toBe(true)
    expect(
      first.storedObjects.filter((object) => object.state === 'ready'),
    ).toHaveLength(7)
  })

  it('uses tenant-unique stable IDs and object keys', () => {
    const first = createDocumentsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )
    const second = createDocumentsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Громада Веселка',
      seededAt,
    )

    const firstIds = new Set([
      ...first.documents.map((value) => value.id),
      ...first.storedObjects.map((value) => value.id),
      ...first.archives.map((value) => value.id),
    ])
    expect(
      [...second.documents, ...second.storedObjects, ...second.archives].every(
        (value) => !firstIds.has(value.id),
      ),
    ).toBe(true)
    expect(
      first.storedObjects.every((object) =>
        object.objectKey.startsWith(
          `originals/${first.municipalityId}/documents/`,
        ),
      ),
    ).toBe(true)
  })

  it('rejects an unregistered municipality', () => {
    expect(() =>
      createDocumentsTestFixture(
        '00000000-0000-4000-8000-000000009999',
        'Невідома громада',
        seededAt,
      ),
    ).toThrow(/No Documents test fixture/u)
  })
})
