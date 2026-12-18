import { mergeAttributes, Node } from '@tiptap/core'

/**
 * Editor representation for a stored-object-backed block image. The editor
 * deliberately has no source URL; the server is the only image URL resolver.
 */
export const ManagedImage = Node.create({
  name: 'managedImage',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      objectId: { default: null },
      alt: { default: '' },
    }
  },

  parseHTML() {
    return [{ tag: 'figure[data-managed-image-object-id]' }]
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      'figure',
      mergeAttributes(HTMLAttributes, {
        'data-managed-image-object-id': node.attrs.objectId,
        'aria-label': node.attrs.alt,
      }),
      ['span', {}, `Зображення: ${String(node.attrs.alt)}`],
    ]
  },
})
