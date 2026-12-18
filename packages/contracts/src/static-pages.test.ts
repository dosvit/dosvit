import { describe, expect, it } from 'vitest'

import {
  staticPageAttachmentDownloadInputSchema,
  staticPageGalleryImageInputSchema,
  staticPageGroupWriteSchema,
  staticPagePublicationSchema,
  staticPageSlugRedirectSchema,
  staticPageSlugSchema,
  staticPageWriteSchema,
  tiptapDocumentSchema,
} from './static-pages'

describe('Static Pages contract schemas', () => {
  it('normalizes an accepted canonical slug', () => {
    expect(staticPageSlugSchema.parse('  Testova-Storinka  ')).toBe(
      'testova-storinka',
    )
    expect(
      staticPageSlugRedirectSchema.parse({
        slug: '  Nova-Kanonichna-Storinka  ',
      }),
    ).toEqual({ slug: 'nova-kanonichna-storinka' })
  })

  it('rejects a route fragment outside the fixed slug alphabet', () => {
    expect(staticPageSlugSchema.safeParse('../admin').success).toBe(false)
    expect(staticPageSlugSchema.safeParse('сторінка').success).toBe(false)
  })

  it('accepts the deliberate Tiptap extension subset', () => {
    expect(
      tiptapDocumentSchema.parse({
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
            type: 'bulletList',
            content: [
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Пункт' }],
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toMatchObject({ type: 'doc' })
  })

  it('rejects raw HTML nodes and undeclared attributes', () => {
    expect(
      tiptapDocumentSchema.safeParse({
        type: 'doc',
        content: [{ type: 'rawHtml', html: '<script />' }],
      }).success,
    ).toBe(false)
    expect(
      tiptapDocumentSchema.safeParse({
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
  })

  it('requires a complete explicit page write shape', () => {
    expect(
      staticPageWriteSchema.parse({
        slug: 'testova-storinka',
        title: 'Тестова сторінка',
        groupId: null,
        body: { type: 'doc', content: [{ type: 'paragraph' }] },
        inMenu: false,
        menuIcon: null,
        sort: 10,
      }),
    ).toMatchObject({ gallery: [], documents: [] })
    expect(
      staticPageWriteSchema.safeParse({
        slug: 'testova-storinka',
        title: '',
      }).success,
    ).toBe(false)
  })

  it('validates attachment relation ownership inputs without storage keys', () => {
    const base = {
      slug: 'testova-storinka',
      title: 'Тестова сторінка',
      groupId: null,
      body: { type: 'doc' as const, content: [{ type: 'paragraph' as const }] },
      inMenu: false,
      menuIcon: null,
      sort: 10,
    }
    const objectId = '11000000-0000-4000-8000-000000000001'
    expect(
      staticPageWriteSchema.safeParse({
        ...base,
        gallery: [{ objectId, altText: 'Тестове зображення', sort: 10 }],
        documents: [{ objectId, title: 'Повторне посилання', sort: 10 }],
      }).success,
    ).toBe(false)
    expect(
      staticPageAttachmentDownloadInputSchema.parse({
        kind: 'gallery',
        relationId: '12000000-0000-4000-8000-000000000001',
      }),
    ).toEqual({
      kind: 'gallery',
      relationId: '12000000-0000-4000-8000-000000000001',
    })
    expect(
      staticPageAttachmentDownloadInputSchema.safeParse({
        kind: 'stored-object',
        relationId: objectId,
        objectKey: '../private',
      }).success,
    ).toBe(false)
    expect(
      staticPageGalleryImageInputSchema.parse({
        relationId: '12000000-0000-4000-8000-000000000001',
        variant: 'grid',
      }),
    ).toEqual({
      relationId: '12000000-0000-4000-8000-000000000001',
      variant: 'grid',
    })
    expect(
      staticPageGalleryImageInputSchema.safeParse({
        relationId: '12000000-0000-4000-8000-000000000001',
        variant: 'arbitrary',
        width: 999_999,
      }).success,
    ).toBe(false)
  })

  it('keeps content writes separate from publication lifecycle changes', () => {
    expect(
      staticPageWriteSchema.safeParse({
        slug: 'testova-storinka',
        title: 'Тестова сторінка',
        groupId: null,
        body: { type: 'doc', content: [{ type: 'paragraph' }] },
        inMenu: false,
        menuIcon: null,
        sort: 10,
        state: 'published',
      }).success,
    ).toBe(false)
    expect(
      staticPagePublicationSchema.parse({
        id: '10000000-0000-4000-8000-000000000013',
        state: 'published',
        publishedAt: null,
      }),
    ).toMatchObject({ state: 'published' })
    expect(
      staticPagePublicationSchema.safeParse({
        id: '10000000-0000-4000-8000-000000000013',
        state: 'draft',
        publishedAt: null,
      }).success,
    ).toBe(false)
  })

  it('requires complete normalized group writes', () => {
    expect(
      staticPageGroupWriteSchema.parse({
        slug: 'administratyvni-posluhy',
        title: 'Адміністративні послуги',
        menuIcon: 'landmark',
        isActive: true,
      }),
    ).toMatchObject({ slug: 'administratyvni-posluhy' })
    expect(
      staticPageGroupWriteSchema.safeParse({
        slug: 'invalid group',
        title: '',
        menuIcon: null,
        isActive: true,
      }).success,
    ).toBe(false)
  })
})
