import type {
  LinksAdminItem,
  LinksContent,
  LinksCreateInput,
  LinksPublicItem,
} from '@dosvit/contracts/links'

export type LinksMutation = {
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type LinksAuditAction =
  | 'links.link.created'
  | 'links.link.updated'
  | 'links.link.activation-changed'
  | 'links.link.removed'

export type LinksAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'links'
  readonly action: LinksAuditAction
  readonly target: {
    readonly type: 'link'
    readonly id: string
  }
  readonly details: Readonly<Record<string, string | boolean>>
  readonly occurredAt: Date
}

export type LinksAuditWriter = {
  readonly append: (event: LinksAuditEvent) => Promise<unknown>
}

export type LinksMutationResult =
  | { readonly kind: 'saved'; readonly link: LinksAdminItem }
  | { readonly kind: 'not-found' }

export type LinksRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }

export type LinksRepository = {
  listPublic(): Promise<LinksPublicItem[]>
  listAdmin(): Promise<LinksAdminItem[]>
  create(
    link: LinksCreateInput,
    mutation: LinksMutation,
  ): Promise<LinksAdminItem>
  update(
    id: string,
    link: LinksContent,
    mutation: LinksMutation,
  ): Promise<LinksMutationResult>
  setActive(
    id: string,
    isActive: boolean,
    mutation: LinksMutation,
  ): Promise<LinksMutationResult>
  remove(id: string, mutation: LinksMutation): Promise<LinksRemoveResult>
}

export type InMemoryLinksRepository = LinksRepository & {
  readonly listAuditEvents: () => readonly LinksAuditEvent[]
}

const linkDetails = (
  prefix: string,
  link: LinksAdminItem,
): Record<string, string | boolean> => ({
  [`${prefix}Label`]: link.label,
  [`${prefix}Url`]: link.url,
  [`${prefix}ColorToken`]: link.colorToken,
  [`${prefix}IsActive`]: link.isActive,
})

export const createLinksAuditEvent = (
  action: LinksAuditAction,
  current: LinksAdminItem,
  mutation: LinksMutation,
  previous?: LinksAdminItem,
): LinksAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'links',
  action,
  target: {
    type: 'link',
    id: current.id,
  },
  details: {
    ...(previous ? linkDetails('previous', previous) : {}),
    ...linkDetails(
      action === 'links.link.removed' ? 'removed' : 'current',
      current,
    ),
  },
  occurredAt: mutation.occurredAt,
})
