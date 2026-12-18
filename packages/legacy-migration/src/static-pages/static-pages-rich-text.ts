import {
  type TiptapBlockNode,
  type TiptapDocument,
  type TiptapInlineNode,
  type TiptapMark,
  tiptapDocumentSchema,
} from '@dosvit/contracts/static-pages'
import {
  type DefaultTreeAdapterTypes,
  type ParserError,
  parseFragment,
} from 'parse5'

import type { StaticPagesIssue } from './static-pages-model'

type ChildNode = DefaultTreeAdapterTypes.ChildNode
type Element = DefaultTreeAdapterTypes.Element
type TextNode = DefaultTreeAdapterTypes.TextNode

export type LegacyRichTextIdentity = {
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
}

export type ConvertedLegacyRichText = {
  readonly document: TiptapDocument
  readonly html: string
  readonly issues: readonly StaticPagesIssue[]
}

type ConversionContext = {
  readonly identity: LegacyRichTextIdentity
  readonly issues: StaticPagesIssue[]
}

const markOrder: Readonly<Record<TiptapMark['type'], number>> = {
  code: 0,
  bold: 1,
  italic: 2,
  underline: 3,
  strike: 4,
  link: 5,
}

const isElement = (node: ChildNode): node is Element => 'tagName' in node
const isTextNode = (node: ChildNode): node is TextNode => 'value' in node

const issue = (
  context: ConversionContext,
  value: Omit<StaticPagesIssue, 'entityType' | 'legacyId' | 'severity'> & {
    readonly severity?: StaticPagesIssue['severity']
  },
): void => {
  context.issues.push({
    severity: value.severity ?? 'blocker',
    code: value.code,
    entityType: context.identity.entityType,
    legacyId: context.identity.legacyId,
    path: value.path,
    message: value.message,
  })
}

const attributes = (element: Element): ReadonlyMap<string, string> =>
  new Map(element.attrs.map(({ name, value }) => [name, value]))

const sanitizeHref = (rawHref: string): string | null => {
  const href = [...rawHref.trim()]
    .filter((character) => {
      const codePoint = character.codePointAt(0)
      return codePoint !== undefined && codePoint >= 0x20 && codePoint !== 0x7f
    })
    .join('')
  if (
    (href.startsWith('/') && !href.startsWith('//')) ||
    href.startsWith('#') ||
    href.startsWith('?')
  ) {
    return href
  }
  try {
    const url = new URL(href)
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)
      ? href
      : null
  } catch {
    return null
  }
}

const canonicalMarks = (
  marks: readonly TiptapMark[],
): readonly TiptapMark[] | undefined => {
  const byType = new Map<TiptapMark['type'], TiptapMark>()
  for (const mark of marks) {
    byType.set(mark.type, mark)
  }
  const result = [...byType.values()].sort(
    (left, right) => markOrder[left.type] - markOrder[right.type],
  )
  return result.length > 0 ? result : undefined
}

const sameMarks = (
  left: readonly TiptapMark[] | undefined,
  right: readonly TiptapMark[] | undefined,
): boolean => JSON.stringify(left ?? []) === JSON.stringify(right ?? [])

const appendInline = (
  output: TiptapInlineNode[],
  node: TiptapInlineNode,
): void => {
  const previous = output.at(-1)
  if (
    previous?.type === 'text' &&
    node.type === 'text' &&
    sameMarks(previous.marks, node.marks)
  ) {
    output[output.length - 1] = {
      type: 'text',
      text: previous.text + node.text,
      ...(previous.marks ? { marks: previous.marks } : {}),
    }
    return
  }
  output.push(node)
}

const markedType = (
  tagName: string,
): Exclude<TiptapMark['type'], 'link'> | null => {
  switch (tagName) {
    case 'b':
    case 'strong':
      return 'bold'
    case 'i':
    case 'em':
      return 'italic'
    case 'u':
      return 'underline'
    case 's':
    case 'strike':
    case 'del':
      return 'strike'
    case 'code':
      return 'code'
    default:
      return null
  }
}

const convertInlineNodes = (
  nodes: readonly ChildNode[],
  context: ConversionContext,
  path: string,
  inheritedMarks: readonly TiptapMark[] = [],
): readonly TiptapInlineNode[] => {
  const output: TiptapInlineNode[] = []
  for (const [index, node] of nodes.entries()) {
    const nodePath = `${path}/${node.nodeName}[${index}]`
    if (isTextNode(node)) {
      if (node.value.length > 0) {
        const marks = canonicalMarks(inheritedMarks)
        appendInline(output, {
          type: 'text',
          text: node.value,
          ...(marks ? { marks } : {}),
        })
      }
      continue
    }
    if (node.nodeName === '#comment') {
      continue
    }
    if (!isElement(node)) {
      issue(context, {
        code: 'unsupported-rich-text',
        path: nodePath,
        message: 'Legacy rich text contains an unsupported inline node',
      })
      continue
    }

    if (node.tagName === 'br') {
      appendInline(output, { type: 'hardBreak' })
      continue
    }
    if (node.tagName === 'img') {
      issue(context, {
        code: 'inline-asset-evidence-missing',
        path: nodePath,
        message:
          'Legacy rich text contains an inline image without a checksummed stored-object record',
      })
      continue
    }

    const markType = markedType(node.tagName)
    if (markType) {
      for (const child of convertInlineNodes(
        node.childNodes,
        context,
        nodePath,
        [...inheritedMarks, { type: markType }],
      )) {
        appendInline(output, child)
      }
      continue
    }

    if (node.tagName === 'a') {
      const nodeAttributes = attributes(node)
      const href = nodeAttributes.get('href')
      const safeHref = href ? sanitizeHref(href) : null
      if (!safeHref) {
        issue(context, {
          code: 'unsupported-rich-text',
          path: nodePath,
          message:
            'Legacy rich text contains a link without a supported safe destination',
        })
      }
      if (
        [...nodeAttributes.keys()].some(
          (name) => !['href', 'rel', 'target'].includes(name),
        )
      ) {
        issue(context, {
          code: 'unsupported-rich-text',
          path: nodePath,
          message:
            'Legacy rich text link attributes cannot be represented by the target contract',
        })
      }
      const linkMarks: readonly TiptapMark[] = safeHref
        ? [...inheritedMarks, { type: 'link', attrs: { href: safeHref } }]
        : inheritedMarks
      for (const child of convertInlineNodes(
        node.childNodes,
        context,
        nodePath,
        linkMarks,
      )) {
        appendInline(output, child)
      }
      continue
    }

    if (node.tagName === 'span' && node.attrs.length === 0) {
      for (const child of convertInlineNodes(
        node.childNodes,
        context,
        nodePath,
        inheritedMarks,
      )) {
        appendInline(output, child)
      }
      continue
    }

    issue(context, {
      code: 'unsupported-rich-text',
      path: nodePath,
      message: `Legacy rich text inline element <${node.tagName}> cannot be represented by the target contract`,
    })
    for (const child of convertInlineNodes(
      node.childNodes,
      context,
      nodePath,
      inheritedMarks,
    )) {
      appendInline(output, child)
    }
  }
  return output
}

const assertNoBlockAttributes = (
  element: Element,
  context: ConversionContext,
  path: string,
): void => {
  if (element.attrs.length === 0) {
    return
  }
  issue(context, {
    code: 'unsupported-rich-text',
    path,
    message: `Legacy rich text attributes on <${element.tagName}> cannot be represented by the target contract`,
  })
}

const paragraph = (content: readonly TiptapInlineNode[]): TiptapBlockNode => ({
  type: 'paragraph',
  ...(content.length > 0 ? { content } : {}),
})

const isInlineElement = (element: Element): boolean =>
  [
    'a',
    'b',
    'br',
    'code',
    'del',
    'em',
    'i',
    'img',
    's',
    'span',
    'strike',
    'strong',
    'u',
  ].includes(element.tagName)

const convertBlockNodes = (
  nodes: readonly ChildNode[],
  context: ConversionContext,
  path: string,
): readonly TiptapBlockNode[] => {
  const output: TiptapBlockNode[] = []
  let inlineBuffer: ChildNode[] = []
  const flushInline = (): void => {
    if (inlineBuffer.length === 0) {
      return
    }
    const converted = convertInlineNodes(
      inlineBuffer,
      context,
      `${path}/inline`,
    )
    const hasVisibleContent = converted.some(
      (node) => node.type === 'hardBreak' || node.text.trim().length > 0,
    )
    if (hasVisibleContent) {
      output.push(paragraph(converted))
    }
    inlineBuffer = []
  }

  for (const [index, node] of nodes.entries()) {
    const nodePath = `${path}/${node.nodeName}[${index}]`
    if (isTextNode(node) || (isElement(node) && isInlineElement(node))) {
      inlineBuffer.push(node)
      continue
    }
    if (node.nodeName === '#comment') {
      continue
    }
    flushInline()
    if (!isElement(node)) {
      issue(context, {
        code: 'unsupported-rich-text',
        path: nodePath,
        message: 'Legacy rich text contains an unsupported block node',
      })
      continue
    }

    switch (node.tagName) {
      case 'p':
        assertNoBlockAttributes(node, context, nodePath)
        output.push(
          paragraph(
            convertInlineNodes(node.childNodes, context, `${nodePath}/content`),
          ),
        )
        break
      case 'h1':
      case 'h2':
      case 'h3': {
        assertNoBlockAttributes(node, context, nodePath)
        const level = node.tagName === 'h3' ? 3 : 2
        if (node.tagName === 'h1') {
          issue(context, {
            severity: 'warning',
            code: 'rich-text-heading-normalized',
            path: nodePath,
            message:
              'Legacy heading level 1 is normalized to target heading level 2',
          })
        }
        output.push({
          type: 'heading',
          attrs: { level },
          content: convertInlineNodes(
            node.childNodes,
            context,
            `${nodePath}/content`,
          ),
        })
        break
      }
      case 'blockquote':
        assertNoBlockAttributes(node, context, nodePath)
        output.push({
          type: 'blockquote',
          content: convertBlockNodes(
            node.childNodes,
            context,
            `${nodePath}/content`,
          ),
        })
        break
      case 'ul':
      case 'ol': {
        assertNoBlockAttributes(node, context, nodePath)
        const items: {
          readonly type: 'listItem'
          readonly content: readonly TiptapBlockNode[]
        }[] = []
        for (const [itemIndex, child] of node.childNodes.entries()) {
          if (isTextNode(child) && child.value.trim().length === 0) {
            continue
          }
          const itemPath = `${nodePath}/${child.nodeName}[${itemIndex}]`
          if (!isElement(child) || child.tagName !== 'li') {
            issue(context, {
              code: 'unsupported-rich-text',
              path: itemPath,
              message:
                'Legacy rich text list contains content outside a list item',
            })
            continue
          }
          assertNoBlockAttributes(child, context, itemPath)
          const content = convertBlockNodes(
            child.childNodes,
            context,
            `${itemPath}/content`,
          )
          items.push({
            type: 'listItem',
            content: content.length > 0 ? content : [paragraph([])],
          })
        }
        output.push({
          type: node.tagName === 'ul' ? 'bulletList' : 'orderedList',
          content: items,
        })
        break
      }
      case 'hr':
        assertNoBlockAttributes(node, context, nodePath)
        output.push({ type: 'horizontalRule' })
        break
      case 'div':
        issue(context, {
          severity: node.attrs.length === 0 ? 'warning' : 'blocker',
          code:
            node.attrs.length === 0
              ? 'rich-text-container-normalized'
              : 'unsupported-rich-text',
          path: nodePath,
          message:
            node.attrs.length === 0
              ? 'Legacy neutral container is unwrapped into target blocks'
              : 'Legacy styled container cannot be represented by the target contract',
        })
        output.push(
          ...convertBlockNodes(node.childNodes, context, `${nodePath}/content`),
        )
        break
      default:
        issue(context, {
          code: ['audio', 'embed', 'iframe', 'img', 'object', 'video'].includes(
            node.tagName,
          )
            ? 'inline-asset-evidence-missing'
            : 'unsupported-rich-text',
          path: nodePath,
          message: `Legacy rich text block element <${node.tagName}> cannot be represented by the target contract`,
        })
        output.push(
          ...convertBlockNodes(node.childNodes, context, `${nodePath}/content`),
        )
    }
  }
  flushInline()
  return output
}

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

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

const renderInline = (node: TiptapInlineNode): string =>
  node.type === 'hardBreak' ? '<br>' : renderMarkedText(node.text, node.marks)

const renderBlock = (node: TiptapBlockNode): string => {
  switch (node.type) {
    case 'paragraph':
      return `<p>${(node.content ?? []).map(renderInline).join('')}</p>`
    case 'heading':
      return `<h${node.attrs.level}>${(node.content ?? []).map(renderInline).join('')}</h${node.attrs.level}>`
    case 'blockquote':
      return `<blockquote>${node.content.map(renderBlock).join('')}</blockquote>`
    case 'bulletList':
    case 'orderedList': {
      const tag = node.type === 'bulletList' ? 'ul' : 'ol'
      const items = node.content
        .map((item) => `<li>${item.content.map(renderBlock).join('')}</li>`)
        .join('')
      return `<${tag}>${items}</${tag}>`
    }
    case 'horizontalRule':
      return '<hr>'
  }
}

export const convertLegacyStaticPageHtml = (
  body: string,
  identity: LegacyRichTextIdentity,
): ConvertedLegacyRichText => {
  const issues: StaticPagesIssue[] = []
  const context: ConversionContext = { identity, issues }
  const parseErrors: ParserError[] = []
  const fragment = parseFragment(body, {
    sourceCodeLocationInfo: true,
    onParseError: (error) => parseErrors.push(error),
  })
  for (const [index, error] of parseErrors.entries()) {
    issue(context, {
      code: 'body-html-parse-error',
      path: `${identity.path}/parse-error[${index}]`,
      message: `Legacy rich text is malformed (${error.code})`,
    })
  }

  const content = convertBlockNodes(fragment.childNodes, context, identity.path)
  const document = tiptapDocumentSchema.parse({
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }],
  })
  return {
    document,
    html: document.content.map(renderBlock).join(''),
    issues,
  }
}
