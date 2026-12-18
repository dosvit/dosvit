import { describe, expect, it } from 'vitest'

import {
  newsArticleWriteSchema,
  newsCategoryWriteSchema,
  newsColorSchema,
  newsPublicListInputSchema,
  newsPublishSchema,
  newsSlugSchema,
  newsTagMergeSchema,
  newsTagWriteSchema,
  newsTiptapDocumentSchema,
} from './news'

const articleWrite = {
  slug: 'testova-novyna',
  title: 'Вигадана тестова новина',
  teaser: 'Короткий текст винятково для автоматизованої перевірки.',
  categoryId: '31000000-0000-4000-8000-000000000001',
  tagIds: ['31000000-0000-4000-8000-000000000011'],
  body: {
    type: 'doc' as const,
    content: [
      {
        type: 'paragraph' as const,
        content: [{ type: 'text' as const, text: 'Тестовий текст.' }],
      },
    ],
  },
  isPinned: false,
  isHighlighted: false,
}

describe('News contract schemas', () => {
  it('normalizes canonical slugs and rejects route fragments', () => {
    expect(newsSlugSchema.parse('  Testova-Novyna  ')).toBe('testova-novyna')
    expect(newsSlugSchema.safeParse('../admin').success).toBe(false)
    expect(newsSlugSchema.safeParse('новина').success).toBe(false)
  })

  it('normalizes safe colors and rejects CSS payloads', () => {
    expect(newsColorSchema.parse(' #A1B2C3 ')).toBe('#a1b2c3')
    expect(newsColorSchema.parse(null)).toBeNull()
    expect(newsColorSchema.safeParse('red; display:none').success).toBe(false)
  })

  it('bounds dictionary writes and prevents self-merges', () => {
    expect(
      newsCategoryWriteSchema.parse({
        slug: ' Oholoshennia ',
        label: ' Оголошення ',
        description: null,
        color: ' #A1B2C3 ',
      }),
    ).toEqual({
      slug: 'oholoshennia',
      label: 'Оголошення',
      description: null,
      color: '#a1b2c3',
    })
    expect(
      newsTagWriteSchema.safeParse({
        slug: 'podii',
        label: '',
        color: null,
      }).success,
    ).toBe(false)
    const id = '31000000-0000-4000-8000-000000000011'
    expect(
      newsTagMergeSchema.safeParse({ sourceId: id, targetId: id }).success,
    ).toBe(false)
  })

  it('accepts the bounded News rich-text subset', () => {
    expect(
      newsTiptapDocumentSchema.parse({
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [
              {
                type: 'text',
                text: 'Заголовок',
                marks: [{ type: 'bold' }],
              },
            ],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Посилання',
                marks: [
                  {
                    type: 'link',
                    attrs: { href: 'https://example.test/news' },
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toMatchObject({ type: 'doc' })
  })

  it('accepts only managed block images with a stored-object ID and alt text', () => {
    const objectId = '31000000-0000-4000-8000-000000000021'
    expect(
      newsTiptapDocumentSchema.parse({
        type: 'doc',
        content: [
          {
            type: 'managedImage',
            attrs: { objectId, alt: '  Вигадана тестова світлина  ' },
          },
        ],
      }),
    ).toEqual({
      type: 'doc',
      content: [
        {
          type: 'managedImage',
          attrs: { objectId, alt: 'Вигадана тестова світлина' },
        },
      ],
    })

    for (const attrs of [
      { objectId: 'not-a-uuid', alt: 'Світлина' },
      { objectId, alt: '   ' },
      { objectId, alt: 'Світлина', src: 'https://attacker.example/image' },
    ]) {
      expect(
        newsTiptapDocumentSchema.safeParse({
          type: 'doc',
          content: [{ type: 'managedImage', attrs }],
        }).success,
      ).toBe(false)
    }
  })

  it('rejects raw HTML, undeclared attributes, and unsafe links', () => {
    expect(
      newsTiptapDocumentSchema.safeParse({
        type: 'doc',
        content: [{ type: 'rawHtml', html: '<script />' }],
      }).success,
    ).toBe(false)
    expect(
      newsTiptapDocumentSchema.safeParse({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            onclick: 'alert(1)',
            content: [{ type: 'text', text: 'Текст' }],
          },
        ],
      }).success,
    ).toBe(false)
    expect(
      newsTiptapDocumentSchema.safeParse({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Небезпечне посилання',
                marks: [
                  {
                    type: 'link',
                    attrs: { href: 'javascript:alert(1)' },
                  },
                ],
              },
            ],
          },
        ],
      }).success,
    ).toBe(false)
  })

  it('requires complete draft content and unique references', () => {
    expect(newsArticleWriteSchema.parse(articleWrite)).toMatchObject({
      slug: 'testova-novyna',
      coverObjectId: null,
      gallery: [],
      documentIds: [],
    })
    expect(
      newsArticleWriteSchema.safeParse({
        ...articleWrite,
        tagIds: [articleWrite.tagIds[0], articleWrite.tagIds[0]],
      }).success,
    ).toBe(false)
    expect(
      newsArticleWriteSchema.safeParse({
        ...articleWrite,
        categoryId: 'not-a-uuid',
      }).success,
    ).toBe(false)
    const objectId = '31000000-0000-4000-8000-000000000021'
    const documentId = '31000000-0000-4000-8000-000000000031'
    expect(
      newsArticleWriteSchema.safeParse({
        ...articleWrite,
        gallery: [
          { objectId, caption: null, sortOrder: 0 },
          { objectId, caption: null, sortOrder: 1 },
        ],
      }).success,
    ).toBe(false)
    expect(
      newsArticleWriteSchema.safeParse({
        ...articleWrite,
        documentIds: [documentId, documentId],
      }).success,
    ).toBe(false)
  })

  it('enforces the pinned and highlighted editorial exclusion', () => {
    expect(
      newsArticleWriteSchema.safeParse({
        ...articleWrite,
        isPinned: true,
        isHighlighted: true,
      }).success,
    ).toBe(false)
  })

  it('keeps draft writes separate from publication lifecycle', () => {
    expect(
      newsArticleWriteSchema.safeParse({
        ...articleWrite,
        state: 'published',
        publishedAt: '2026-01-01T00:00:00.000Z',
      }).success,
    ).toBe(false)
    expect(
      newsPublishSchema.parse({
        id: '31000000-0000-4000-8000-000000000021',
        publishedAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toMatchObject({ publishedAt: '2026-01-01T00:00:00.000Z' })
    expect(
      newsPublishSchema.safeParse({
        id: '31000000-0000-4000-8000-000000000021',
        publishedAt: null,
        state: 'published',
      }).success,
    ).toBe(false)
  })

  it('applies list defaults and validates publication ranges', () => {
    expect(newsPublicListInputSchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      categoryIds: [],
      tagIds: [],
    })
    expect(
      newsPublicListInputSchema.safeParse({
        publishedFrom: '2026-02-01T00:00:00.000Z',
        publishedTo: '2026-01-01T00:00:00.000Z',
      }).success,
    ).toBe(false)
    expect(
      newsPublicListInputSchema.safeParse({
        publishedFrom: '2026-01-01T10:00:00.000+02:00',
        publishedTo: '2026-01-01T08:30:00.000Z',
      }).success,
    ).toBe(true)
    expect(
      newsPublicListInputSchema.safeParse({
        publishedFrom: '2026-01-01T08:30:00.000Z',
        publishedTo: '2026-01-01T10:00:00.000+02:00',
      }).success,
    ).toBe(false)
  })
})
