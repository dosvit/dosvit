import {
  emptyPetitionDocument,
  type PetitionAdminDetail,
  petitionCreateMineSchema,
} from '@dosvit/contracts/petitions'
import { describe, expect, it } from 'vitest'

import {
  appendPetitionFile,
  createEmptyPetition,
  petitionDetailToContent,
} from './petitions-form'

describe('Petitions form mapping', () => {
  it('creates a contract-shaped citizen draft', () => {
    const draft = createEmptyPetition('8f000000-0000-4000-8000-000000000001')
    draft.title = 'Безпечний перехід біля школи'
    draft.body = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Просимо облаштувати перехід.' }],
        },
      ],
    }
    expect(petitionCreateMineSchema.safeParse(draft).success).toBe(true)
  })

  it('adds ordered upload relations without coupling to stored-object internals', () => {
    const draft = createEmptyPetition()
    appendPetitionFile(
      draft,
      '8f000000-0000-4000-8000-000000000001',
      'cover',
      null,
    )
    appendPetitionFile(
      draft,
      '8f000000-0000-4000-8000-000000000002',
      'gallery',
      'Фото',
    )
    appendPetitionFile(
      draft,
      '8f000000-0000-4000-8000-000000000003',
      'document',
      'Схема',
    )
    expect(draft.coverObjectId).toContain('0001')
    expect(draft.gallery[0]).toMatchObject({ position: 0, title: 'Фото' })
    expect(draft.documents[0]).toMatchObject({ position: 0, title: 'Схема' })
  })

  it('maps admin-only object IDs back into a lossless content update', () => {
    const detail = {
      title: 'Петиція',
      category: { id: '8f000000-0000-4000-8000-000000000001' },
      body: emptyPetitionDocument,
      media: {
        cover: {
          relationId: '8f000000-0000-4000-8000-000000000002',
          objectId: '8f000000-0000-4000-8000-000000000003',
        },
        gallery: [
          {
            objectId: '8f000000-0000-4000-8000-000000000004',
            title: 'Фото',
            position: 10,
          },
        ],
        documents: [
          {
            objectId: '8f000000-0000-4000-8000-000000000005',
            title: 'Документ',
            position: 20,
          },
        ],
      },
    } as unknown as PetitionAdminDetail
    expect(petitionDetailToContent(detail)).toMatchObject({
      title: 'Петиція',
      coverObjectId: '8f000000-0000-4000-8000-000000000003',
      gallery: [
        {
          objectId: '8f000000-0000-4000-8000-000000000004',
          title: 'Фото',
          position: 10,
        },
      ],
      documents: [
        {
          objectId: '8f000000-0000-4000-8000-000000000005',
          title: 'Документ',
          position: 20,
        },
      ],
    })
  })
})
