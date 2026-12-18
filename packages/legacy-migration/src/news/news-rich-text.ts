import { createHash } from 'node:crypto'

import {
  type TiptapBlockNode,
  type TiptapInlineNode,
  type TiptapManagedBlockNode,
  type TiptapManagedDocument,
  type TiptapMark,
  tiptapManagedDocumentSchema,
} from '@dosvit/contracts/rich-text'
import {
  type DefaultTreeAdapterTypes,
  type ParserError,
  parseFragment,
  serialize,
} from 'parse5'

import { convertLegacyStaticPageHtml } from '../static-pages/static-pages-rich-text'
import type { NewsTransformDecisions } from './news-decisions'
import type { NewsIssue } from './news-model'
import type { NewsSourceRecords } from './news-source-schema'

type ChildNode = DefaultTreeAdapterTypes.ChildNode
type Element = DefaultTreeAdapterTypes.Element
type ParentNode = DefaultTreeAdapterTypes.ParentNode
type TextNode = DefaultTreeAdapterTypes.TextNode

export type PlannedNewsInlineAsset =
  NewsSourceRecords['inlineAssets'][number] & {
    readonly targetObjectId: string
  }

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

const isElement = (node: ChildNode): node is Element => 'tagName' in node
const attributes = (element: Element): ReadonlyMap<string, string> =>
  new Map(element.attrs.map(({ name, value }) => [name, value]))

const markerPrefix = (translationId: string): string =>
  `DOSVIT_NEWS_MANAGED_IMAGE_${sha256(translationId).slice(0, 20)}_`

const markerFor = (prefix: string, bodyImageIndex: number): string =>
  `${prefix}${bodyImageIndex}_END`

const replaceInlineImagesWithMarkers = (input: {
  readonly translationId: string
  readonly html: string
  readonly assets: readonly PlannedNewsInlineAsset[]
  readonly addIssue: (issue: Omit<NewsIssue, 'entityType' | 'legacyId'>) => void
}): {
  readonly html: string
  readonly markers: ReadonlyMap<string, PlannedNewsInlineAsset>
  readonly usedAssets: readonly PlannedNewsInlineAsset[]
} => {
  const prefix = markerPrefix(input.translationId)
  if (input.html.includes(prefix)) {
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-rich-text',
      path: 'body',
      message: 'Legacy News body collides with the managed-image marker',
    })
  }
  const parseErrors: ParserError[] = []
  const fragment = parseFragment(input.html, {
    sourceCodeLocationInfo: true,
    onParseError: (error) => parseErrors.push(error),
  })
  for (const [index] of parseErrors.entries()) {
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-rich-text',
      path: `body/parse-error[${index}]`,
      message: 'Legacy News body contains malformed HTML',
    })
  }

  const usedAssets: PlannedNewsInlineAsset[] = []
  const markers = new Map<string, PlannedNewsInlineAsset>()
  let bodyImageIndex = 0

  const visit = (parent: ParentNode): void => {
    const retained: ChildNode[] = []
    for (const node of parent.childNodes) {
      if (!isElement(node) || node.tagName !== 'img') {
        if (isElement(node)) visit(node)
        retained.push(node)
        continue
      }

      const imageAttributes = attributes(node)
      const sourceUrl = imageAttributes.get('src') ?? ''
      const altText = imageAttributes.get('alt')?.trim() || null
      const matches = input.assets.filter(
        (asset) =>
          asset.bodyImageIndex === bodyImageIndex &&
          asset.sourceUrl === sourceUrl,
      )
      const evidence = matches[0]
      if (matches.length !== 1 || !evidence) {
        input.addIssue({
          severity: 'blocker',
          code:
            matches.length === 0
              ? 'missing-object-evidence'
              : 'invalid-object-evidence',
          path: `body/image[${bodyImageIndex}]`,
          message:
            matches.length === 0
              ? 'Legacy News inline image has no matching checksummed object evidence'
              : 'Legacy News inline image has ambiguous object evidence',
        })
      } else {
        usedAssets.push(evidence)
        if ((evidence.altText?.trim() || null) !== altText) {
          input.addIssue({
            severity: 'blocker',
            code: 'invalid-object-evidence',
            path: `body/image[${bodyImageIndex}]/alt`,
            message:
              'News inline-image alternative text differs from captured evidence',
          })
        }
        const marker = markerFor(prefix, bodyImageIndex)
        markers.set(marker, evidence)
        const textNode: TextNode = {
          nodeName: '#text',
          value: marker,
          parentNode: parent,
        }
        retained.push(textNode)
        input.addIssue({
          severity: 'warning',
          code: 'inline-image-normalized',
          path: `body/image[${bodyImageIndex}]`,
          message:
            'Legacy inline image is retained in place as a managed stored object',
        })
      }
      bodyImageIndex += 1
    }
    parent.childNodes = retained
  }

  visit(fragment)
  for (const asset of input.assets) {
    if (usedAssets.some(({ id }) => id === asset.id)) continue
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-object-evidence',
      path: `inlineAssets/${asset.bodyImageIndex}`,
      message:
        'Captured News inline-image object is absent from the selected body HTML',
    })
  }
  return { html: serialize(fragment), markers, usedAssets }
}

const hasInlineContent = (nodes: readonly TiptapInlineNode[]): boolean =>
  nodes.some((node) => node.type === 'hardBreak' || node.text.trim().length > 0)

const expandTextBlock = (
  block: Extract<TiptapBlockNode, { readonly type: 'paragraph' | 'heading' }>,
  markers: ReadonlyMap<string, PlannedNewsInlineAsset>,
  markerCounts: Map<string, number>,
  addIssue: (issue: Omit<NewsIssue, 'entityType' | 'legacyId'>) => void,
): readonly TiptapManagedBlockNode[] => {
  const output: TiptapManagedBlockNode[] = []
  let inline: TiptapInlineNode[] = []
  const flush = (): void => {
    if (!hasInlineContent(inline)) {
      inline = []
      return
    }
    output.push(
      block.type === 'heading'
        ? {
            type: 'heading',
            attrs: { level: block.attrs.level },
            content: inline,
          }
        : { type: 'paragraph', content: inline },
    )
    inline = []
  }

  for (const node of block.content ?? []) {
    if (node.type === 'hardBreak') {
      inline.push({ type: 'hardBreak' })
      continue
    }
    let remaining = node.text
    while (remaining.length > 0) {
      let selectedMarker: string | null = null
      let selectedIndex = Number.POSITIVE_INFINITY
      for (const marker of markers.keys()) {
        const index = remaining.indexOf(marker)
        if (index >= 0 && index < selectedIndex) {
          selectedMarker = marker
          selectedIndex = index
        }
      }
      if (selectedMarker === null) {
        inline.push({
          type: 'text',
          text: remaining,
          ...(node.marks ? { marks: node.marks } : {}),
        })
        break
      }
      if (selectedIndex > 0) {
        inline.push({
          type: 'text',
          text: remaining.slice(0, selectedIndex),
          ...(node.marks ? { marks: node.marks } : {}),
        })
      }
      flush()
      const asset = markers.get(selectedMarker)
      if (!asset) break
      const rawAlt = asset.altText?.trim() || asset.filename.trim()
      if (rawAlt.length === 0 || rawAlt.length > 300) {
        addIssue({
          severity: 'blocker',
          code: 'invalid-target-value',
          path: `inlineAssets/${asset.bodyImageIndex}/altText`,
          message:
            'News inline-image alternative text cannot be represented by the target contract',
        })
      }
      output.push({
        type: 'managedImage',
        attrs: {
          objectId: asset.targetObjectId,
          alt: (rawAlt || 'Зображення новини').slice(0, 300),
        },
      })
      markerCounts.set(
        selectedMarker,
        (markerCounts.get(selectedMarker) ?? 0) + 1,
      )
      remaining = remaining.slice(selectedIndex + selectedMarker.length)
    }
  }
  flush()
  return output
}

const expandBlock = (
  block: TiptapBlockNode,
  markers: ReadonlyMap<string, PlannedNewsInlineAsset>,
  markerCounts: Map<string, number>,
  addIssue: (issue: Omit<NewsIssue, 'entityType' | 'legacyId'>) => void,
): readonly TiptapManagedBlockNode[] => {
  switch (block.type) {
    case 'paragraph':
    case 'heading':
      return expandTextBlock(block, markers, markerCounts, addIssue)
    case 'blockquote':
      return [
        {
          type: 'blockquote',
          content: block.content.flatMap((child) =>
            expandBlock(child, markers, markerCounts, addIssue),
          ),
        },
      ]
    case 'bulletList':
    case 'orderedList':
      return [
        {
          type: block.type,
          content: block.content.map((item) => ({
            type: 'listItem',
            content: item.content.flatMap((child) =>
              expandBlock(child, markers, markerCounts, addIssue),
            ),
          })),
        },
      ]
    case 'horizontalRule':
      return [{ type: 'horizontalRule' }]
  }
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

const renderManagedBlock = (node: TiptapManagedBlockNode): string => {
  switch (node.type) {
    case 'paragraph':
      return `<p>${(node.content ?? []).map(renderInline).join('')}</p>`
    case 'heading':
      return `<h${node.attrs.level}>${(node.content ?? []).map(renderInline).join('')}</h${node.attrs.level}>`
    case 'blockquote':
      return `<blockquote>${node.content.map(renderManagedBlock).join('')}</blockquote>`
    case 'bulletList':
    case 'orderedList': {
      const tag = node.type === 'bulletList' ? 'ul' : 'ol'
      return `<${tag}>${node.content
        .map(
          (item) => `<li>${item.content.map(renderManagedBlock).join('')}</li>`,
        )
        .join('')}</${tag}>`
    }
    case 'horizontalRule':
      return '<hr>'
    case 'managedImage':
      return `<figure class="dosvit-managed-image"><img src="/media/${node.attrs.objectId}" alt="${escapeHtml(node.attrs.alt)}" loading="lazy" decoding="async"></figure>`
    case 'table':
      return `<table><tbody>${node.content
        .map(
          (row) =>
            `<tr>${row.content
              .map((cell) => {
                const tag = cell.type === 'tableHeader' ? 'th' : 'td'
                const colspan =
                  cell.attrs.colspan > 1
                    ? ` colspan="${cell.attrs.colspan}"`
                    : ''
                const rowspan =
                  cell.attrs.rowspan > 1
                    ? ` rowspan="${cell.attrs.rowspan}"`
                    : ''
                const colwidth = cell.attrs.colwidth
                  ? ` data-colwidth="${cell.attrs.colwidth.join(',')}"`
                  : ''
                return `<${tag}${colspan}${rowspan}${colwidth}>${cell.content
                  .map(renderManagedBlock)
                  .join('')}</${tag}>`
              })
              .join('')}</tr>`,
        )
        .join('')}</tbody></table>`
  }
}

const createManagedDocument = (input: {
  readonly document: { readonly content: readonly TiptapBlockNode[] }
  readonly markers: ReadonlyMap<string, PlannedNewsInlineAsset>
  readonly addIssue: (issue: Omit<NewsIssue, 'entityType' | 'legacyId'>) => void
}): TiptapManagedDocument => {
  const markerCounts = new Map<string, number>()
  const content = input.document.content.flatMap((block) =>
    expandBlock(block, input.markers, markerCounts, input.addIssue),
  )
  for (const marker of input.markers.keys()) {
    if (markerCounts.get(marker) === 1) continue
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-rich-text',
      path: 'body',
      message:
        'Managed News inline-image marker was lost or duplicated during conversion',
    })
  }
  return tiptapManagedDocumentSchema.parse({
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }],
  })
}

export const convertNewsArticleBody = (input: {
  readonly translation: NewsSourceRecords['articleTranslations'][number]
  readonly inlineAssets: readonly PlannedNewsInlineAsset[]
  readonly replacement?:
    | NewsTransformDecisions['richTextReplacements'][number]
    | undefined
  readonly addIssue: (issue: Omit<NewsIssue, 'entityType' | 'legacyId'>) => void
}) => {
  const sourceBodySha256 = sha256(input.translation.body)
  let selectedHtml = input.translation.body
  if (input.replacement) {
    if (input.replacement.sourceBodySha256 !== sourceBodySha256) {
      input.addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'body',
        message: 'Reviewed News body replacement does not match source bytes',
      })
    } else {
      selectedHtml = input.replacement.replacementHtml
    }
  }

  const marked = replaceInlineImagesWithMarkers({
    translationId: input.translation.id,
    html: selectedHtml,
    assets: input.inlineAssets,
    addIssue: input.addIssue,
  })
  try {
    const converted = convertLegacyStaticPageHtml(marked.html, {
      entityType: 'ArticleTranslation',
      legacyId: input.translation.id,
      path: 'body',
    })
    for (const issue of converted.issues) {
      input.addIssue({
        severity: issue.severity === 'warning' ? 'warning' : 'blocker',
        code: 'invalid-rich-text',
        path: issue.path,
        message:
          issue.severity === 'warning'
            ? 'Legacy News HTML was normalized by the reviewed allowlist'
            : 'Legacy News HTML requires a reviewed replacement',
      })
    }
    const body = createManagedDocument({
      document: converted.document,
      markers: marked.markers,
      addIssue: input.addIssue,
    })
    const bodyHtml = body.content.map(renderManagedBlock).join('')
    if (new TextEncoder().encode(bodyHtml).byteLength > 1_000_000) {
      input.addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'body',
        message: 'Sanitized News HTML exceeds the target byte limit',
      })
    }
    return {
      body,
      bodyHtml,
      sourceBodySha256,
      usedInlineAssets: marked.usedAssets,
    }
  } catch {
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-rich-text',
      path: 'body',
      message: 'Legacy News HTML cannot be converted safely',
    })
    return {
      body: { type: 'doc', content: [{ type: 'paragraph' }] } as const,
      bodyHtml: '<p></p>',
      sourceBodySha256,
      usedInlineAssets: marked.usedAssets,
    }
  }
}
