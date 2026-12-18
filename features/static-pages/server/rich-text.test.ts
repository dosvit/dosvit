import { describe, expect, it } from 'vitest'

import { sanitizeStaticPageRichText } from './rich-text'

describe('Static Pages rich text', () => {
  it('escapes text and canonicalizes duplicate marks', () => {
    const sanitized = sanitizeStaticPageRichText({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: '<img src=x onerror=alert(1)>',
              marks: [
                {
                  type: 'link',
                  attrs: { href: '/details' },
                },
                { type: 'bold' },
                { type: 'bold' },
              ],
            },
          ],
        },
      ],
    })

    expect(sanitized.html).toBe(
      '<p><a href="/details" rel="noopener noreferrer"><strong>&lt;img src=x onerror=alert(1)&gt;</strong></a></p>',
    )
    expect(sanitized.document).toEqual({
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
                { type: 'link', attrs: { href: '/details' } },
              ],
            },
          ],
        },
      ],
    })
  })

  it('keeps only canonical known nodes and safe relative links', () => {
    const sanitized = sanitizeStaticPageRichText({
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Важливо' }],
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Деталі',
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
      '<h2>Важливо</h2><p><a href="/details" rel="noopener noreferrer"><strong>Деталі</strong></a></p>',
    )
  })

  it('rejects raw HTML, unsafe links, and unrecognized Tiptap nodes', () => {
    expect(() =>
      sanitizeStaticPageRichText({
        type: 'doc',
        content: [{ type: 'rawHtml', html: '<script>alert(1)</script>' }],
      }),
    ).toThrow()
    expect(() =>
      sanitizeStaticPageRichText({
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
      }),
    ).toThrow()
  })
})
