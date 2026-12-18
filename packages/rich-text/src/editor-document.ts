import type {
  TiptapDocument,
  TiptapManagedDocument,
} from '@dosvit/contracts/rich-text'
import {
  tiptapDocumentSchema,
  tiptapManagedDocumentSchema,
} from '@dosvit/contracts/rich-text'

type UnknownRecord = Record<string, unknown>

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const canonicalizeMark = (rawMark: unknown): unknown => {
  if (!isRecord(rawMark)) {
    return rawMark
  }
  switch (rawMark.type) {
    case 'bold':
    case 'italic':
    case 'strike':
    case 'underline':
    case 'code':
      return { type: rawMark.type }
    case 'link': {
      const attrs = isRecord(rawMark.attrs) ? rawMark.attrs : {}
      return {
        type: 'link',
        attrs: { href: attrs.href },
      }
    }
    default:
      return rawMark
  }
}

const canonicalizeInlineNode = (rawNode: unknown): unknown => {
  if (!isRecord(rawNode)) {
    return rawNode
  }
  switch (rawNode.type) {
    case 'text':
      return {
        type: 'text',
        text: rawNode.text,
        ...(Array.isArray(rawNode.marks)
          ? { marks: rawNode.marks.map(canonicalizeMark) }
          : {}),
      }
    case 'hardBreak':
      return { type: 'hardBreak' }
    default:
      return rawNode
  }
}

const canonicalizeBlockNode = (rawNode: unknown): unknown => {
  if (!isRecord(rawNode)) {
    return rawNode
  }
  switch (rawNode.type) {
    case 'paragraph':
      return {
        type: 'paragraph',
        ...(Array.isArray(rawNode.content)
          ? { content: rawNode.content.map(canonicalizeInlineNode) }
          : {}),
      }
    case 'heading': {
      const attrs = isRecord(rawNode.attrs) ? rawNode.attrs : {}
      return {
        type: 'heading',
        attrs: { level: attrs.level },
        ...(Array.isArray(rawNode.content)
          ? { content: rawNode.content.map(canonicalizeInlineNode) }
          : {}),
      }
    }
    case 'blockquote':
      return {
        type: 'blockquote',
        content: Array.isArray(rawNode.content)
          ? rawNode.content.map(canonicalizeBlockNode)
          : rawNode.content,
      }
    case 'bulletList':
    case 'orderedList':
      return {
        type: rawNode.type,
        content: Array.isArray(rawNode.content)
          ? rawNode.content.map((rawItem) => {
              if (!isRecord(rawItem)) {
                return rawItem
              }
              return {
                type: rawItem.type,
                content: Array.isArray(rawItem.content)
                  ? rawItem.content.map(canonicalizeBlockNode)
                  : rawItem.content,
              }
            })
          : rawNode.content,
      }
    case 'horizontalRule':
      return { type: 'horizontalRule' }
    case 'managedImage': {
      const attrs = isRecord(rawNode.attrs) ? rawNode.attrs : {}
      return {
        type: 'managedImage',
        attrs: {
          objectId: attrs.objectId,
          alt: attrs.alt,
        },
      }
    }
    case 'table':
      return {
        type: 'table',
        content: Array.isArray(rawNode.content)
          ? rawNode.content.map((rawRow) => {
              if (!isRecord(rawRow)) {
                return rawRow
              }
              return {
                type: rawRow.type,
                content: Array.isArray(rawRow.content)
                  ? rawRow.content.map((rawCell) => {
                      if (!isRecord(rawCell)) {
                        return rawCell
                      }
                      const attrs = isRecord(rawCell.attrs) ? rawCell.attrs : {}
                      return {
                        type: rawCell.type,
                        attrs: {
                          colspan: attrs.colspan,
                          rowspan: attrs.rowspan,
                          colwidth: attrs.colwidth,
                        },
                        content: Array.isArray(rawCell.content)
                          ? rawCell.content.map(canonicalizeBlockNode)
                          : rawCell.content,
                      }
                    })
                  : rawRow.content,
              }
            })
          : rawNode.content,
      }
    default:
      return rawNode
  }
}

const canonicalizeEditorDocument = (rawDocument: unknown): unknown => {
  if (!isRecord(rawDocument)) {
    return rawDocument
  }
  return {
    type: rawDocument.type,
    content: Array.isArray(rawDocument.content)
      ? rawDocument.content.map(canonicalizeBlockNode)
      : rawDocument.content,
  }
}

/**
 * Tiptap extensions add presentation attributes to getJSON(), most notably
 * link target/rel/class and ordered-list start metadata. The DOSVIT contract
 * intentionally stores a smaller canonical document. Extract known fields,
 * then let the strict contract reject unsupported nodes and unsafe values.
 */
export const parseTiptapEditorDocument = (
  rawDocument: unknown,
): TiptapDocument =>
  tiptapDocumentSchema.parse(canonicalizeEditorDocument(rawDocument))

export const parseManagedTiptapEditorDocument = (
  rawDocument: unknown,
): TiptapManagedDocument =>
  tiptapManagedDocumentSchema.parse(canonicalizeEditorDocument(rawDocument))
