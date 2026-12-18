import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import { describe, expect, it } from 'vitest'

import {
  collectManagedImageObjectIds,
  collectManagedImageObjectOccurrences,
  sanitizedRichTextHtmlToPlainText,
  sanitizeManagedRichText,
  sanitizeRichText,
} from './index'

describe('shared rich text', () => {
  it('converts sanitizer output to visible plain text without a DOM', () => {
    expect(
      sanitizedRichTextHtmlToPlainText(
        '<h2>Заголовок &amp; тест</h2><p>Рядок&nbsp;один<br>Рядок два</p>',
      ),
    ).toBe('Заголовок & тест\nРядок один\nРядок два')
  })

  it('escapes text, deduplicates marks, and renders safe links', () => {
    const sanitized = sanitizeRichText({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: '<img src=x onerror=alert(1)>',
              marks: [
                { type: 'bold' },
                { type: 'bold' },
                { type: 'link', attrs: { href: '/details' } },
              ],
            },
          ],
        },
      ],
    })

    expect(sanitized.html).toBe(
      '<p><a href="/details" rel="noopener noreferrer"><strong>&lt;img src=x onerror=alert(1)&gt;</strong></a></p>',
    )
    expect(sanitized.document.content[0]).toMatchObject({
      type: 'paragraph',
      content: [
        {
          type: 'text',
          marks: [
            { type: 'bold' },
            { type: 'link', attrs: { href: '/details' } },
          ],
        },
      ],
    })
  })

  it('rejects raw HTML, unsafe links, and protocol-relative links', () => {
    expect(() =>
      sanitizeRichText({
        type: 'doc',
        content: [{ type: 'rawHtml', html: '<script>alert(1)</script>' }],
      }),
    ).toThrow()

    for (const href of ['javascript:alert(1)', '//attacker.example/path']) {
      expect(() =>
        sanitizeRichText({
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Посилання',
                  marks: [{ type: 'link', attrs: { href } }],
                },
              ],
            },
          ],
        }),
      ).toThrow()
    }
  })

  it('normalizes an empty document to one paragraph', () => {
    expect(sanitizeRichText({ type: 'doc', content: [] })).toEqual({
      document: {
        type: 'doc',
        content: [{ type: 'paragraph' }],
      },
      html: '<p></p>',
    })
  })

  it('renders managed block images only through the host URL resolver', () => {
    const objectId = '31000000-0000-4000-8000-000000000021'
    const sanitized = sanitizeManagedRichText(
      {
        type: 'doc',
        content: [
          {
            type: 'managedImage',
            attrs: {
              objectId,
              alt: '  Мапа <центру> & околиць  ',
            },
          },
        ],
      },
      {
        resolveManagedImageUrl: (id) =>
          `/media/${id}?variant=article&width=1600`,
      },
    )

    expect(sanitized.document.content).toEqual([
      {
        type: 'managedImage',
        attrs: { objectId, alt: 'Мапа <центру> & околиць' },
      },
    ])
    expect(sanitized.html).toBe(
      `<figure class="dosvit-managed-image"><img src="/media/${objectId}?variant=article&amp;width=1600" alt="Мапа &lt;центру&gt; &amp; околиць" loading="lazy" decoding="async"></figure>`,
    )
  })

  it('rejects missing and unsafe managed image URLs', () => {
    const document: TiptapManagedDocument = {
      type: 'doc',
      content: [
        {
          type: 'managedImage',
          attrs: {
            objectId: '31000000-0000-4000-8000-000000000021',
            alt: 'Тестове зображення',
          },
        },
      ],
    }
    for (const resolved of [
      null,
      'javascript:alert(1)',
      '//attacker.test/x',
      'https://user:secret@images.example.test/x',
    ]) {
      expect(() =>
        sanitizeManagedRichText(document, {
          resolveManagedImageUrl: () => resolved,
        }),
      ).toThrow(/did not resolve to a safe/)
    }
  })

  it('collects unique managed object IDs in document order', () => {
    const first = '31000000-0000-4000-8000-000000000021'
    const second = '31000000-0000-4000-8000-000000000022'
    const document: TiptapManagedDocument = {
      type: 'doc',
      content: [
        { type: 'managedImage', attrs: { objectId: first, alt: 'Перше' } },
        {
          type: 'blockquote',
          content: [
            {
              type: 'managedImage',
              attrs: { objectId: second, alt: 'Друге' },
            },
            {
              type: 'managedImage',
              attrs: { objectId: first, alt: 'Перше повторно' },
            },
          ],
        },
      ],
    }

    expect(collectManagedImageObjectIds(document)).toEqual([first, second])
    expect(collectManagedImageObjectOccurrences(document)).toEqual([
      first,
      second,
      first,
    ])
  })

  it('supports managed tables recursively without widening generic rich text', () => {
    const objectId = '31000000-0000-4000-8000-000000000023'
    const document: TiptapManagedDocument = {
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableHeader',
                  attrs: { colspan: 2, rowspan: 1, colwidth: [240, 320] },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Пропозиція' }],
                    },
                  ],
                },
                {
                  type: 'tableCell',
                  attrs: { colspan: 1, rowspan: 2, colwidth: null },
                  content: [
                    {
                      type: 'managedImage',
                      attrs: { objectId, alt: 'Схема простору' },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }

    const sanitized = sanitizeManagedRichText(document, {
      resolveManagedImageUrl: (id) => `/media/${id}`,
    })

    expect(sanitized.html).toBe(
      `<table><tbody><tr><th colspan="2" data-colwidth="240,320"><p>Пропозиція</p></th><td rowspan="2"><figure class="dosvit-managed-image"><img src="/media/${objectId}" alt="Схема простору" loading="lazy" decoding="async"></figure></td></tr></tbody></table>`,
    )
    expect(collectManagedImageObjectIds(document)).toEqual([objectId])
    expect(() => sanitizeRichText(document)).toThrow()
  })
})
