import { mergeAttributes, Node } from '@tiptap/core'

const parsePositiveInteger = (
  value: string | null,
  fallback: number,
): number => {
  if (value === null) return fallback
  const parsed = Number.parseInt(value, 10)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

const parseColumnWidths = (value: string | null): readonly number[] | null => {
  if (!value) return null
  const widths = value.split(',').map((part) => Number.parseInt(part, 10))
  return widths.length > 0 && widths.every((width) => width > 0) ? widths : null
}

const cellAttributes = (element: {
  readonly getAttribute: (name: string) => string | null
}) => ({
  colspan: parsePositiveInteger(element.getAttribute('colspan'), 1),
  rowspan: parsePositiveInteger(element.getAttribute('rowspan'), 1),
  colwidth: parseColumnWidths(element.getAttribute('data-colwidth')),
})

const renderCellAttributes = (attrs: Record<string, unknown>) => ({
  ...(typeof attrs.colspan === 'number' && attrs.colspan > 1
    ? { colspan: attrs.colspan }
    : {}),
  ...(typeof attrs.rowspan === 'number' && attrs.rowspan > 1
    ? { rowspan: attrs.rowspan }
    : {}),
  ...(Array.isArray(attrs.colwidth) && attrs.colwidth.length > 0
    ? { 'data-colwidth': attrs.colwidth.join(',') }
    : {}),
})

export const ManagedTable = Node.create({
  name: 'table',
  group: 'block',
  content: 'tableRow+',
  isolating: true,

  parseHTML() {
    return [{ tag: 'table' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['table', mergeAttributes(HTMLAttributes), ['tbody', 0]]
  },
})

export const ManagedTableRow = Node.create({
  name: 'tableRow',
  content: '(tableCell | tableHeader)+',

  parseHTML() {
    return [{ tag: 'tr' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['tr', mergeAttributes(HTMLAttributes), 0]
  },
})

export const ManagedTableCell = Node.create({
  name: 'tableCell',
  content: 'block+',
  isolating: true,

  addAttributes() {
    return {
      colspan: { default: 1 },
      rowspan: { default: 1 },
      colwidth: { default: null },
    }
  },

  parseHTML() {
    return [{ tag: 'td', getAttrs: cellAttributes }]
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      'td',
      mergeAttributes(
        HTMLAttributes,
        renderCellAttributes(node.attrs as Record<string, unknown>),
      ),
      0,
    ]
  },
})

export const ManagedTableHeader = Node.create({
  name: 'tableHeader',
  content: 'block+',
  isolating: true,

  addAttributes() {
    return {
      colspan: { default: 1 },
      rowspan: { default: 1 },
      colwidth: { default: null },
    }
  },

  parseHTML() {
    return [{ tag: 'th', getAttrs: cellAttributes }]
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      'th',
      mergeAttributes(
        HTMLAttributes,
        renderCellAttributes(node.attrs as Record<string, unknown>),
      ),
      0,
    ]
  },
})
