import { describe, expect, it } from 'vitest'

import {
  parseManagedTiptapEditorDocument,
  parseTiptapEditorDocument,
} from './editor-document'

describe('parseTiptapEditorDocument', () => {
  it('canonicalizes the extra attributes emitted by StarterKit links', () => {
    expect(
      parseTiptapEditorDocument({
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { textAlign: null },
            content: [
              {
                type: 'text',
                text: 'Офіційний сайт',
                marks: [
                  {
                    type: 'link',
                    attrs: {
                      href: 'https://example.test/news',
                      target: '_blank',
                      rel: 'noopener noreferrer nofollow',
                      class: null,
                      title: null,
                    },
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Офіційний сайт',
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
    })
  })

  it('strips editor-only list attributes without accepting unknown nodes', () => {
    expect(
      parseTiptapEditorDocument({
        type: 'doc',
        content: [
          {
            type: 'orderedList',
            attrs: { start: 1, type: null },
            content: [
              {
                type: 'listItem',
                attrs: { color: null },
                content: [{ type: 'paragraph' }],
              },
            ],
          },
        ],
      }),
    ).toEqual({
      type: 'doc',
      content: [
        {
          type: 'orderedList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph' }],
            },
          ],
        },
      ],
    })

    expect(() =>
      parseTiptapEditorDocument({
        type: 'doc',
        content: [{ type: 'image', attrs: { src: 'data:text/html,x' } }],
      }),
    ).toThrow()
  })

  it('canonicalizes managed image editor attributes without accepting a source URL', () => {
    const objectId = '31000000-0000-4000-8000-000000000021'
    expect(
      parseManagedTiptapEditorDocument({
        type: 'doc',
        content: [
          {
            type: 'managedImage',
            attrs: {
              objectId,
              alt: 'Вигадана тестова світлина',
              src: 'https://editor-preview.example/image.webp',
              class: 'editor-only',
            },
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
    expect(() =>
      parseTiptapEditorDocument({
        type: 'doc',
        content: [
          {
            type: 'managedImage',
            attrs: { objectId, alt: 'Вигадана тестова світлина' },
          },
        ],
      }),
    ).toThrow()
  })

  it('canonicalizes managed table editor attributes recursively', () => {
    expect(
      parseManagedTiptapEditorDocument({
        type: 'doc',
        content: [
          {
            type: 'table',
            attrs: { class: 'editor-table' },
            content: [
              {
                type: 'tableRow',
                attrs: { style: 'ignored' },
                content: [
                  {
                    type: 'tableCell',
                    attrs: {
                      colspan: 1,
                      rowspan: 2,
                      colwidth: [320],
                      style: 'width: 320px',
                    },
                    content: [
                      {
                        type: 'paragraph',
                        attrs: { textAlign: null },
                        content: [{ type: 'text', text: 'Комірка' }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toEqual({
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  attrs: { colspan: 1, rowspan: 2, colwidth: [320] },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Комірка' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    })
  })
})
