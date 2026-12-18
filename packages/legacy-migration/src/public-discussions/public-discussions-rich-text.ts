import { createHash } from 'node:crypto'

import {
  type TiptapBlockNode,
  type TiptapInlineNode,
  type TiptapManagedBlockNode,
  type TiptapManagedDocument,
  type TiptapManagedTableNode,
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
import type { PublicDiscussionsTransformDecisions } from './public-discussions-decisions'
import type { PublicDiscussionsIssue } from './public-discussions-model'
import type { PublicDiscussionsSourceRecords } from './public-discussions-source-schema'

type ChildNode = DefaultTreeAdapterTypes.ChildNode
type Element = DefaultTreeAdapterTypes.Element
type ParentNode = DefaultTreeAdapterTypes.ParentNode
type TextNode = DefaultTreeAdapterTypes.TextNode

type PlannedManagedTable = {
  readonly type: 'table'
  readonly content: readonly {
    readonly type: 'tableRow'
    readonly content: readonly {
      readonly type: 'tableCell' | 'tableHeader'
      readonly attrs: {
        readonly colspan: number
        readonly rowspan: number
        readonly colwidth: null
      }
      readonly content: readonly TiptapBlockNode[]
    }[]
  }[]
}

export type PublicDiscussionsRichTextOwnerKind =
  | 'about'
  | 'act-intro'
  | 'section'
  | 'consultation'

export type PlannedPublicDiscussionsInlineAsset =
  PublicDiscussionsSourceRecords['inlineAssets'][number] & {
    readonly targetObjectId: string
  }

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

const isElement = (node: ChildNode): node is Element => 'tagName' in node
const attributes = (element: Element): ReadonlyMap<string, string> =>
  new Map(element.attrs.map(({ name, value }) => [name, value]))

const markerPrefix = (
  ownerKind: PublicDiscussionsRichTextOwnerKind,
  ownerId: string,
): string =>
  `DOSVIT_PUBLIC_DISCUSSIONS_IMAGE_${sha256(`${ownerKind}:${ownerId}`).slice(0, 20)}_`

const markerFor = (prefix: string, bodyImageIndex: number): string =>
  `${prefix}${bodyImageIndex}_END`

const tableMarkerFor = (prefix: string, tableIndex: number): string =>
  `${prefix}TABLE_${tableIndex}_END`

const replaceInlineImagesWithMarkers = (input: {
  readonly ownerKind: PublicDiscussionsRichTextOwnerKind
  readonly ownerId: string
  readonly entityType: string
  readonly path: string
  readonly html: string
  readonly assets: readonly PlannedPublicDiscussionsInlineAsset[]
  readonly addIssue: (
    issue: Omit<PublicDiscussionsIssue, 'entityType' | 'legacyId'>,
  ) => void
}): {
  readonly html: string
  readonly markers: ReadonlyMap<string, PlannedPublicDiscussionsInlineAsset>
  readonly tableMarkers: ReadonlyMap<string, PlannedManagedTable>
  readonly usedAssets: readonly PlannedPublicDiscussionsInlineAsset[]
} => {
  const prefix = markerPrefix(input.ownerKind, input.ownerId)
  if (input.html.includes(prefix)) {
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-rich-text',
      path: input.path,
      message:
        'Legacy Public Discussions rich text collides with the managed-image marker',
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
      path: `${input.path}/parse-error[${index}]`,
      message: 'Legacy Public Discussions rich text contains malformed HTML',
    })
  }

  const usedAssets: PlannedPublicDiscussionsInlineAsset[] = []
  const markers = new Map<string, PlannedPublicDiscussionsInlineAsset>()
  const tableMarkers = new Map<string, PlannedManagedTable>()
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
          asset.ownerKind === input.ownerKind &&
          asset.ownerId === input.ownerId &&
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
          path: `${input.path}/image[${bodyImageIndex}]`,
          message:
            matches.length === 0
              ? 'Legacy Public Discussions inline image has no matching checksummed byte evidence'
              : 'Legacy Public Discussions inline image has ambiguous byte evidence',
        })
      } else {
        usedAssets.push(evidence)
        if ((evidence.altText?.trim() || null) !== altText) {
          input.addIssue({
            severity: 'blocker',
            code: 'invalid-object-evidence',
            path: `${input.path}/image[${bodyImageIndex}]/alt`,
            message:
              'Public Discussions inline-image alternative text differs from captured evidence',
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
          code: 'rich-text-normalized',
          path: `${input.path}/image[${bodyImageIndex}]`,
          message:
            'Legacy Public Discussions inline image is retained in place as a managed stored object',
        })
      }
      bodyImageIndex += 1
    }
    parent.childNodes = retained
  }
  visit(fragment)

  const reportTableAttributes = (
    element: Element,
    path: string,
    recognized: readonly string[] = [],
  ): void => {
    for (const attribute of element.attrs) {
      if (recognized.includes(attribute.name)) continue
      input.addIssue({
        severity: attribute.name.toLowerCase().startsWith('on')
          ? 'blocker'
          : 'warning',
        code: attribute.name.toLowerCase().startsWith('on')
          ? 'invalid-rich-text'
          : 'rich-text-normalized',
        path,
        message: attribute.name.toLowerCase().startsWith('on')
          ? 'Legacy Public Discussions table contains an unsafe event attribute'
          : 'Legacy Public Discussions table presentation attributes were normalized',
      })
    }
  }

  const tableRows = (table: Element): readonly Element[] => {
    const rows: Element[] = []
    for (const child of table.childNodes) {
      if (!isElement(child)) continue
      if (child.tagName === 'tr') rows.push(child)
      if (['thead', 'tbody', 'tfoot'].includes(child.tagName)) {
        reportTableAttributes(child, `${input.path}/table-group`)
        for (const row of child.childNodes) {
          if (isElement(row) && row.tagName === 'tr') rows.push(row)
        }
      }
    }
    return rows
  }

  const positiveSpan = (value: string | undefined, path: string): number => {
    if (value === undefined) return 1
    if (!/^\d{1,3}$/u.test(value) || Number(value) < 1 || Number(value) > 100) {
      input.addIssue({
        severity: 'blocker',
        code: 'invalid-rich-text',
        path,
        message:
          'Legacy Public Discussions table span cannot be represented safely',
      })
      return 1
    }
    return Number(value)
  }

  let tableIndex = 0
  const replaceTables = (parent: ParentNode): void => {
    const retained: ChildNode[] = []
    for (const node of parent.childNodes) {
      if (!isElement(node) || node.tagName !== 'table') {
        if (isElement(node)) replaceTables(node)
        retained.push(node)
        continue
      }
      const path = `${input.path}/table[${tableIndex}]`
      reportTableAttributes(node, path)
      const rows = tableRows(node).map((row, rowIndex) => {
        reportTableAttributes(row, `${path}/row[${rowIndex}]`)
        const cells = row.childNodes.flatMap((cell, cellIndex) => {
          if (!isElement(cell) || !['td', 'th'].includes(cell.tagName)) {
            if ('value' in cell && cell.value.trim().length === 0) return []
            input.addIssue({
              severity: 'blocker',
              code: 'invalid-rich-text',
              path: `${path}/row[${rowIndex}]/child[${cellIndex}]`,
              message:
                'Legacy Public Discussions table row contains content outside a cell',
            })
            return []
          }
          reportTableAttributes(
            cell,
            `${path}/row[${rowIndex}]/cell[${cellIndex}]`,
            ['colspan', 'rowspan'],
          )
          const converted = convertLegacyStaticPageHtml(serialize(cell), {
            entityType: input.entityType,
            legacyId: input.ownerId,
            path: `${path}/row[${rowIndex}]/cell[${cellIndex}]`,
          })
          for (const conversionIssue of converted.issues) {
            input.addIssue({
              severity:
                conversionIssue.severity === 'warning' ? 'warning' : 'blocker',
              code:
                conversionIssue.severity === 'warning'
                  ? 'rich-text-normalized'
                  : 'invalid-rich-text',
              path: conversionIssue.path,
              message:
                conversionIssue.severity === 'warning'
                  ? 'Legacy Public Discussions table content was normalized by the reviewed allowlist'
                  : 'Legacy Public Discussions table content requires a reviewed replacement',
            })
          }
          const cellAttributes = attributes(cell)
          return [
            {
              type:
                cell.tagName === 'th'
                  ? ('tableHeader' as const)
                  : ('tableCell' as const),
              attrs: {
                colspan: positiveSpan(
                  cellAttributes.get('colspan'),
                  `${path}/row[${rowIndex}]/cell[${cellIndex}]/colspan`,
                ),
                rowspan: positiveSpan(
                  cellAttributes.get('rowspan'),
                  `${path}/row[${rowIndex}]/cell[${cellIndex}]/rowspan`,
                ),
                colwidth: null,
              },
              content: converted.document.content,
            },
          ]
        })
        if (cells.length === 0) {
          input.addIssue({
            severity: 'blocker',
            code: 'invalid-rich-text',
            path: `${path}/row[${rowIndex}]`,
            message: 'Legacy Public Discussions table row has no cells',
          })
        }
        return { type: 'tableRow' as const, content: cells }
      })
      if (rows.length === 0) {
        input.addIssue({
          severity: 'blocker',
          code: 'invalid-rich-text',
          path,
          message: 'Legacy Public Discussions table has no rows',
        })
      }
      const marker = tableMarkerFor(prefix, tableIndex)
      tableMarkers.set(marker, { type: 'table', content: rows })
      retained.push({
        nodeName: '#text',
        value: marker,
        parentNode: parent,
      } as TextNode)
      input.addIssue({
        severity: 'warning',
        code: 'rich-text-normalized',
        path,
        message:
          'Legacy Public Discussions HTML table was retained as a managed table',
      })
      tableIndex += 1
    }
    parent.childNodes = retained
  }
  replaceTables(fragment)

  for (const asset of input.assets) {
    if (usedAssets.some(({ id }) => id === asset.id)) continue
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-object-evidence',
      path: `${input.path}/inlineAssets/${asset.bodyImageIndex}`,
      message:
        'Captured Public Discussions inline-image object is absent from the selected source HTML',
    })
  }
  return {
    html: serialize(fragment),
    markers,
    tableMarkers,
    usedAssets,
  }
}

const hasInlineContent = (nodes: readonly TiptapInlineNode[]): boolean =>
  nodes.some((node) => node.type === 'hardBreak' || node.text.trim().length > 0)

const expandTextBlock = (
  block: Extract<TiptapBlockNode, { readonly type: 'paragraph' | 'heading' }>,
  markers: ReadonlyMap<string, PlannedPublicDiscussionsInlineAsset>,
  tableMarkers: ReadonlyMap<string, PlannedManagedTable>,
  markerCounts: Map<string, number>,
  path: string,
  addIssue: (
    issue: Omit<PublicDiscussionsIssue, 'entityType' | 'legacyId'>,
  ) => void,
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
      for (const marker of [...markers.keys(), ...tableMarkers.keys()]) {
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
      const table = tableMarkers.get(selectedMarker)
      if (table) {
        output.push(
          expandPlannedTable(
            table,
            markers,
            tableMarkers,
            markerCounts,
            path,
            addIssue,
          ),
        )
        markerCounts.set(
          selectedMarker,
          (markerCounts.get(selectedMarker) ?? 0) + 1,
        )
        remaining = remaining.slice(selectedIndex + selectedMarker.length)
        continue
      }
      const asset = markers.get(selectedMarker)
      if (!asset) break
      const rawAlt = asset.altText?.trim() || asset.filename.trim()
      if (rawAlt.length === 0 || rawAlt.length > 300) {
        addIssue({
          severity: 'blocker',
          code: 'invalid-target-value',
          path: `${path}/inlineAssets/${asset.bodyImageIndex}/altText`,
          message:
            'Public Discussions inline-image alternative text cannot be represented by the target contract',
        })
      }
      output.push({
        type: 'managedImage',
        attrs: {
          objectId: asset.targetObjectId,
          alt: (rawAlt || 'Зображення').slice(0, 300),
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
  markers: ReadonlyMap<string, PlannedPublicDiscussionsInlineAsset>,
  tableMarkers: ReadonlyMap<string, PlannedManagedTable>,
  markerCounts: Map<string, number>,
  path: string,
  addIssue: (
    issue: Omit<PublicDiscussionsIssue, 'entityType' | 'legacyId'>,
  ) => void,
): readonly TiptapManagedBlockNode[] => {
  switch (block.type) {
    case 'paragraph':
    case 'heading':
      return expandTextBlock(
        block,
        markers,
        tableMarkers,
        markerCounts,
        path,
        addIssue,
      )
    case 'blockquote':
      return [
        {
          type: 'blockquote',
          content: block.content.flatMap((child) =>
            expandBlock(
              child,
              markers,
              tableMarkers,
              markerCounts,
              path,
              addIssue,
            ),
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
              expandBlock(
                child,
                markers,
                tableMarkers,
                markerCounts,
                path,
                addIssue,
              ),
            ),
          })),
        },
      ]
    case 'horizontalRule':
      return [{ type: 'horizontalRule' }]
  }
}

function expandPlannedTable(
  table: PlannedManagedTable,
  markers: ReadonlyMap<string, PlannedPublicDiscussionsInlineAsset>,
  tableMarkers: ReadonlyMap<string, PlannedManagedTable>,
  markerCounts: Map<string, number>,
  path: string,
  addIssue: (
    issue: Omit<PublicDiscussionsIssue, 'entityType' | 'legacyId'>,
  ) => void,
): TiptapManagedTableNode {
  return {
    type: 'table',
    content: table.content.map((row) => ({
      type: 'tableRow',
      content: row.content.map((cell) => {
        const content = cell.content.flatMap((block) =>
          expandBlock(
            block,
            markers,
            tableMarkers,
            markerCounts,
            path,
            addIssue,
          ),
        )
        return {
          type: cell.type,
          attrs: cell.attrs,
          content:
            content.length > 0 ? content : [{ type: 'paragraph' as const }],
        }
      }),
    })),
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
                const tag =
                  cell.type === 'tableHeader'
                    ? ('th' as const)
                    : ('td' as const)
                const colspan =
                  cell.attrs.colspan === 1
                    ? ''
                    : ` colspan="${cell.attrs.colspan}"`
                const rowspan =
                  cell.attrs.rowspan === 1
                    ? ''
                    : ` rowspan="${cell.attrs.rowspan}"`
                return `<${tag}${colspan}${rowspan}>${cell.content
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
  readonly markers: ReadonlyMap<string, PlannedPublicDiscussionsInlineAsset>
  readonly tableMarkers: ReadonlyMap<string, PlannedManagedTable>
  readonly path: string
  readonly addIssue: (
    issue: Omit<PublicDiscussionsIssue, 'entityType' | 'legacyId'>,
  ) => void
}): TiptapManagedDocument => {
  const markerCounts = new Map<string, number>()
  const content = input.document.content.flatMap((block) =>
    expandBlock(
      block,
      input.markers,
      input.tableMarkers,
      markerCounts,
      input.path,
      input.addIssue,
    ),
  )
  for (const marker of [
    ...input.markers.keys(),
    ...input.tableMarkers.keys(),
  ]) {
    if (markerCounts.get(marker) === 1) continue
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-rich-text',
      path: input.path,
      message:
        'Managed Public Discussions inline-image marker was lost or duplicated during conversion',
    })
  }
  return tiptapManagedDocumentSchema.parse({
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }],
  })
}

export const convertPublicDiscussionsRichText = (input: {
  readonly ownerKind: PublicDiscussionsRichTextOwnerKind
  readonly ownerId: string
  readonly entityType: string
  readonly path: string
  readonly sourceHtml: string
  readonly inlineAssets: readonly PlannedPublicDiscussionsInlineAsset[]
  readonly replacement?:
    | PublicDiscussionsTransformDecisions['richTextReplacements'][number]
    | undefined
  readonly addIssue: (
    issue: Omit<PublicDiscussionsIssue, 'entityType' | 'legacyId'>,
  ) => void
}) => {
  const sourceHtmlSha256 = sha256(input.sourceHtml)
  let selected = input.sourceHtml
  if (input.replacement) {
    if (
      input.replacement.ownerKind !== input.ownerKind ||
      input.replacement.ownerId !== input.ownerId ||
      input.replacement.sourceHtmlSha256 !== sourceHtmlSha256
    ) {
      input.addIssue({
        severity: 'blocker',
        code: 'decision-conflict',
        path: input.path,
        message:
          'Reviewed Public Discussions rich-text replacement does not match source bytes and owner',
      })
    } else {
      selected = input.replacement.replacementHtml
    }
  }

  const marked = replaceInlineImagesWithMarkers({
    ownerKind: input.ownerKind,
    ownerId: input.ownerId,
    entityType: input.entityType,
    path: input.path,
    html: selected,
    assets: input.inlineAssets,
    addIssue: input.addIssue,
  })
  try {
    const converted = convertLegacyStaticPageHtml(marked.html, {
      entityType: input.entityType,
      legacyId: input.ownerId,
      path: input.path,
    })
    for (const issue of converted.issues) {
      input.addIssue({
        severity: issue.severity === 'warning' ? 'warning' : 'blocker',
        code:
          issue.severity === 'warning'
            ? 'rich-text-normalized'
            : 'invalid-rich-text',
        path: issue.path,
        message:
          issue.severity === 'warning'
            ? 'Legacy Public Discussions HTML was normalized by the reviewed allowlist'
            : 'Legacy Public Discussions HTML requires a reviewed replacement',
      })
    }
    const document = createManagedDocument({
      document: converted.document,
      markers: marked.markers,
      tableMarkers: marked.tableMarkers,
      path: input.path,
      addIssue: input.addIssue,
    })
    const html = document.content.map(renderManagedBlock).join('')
    if (new TextEncoder().encode(html).byteLength > 1_000_000) {
      input.addIssue({
        severity: 'blocker',
        code: 'invalid-target-value',
        path: input.path,
        message:
          'Sanitized Public Discussions HTML exceeds the target byte limit',
      })
    }
    return {
      document,
      html,
      sourceHtmlSha256,
      usedInlineAssets: marked.usedAssets,
    }
  } catch {
    input.addIssue({
      severity: 'blocker',
      code: 'invalid-rich-text',
      path: input.path,
      message: 'Legacy Public Discussions HTML cannot be converted safely',
    })
    return {
      document: {
        type: 'doc',
        content: [{ type: 'paragraph' }],
      } as TiptapManagedDocument,
      html: '<p></p>',
      sourceHtmlSha256,
      usedInlineAssets: marked.usedAssets,
    }
  }
}
