import { z } from 'zod'

export type TiptapMark =
  | { readonly type: 'bold' }
  | { readonly type: 'italic' }
  | { readonly type: 'strike' }
  | { readonly type: 'underline' }
  | { readonly type: 'code' }
  | {
      readonly type: 'link'
      readonly attrs: { readonly href: string }
    }

export type TiptapInlineNode =
  | {
      readonly type: 'text'
      readonly text: string
      readonly marks?: readonly TiptapMark[] | undefined
    }
  | { readonly type: 'hardBreak' }

export type TiptapBlockNode =
  | {
      readonly type: 'paragraph'
      readonly content?: readonly TiptapInlineNode[] | undefined
    }
  | {
      readonly type: 'heading'
      readonly attrs: { readonly level: 2 | 3 }
      readonly content?: readonly TiptapInlineNode[] | undefined
    }
  | {
      readonly type: 'blockquote'
      readonly content: readonly TiptapBlockNode[]
    }
  | {
      readonly type: 'bulletList' | 'orderedList'
      readonly content: readonly {
        readonly type: 'listItem'
        readonly content: readonly TiptapBlockNode[]
      }[]
    }
  | { readonly type: 'horizontalRule' }

export type TiptapManagedImageNode = {
  readonly type: 'managedImage'
  readonly attrs: {
    readonly objectId: string
    readonly alt: string
  }
}

export type TiptapManagedTableCellNode = {
  readonly type: 'tableCell' | 'tableHeader'
  readonly attrs: {
    readonly colspan: number
    readonly rowspan: number
    readonly colwidth: readonly number[] | null
  }
  readonly content: readonly TiptapManagedBlockNode[]
}

export type TiptapManagedTableRowNode = {
  readonly type: 'tableRow'
  readonly content: readonly TiptapManagedTableCellNode[]
}

export type TiptapManagedTableNode = {
  readonly type: 'table'
  readonly content: readonly TiptapManagedTableRowNode[]
}

export type TiptapManagedBlockNode =
  | {
      readonly type: 'paragraph'
      readonly content?: readonly TiptapInlineNode[] | undefined
    }
  | {
      readonly type: 'heading'
      readonly attrs: { readonly level: 2 | 3 }
      readonly content?: readonly TiptapInlineNode[] | undefined
    }
  | {
      readonly type: 'blockquote'
      readonly content: readonly TiptapManagedBlockNode[]
    }
  | {
      readonly type: 'bulletList' | 'orderedList'
      readonly content: readonly {
        readonly type: 'listItem'
        readonly content: readonly TiptapManagedBlockNode[]
      }[]
    }
  | { readonly type: 'horizontalRule' }
  | TiptapManagedImageNode
  | TiptapManagedTableNode

export type TiptapDocument = {
  readonly type: 'doc'
  readonly content: readonly TiptapBlockNode[]
}

export type TiptapManagedDocument = {
  readonly type: 'doc'
  readonly content: readonly TiptapManagedBlockNode[]
}

export const tiptapLinkHrefSchema = z
  .string()
  .trim()
  .min(1)
  .max(2_048)
  .refine((href) => {
    if (
      [...href].some((character) => {
        const codePoint = character.codePointAt(0)
        return codePoint === undefined || codePoint < 0x20 || codePoint === 0x7f
      })
    ) {
      return false
    }
    if (href.startsWith('/') && !href.startsWith('//')) {
      return true
    }
    if (href.startsWith('#') || href.startsWith('?')) {
      return true
    }
    return /^(https?:|mailto:|tel:)/i.test(href)
  }, 'Link must use HTTP(S), mailto, tel, an anchor, or a site-relative path.')

const tiptapMarkSchema: z.ZodType<TiptapMark> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('bold') }).strict(),
  z.object({ type: z.literal('italic') }).strict(),
  z.object({ type: z.literal('strike') }).strict(),
  z.object({ type: z.literal('underline') }).strict(),
  z.object({ type: z.literal('code') }).strict(),
  z
    .object({
      type: z.literal('link'),
      attrs: z.object({ href: tiptapLinkHrefSchema }).strict(),
    })
    .strict(),
])

const tiptapInlineNodeSchema: z.ZodType<TiptapInlineNode> =
  z.discriminatedUnion('type', [
    z
      .object({
        type: z.literal('text'),
        text: z.string().max(100_000),
        marks: z.array(tiptapMarkSchema).max(8).optional(),
      })
      .strict(),
    z.object({ type: z.literal('hardBreak') }).strict(),
  ])

const createTiptapBlockNodeSchema = <BlockNode>(
  managedImages: boolean,
): z.ZodType<BlockNode> => {
  const blockNodeSchema: z.ZodType<BlockNode> = z.lazy(
    () =>
      z.discriminatedUnion('type', [
        z
          .object({
            type: z.literal('paragraph'),
            content: z.array(tiptapInlineNodeSchema).max(10_000).optional(),
          })
          .strict(),
        z
          .object({
            type: z.literal('heading'),
            attrs: z
              .object({ level: z.union([z.literal(2), z.literal(3)]) })
              .strict(),
            content: z.array(tiptapInlineNodeSchema).max(10_000).optional(),
          })
          .strict(),
        z
          .object({
            type: z.literal('blockquote'),
            content: z.array(blockNodeSchema).max(1_000),
          })
          .strict(),
        z
          .object({
            type: z.union([z.literal('bulletList'), z.literal('orderedList')]),
            content: z
              .array(
                z
                  .object({
                    type: z.literal('listItem'),
                    content: z.array(blockNodeSchema).min(1).max(1_000),
                  })
                  .strict(),
              )
              .max(1_000),
          })
          .strict(),
        z.object({ type: z.literal('horizontalRule') }).strict(),
        ...(managedImages
          ? [
              z
                .object({
                  type: z.literal('managedImage'),
                  attrs: z
                    .object({
                      objectId: z.string().uuid(),
                      alt: z.string().trim().min(1).max(300),
                    })
                    .strict(),
                })
                .strict(),
              z
                .object({
                  type: z.literal('table'),
                  content: z
                    .array(
                      z
                        .object({
                          type: z.literal('tableRow'),
                          content: z
                            .array(
                              z
                                .object({
                                  type: z.union([
                                    z.literal('tableCell'),
                                    z.literal('tableHeader'),
                                  ]),
                                  attrs: z
                                    .object({
                                      colspan: z.number().int().min(1).max(100),
                                      rowspan: z.number().int().min(1).max(100),
                                      colwidth: z
                                        .array(
                                          z.number().int().min(1).max(10_000),
                                        )
                                        .min(1)
                                        .max(100)
                                        .nullable(),
                                    })
                                    .strict(),
                                  content: z
                                    .array(blockNodeSchema)
                                    .min(1)
                                    .max(1_000),
                                })
                                .strict(),
                            )
                            .min(1)
                            .max(100),
                        })
                        .strict(),
                    )
                    .min(1)
                    .max(1_000),
                })
                .strict(),
            ]
          : []),
      ]) as unknown as z.ZodType<BlockNode>,
  )
  return blockNodeSchema
}

const tiptapBlockNodeSchema =
  createTiptapBlockNodeSchema<TiptapBlockNode>(false)
const tiptapManagedBlockNodeSchema =
  createTiptapBlockNodeSchema<TiptapManagedBlockNode>(true)

const documentSizeIsSupported = (
  document: TiptapDocument | TiptapManagedDocument,
): boolean => JSON.stringify(document).length <= 500_000

export const tiptapDocumentSchema: z.ZodType<TiptapDocument> = z
  .object({
    type: z.literal('doc'),
    content: z.array(tiptapBlockNodeSchema).max(10_000),
  })
  .strict()
  .refine(documentSizeIsSupported, 'Rich text document is too large.')

export const tiptapManagedDocumentSchema: z.ZodType<TiptapManagedDocument> = z
  .object({
    type: z.literal('doc'),
    content: z.array(tiptapManagedBlockNodeSchema).max(10_000),
  })
  .strict()
  .refine(documentSizeIsSupported, 'Rich text document is too large.')

export const emptyTiptapDocument: TiptapDocument = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
}

export const emptyTiptapManagedDocument: TiptapManagedDocument = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
}

const collectManagedImageObjectOccurrencesFromBlock = (
  node: TiptapManagedBlockNode,
  output: string[],
): void => {
  if (node.type === 'managedImage') {
    output.push(node.attrs.objectId)
    return
  }
  if (node.type === 'blockquote') {
    for (const child of node.content) {
      collectManagedImageObjectOccurrencesFromBlock(child, output)
    }
    return
  }
  if (node.type === 'bulletList' || node.type === 'orderedList') {
    for (const item of node.content) {
      for (const child of item.content) {
        collectManagedImageObjectOccurrencesFromBlock(child, output)
      }
    }
    return
  }
  if (node.type === 'table') {
    for (const row of node.content) {
      for (const cell of row.content) {
        for (const child of cell.content) {
          collectManagedImageObjectOccurrencesFromBlock(child, output)
        }
      }
    }
  }
}

/** Returns every stored-object ID in document occurrence order. */
export const collectManagedImageObjectOccurrences = (
  document: TiptapManagedDocument,
): readonly string[] => {
  const output: string[] = []
  for (const node of document.content) {
    collectManagedImageObjectOccurrencesFromBlock(node, output)
  }
  return output
}

/** Returns unique stored-object IDs in their first document occurrence order. */
export const collectManagedImageObjectIds = (
  document: TiptapManagedDocument,
): readonly string[] => [
  ...new Set(collectManagedImageObjectOccurrences(document)),
]
