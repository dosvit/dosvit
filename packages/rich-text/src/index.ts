import type {
  TiptapBlockNode,
  TiptapDocument,
  TiptapInlineNode,
  TiptapManagedBlockNode,
  TiptapManagedDocument,
  TiptapMark,
} from '@dosvit/contracts/rich-text'
import {
  tiptapDocumentSchema,
  tiptapManagedDocumentSchema,
} from '@dosvit/contracts/rich-text'

export {
  collectManagedImageObjectIds,
  collectManagedImageObjectOccurrences,
} from '@dosvit/contracts/rich-text'

export {
  parseManagedTiptapEditorDocument,
  parseTiptapEditorDocument,
} from './editor-document'

export type SanitizedRichText = {
  readonly document: TiptapDocument
  readonly html: string
}

export type ManagedImageUrlResolver = (objectId: string) => string | null

export type SanitizedManagedRichText = {
  readonly document: TiptapManagedDocument
  readonly html: string
}

export type ManagedRichTextRenderOptions = {
  readonly resolveManagedImageUrl: ManagedImageUrlResolver
}

const decodeSanitizedHtmlEntity = (entity: string): string => {
  switch (entity) {
    case '&amp;':
      return '&'
    case '&lt;':
      return '<'
    case '&gt;':
      return '>'
    case '&quot;':
      return '"'
    case '&#39;':
    case '&apos;':
      return "'"
    case '&nbsp;':
      return ' '
  }

  const numeric = /^&#(\d+);$/u.exec(entity)?.[1]
  if (!numeric) return ' '
  const codePoint = Number(numeric)
  return Number.isSafeInteger(codePoint) &&
    codePoint > 0 &&
    codePoint <= 0x10ffff
    ? String.fromCodePoint(codePoint)
    : ' '
}

/**
 * Converts HTML emitted by this package's sanitizers to visible plain text
 * without requiring a browser DOM. This boundary intentionally supports only
 * the escaped entities and structural tags produced by the shared renderer.
 */
export const sanitizedRichTextHtmlToPlainText = (html: string): string =>
  html
    .replace(
      /<\/?(?:blockquote|br|figcaption|figure|h[1-6]|hr|li|ol|p|ul)(?:\s[^>]*)?>/giu,
      '\n',
    )
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#\d+);/gu, decodeSanitizedHtmlEntity)
    .replace(/[^\S\n]+/gu, ' ')
    .replace(/\n{2,}/gu, '\n')
    .trim()

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const sanitizeHref = (rawHref: string): string | null => {
  const href = [...rawHref.trim()]
    .filter((character) => {
      const codePoint = character.codePointAt(0)
      return codePoint !== undefined && codePoint >= 0x20 && codePoint !== 0x7f
    })
    .join('')
  if (href.startsWith('/') && !href.startsWith('//')) {
    return href
  }
  if (href.startsWith('#') || href.startsWith('?')) {
    return href
  }

  try {
    const url = new URL(href)
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) {
      return href
    }
  } catch {
    return null
  }

  return null
}

const sanitizeImageSrc = (rawSrc: string): string | null => {
  const src = rawSrc.trim()
  if (
    src.length === 0 ||
    src.length > 4_096 ||
    [...src].some((character) => {
      const codePoint = character.codePointAt(0)
      return codePoint === undefined || codePoint < 0x20 || codePoint === 0x7f
    })
  ) {
    return null
  }
  if (src.startsWith('/') && !src.startsWith('//')) {
    return src
  }

  try {
    const url = new URL(src)
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? src
      : null
  } catch {
    return null
  }
}

const markOrder: Readonly<Record<TiptapMark['type'], number>> = {
  code: 0,
  bold: 1,
  italic: 2,
  underline: 3,
  strike: 4,
  link: 5,
}

const sanitizeMarks = (
  marks: readonly TiptapMark[] | undefined,
): readonly TiptapMark[] | undefined => {
  if (!marks || marks.length === 0) {
    return undefined
  }

  const byType = new Map<TiptapMark['type'], TiptapMark>()
  for (const mark of marks) {
    if (mark.type !== 'link') {
      byType.set(mark.type, { type: mark.type })
      continue
    }

    const href = sanitizeHref(mark.attrs.href)
    if (href) {
      byType.set('link', { type: 'link', attrs: { href } })
    }
  }

  const sanitized = [...byType.values()].sort(
    (left, right) => markOrder[left.type] - markOrder[right.type],
  )
  return sanitized.length > 0 ? sanitized : undefined
}

const sanitizeInlineNode = (node: TiptapInlineNode): TiptapInlineNode => {
  if (node.type === 'hardBreak') {
    return { type: 'hardBreak' }
  }

  const marks = sanitizeMarks(node.marks)
  return {
    type: 'text',
    text: node.text,
    ...(marks ? { marks } : {}),
  }
}

const sanitizeBlockNode = (
  node: TiptapManagedBlockNode,
): TiptapManagedBlockNode => {
  switch (node.type) {
    case 'paragraph':
      return {
        type: 'paragraph',
        ...(node.content
          ? { content: node.content.map(sanitizeInlineNode) }
          : {}),
      }
    case 'heading':
      return {
        type: 'heading',
        attrs: { level: node.attrs.level },
        ...(node.content
          ? { content: node.content.map(sanitizeInlineNode) }
          : {}),
      }
    case 'blockquote':
      return {
        type: 'blockquote',
        content: node.content.map(sanitizeBlockNode),
      }
    case 'bulletList':
    case 'orderedList':
      return {
        type: node.type,
        content: node.content.map((item) => ({
          type: 'listItem',
          content: item.content.map(sanitizeBlockNode),
        })),
      }
    case 'horizontalRule':
      return { type: 'horizontalRule' }
    case 'managedImage':
      return {
        type: 'managedImage',
        attrs: {
          objectId: node.attrs.objectId,
          alt: node.attrs.alt,
        },
      }
    case 'table':
      return {
        type: 'table',
        content: node.content.map((row) => ({
          type: 'tableRow',
          content: row.content.map((cell) => ({
            type: cell.type,
            attrs: {
              colspan: cell.attrs.colspan,
              rowspan: cell.attrs.rowspan,
              colwidth: cell.attrs.colwidth ? [...cell.attrs.colwidth] : null,
            },
            content: cell.content.map(sanitizeBlockNode),
          })),
        })),
      }
  }
}

const renderMarkedText = (
  text: string,
  marks: readonly TiptapMark[] | undefined,
): string => {
  let rendered = escapeHtml(text)
  for (const mark of marks ?? []) {
    switch (mark.type) {
      case 'bold':
        rendered = `<strong>${rendered}</strong>`
        break
      case 'italic':
        rendered = `<em>${rendered}</em>`
        break
      case 'strike':
        rendered = `<s>${rendered}</s>`
        break
      case 'underline':
        rendered = `<u>${rendered}</u>`
        break
      case 'code':
        rendered = `<code>${rendered}</code>`
        break
      case 'link':
        rendered = `<a href="${escapeHtml(mark.attrs.href)}" rel="noopener noreferrer">${rendered}</a>`
        break
    }
  }
  return rendered
}

const renderInlineNode = (node: TiptapInlineNode): string =>
  node.type === 'hardBreak' ? '<br>' : renderMarkedText(node.text, node.marks)

const renderBlockNode = (
  node: TiptapManagedBlockNode,
  options?: ManagedRichTextRenderOptions,
): string => {
  switch (node.type) {
    case 'paragraph':
      return `<p>${(node.content ?? []).map(renderInlineNode).join('')}</p>`
    case 'heading':
      return `<h${node.attrs.level}>${(node.content ?? []).map(renderInlineNode).join('')}</h${node.attrs.level}>`
    case 'blockquote':
      return `<blockquote>${node.content.map((child) => renderBlockNode(child, options)).join('')}</blockquote>`
    case 'bulletList':
    case 'orderedList': {
      const tag = node.type === 'bulletList' ? 'ul' : 'ol'
      const items = node.content
        .map(
          (item) =>
            `<li>${item.content.map((child) => renderBlockNode(child, options)).join('')}</li>`,
        )
        .join('')
      return `<${tag}>${items}</${tag}>`
    }
    case 'horizontalRule':
      return '<hr>'
    case 'managedImage': {
      const resolved = options?.resolveManagedImageUrl(node.attrs.objectId)
      const src = resolved ? sanitizeImageSrc(resolved) : null
      if (!src) {
        throw new Error(
          `Managed image ${node.attrs.objectId} did not resolve to a safe HTTP(S) or site-relative URL.`,
        )
      }
      return `<figure class="dosvit-managed-image"><img src="${escapeHtml(src)}" alt="${escapeHtml(node.attrs.alt)}" loading="lazy" decoding="async"></figure>`
    }
    case 'table': {
      const rows = node.content
        .map((row) => {
          const cells = row.content
            .map((cell) => {
              const tag = cell.type === 'tableHeader' ? 'th' : 'td'
              const colspan =
                cell.attrs.colspan > 1 ? ` colspan="${cell.attrs.colspan}"` : ''
              const rowspan =
                cell.attrs.rowspan > 1 ? ` rowspan="${cell.attrs.rowspan}"` : ''
              const colwidth = cell.attrs.colwidth
                ? ` data-colwidth="${cell.attrs.colwidth.join(',')}"`
                : ''
              const content = cell.content
                .map((child) => renderBlockNode(child, options))
                .join('')
              return `<${tag}${colspan}${rowspan}${colwidth}>${content}</${tag}>`
            })
            .join('')
          return `<tr>${cells}</tr>`
        })
        .join('')
      return `<table><tbody>${rows}</tbody></table>`
    }
  }
}

/**
 * Parses and canonicalizes the shared Tiptap subset, then renders HTML only
 * from known nodes and escaped text. Raw HTML never enters this boundary.
 */
export const sanitizeRichText = (rawDocument: unknown): SanitizedRichText => {
  const parsed = tiptapDocumentSchema.parse(rawDocument)
  const document: TiptapDocument = {
    type: 'doc',
    content:
      parsed.content.length > 0
        ? parsed.content.map(
            (node) => sanitizeBlockNode(node) as TiptapBlockNode,
          )
        : [{ type: 'paragraph' }],
  }

  return {
    document,
    html: document.content.map((node) => renderBlockNode(node)).join(''),
  }
}

/**
 * Parses the managed-image Tiptap variant and renders only resolver-provided,
 * safe image URLs. Stored-object IDs never become public source URLs directly.
 */
export const sanitizeManagedRichText = (
  rawDocument: unknown,
  options: ManagedRichTextRenderOptions,
): SanitizedManagedRichText => {
  const parsed = tiptapManagedDocumentSchema.parse(rawDocument)
  const document: TiptapManagedDocument = {
    type: 'doc',
    content:
      parsed.content.length > 0
        ? parsed.content.map(sanitizeBlockNode)
        : [{ type: 'paragraph' }],
  }

  return {
    document,
    html: document.content
      .map((node) => renderBlockNode(node, options))
      .join(''),
  }
}
