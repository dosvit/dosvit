import type {
  LinksAdminItem,
  LinksContent,
  LinksCreateInput,
  LinksPublicItem,
} from '@dosvit/contracts/links'

import {
  createLinksAuditEvent,
  type InMemoryLinksRepository,
  type LinksAuditEvent,
  type LinksAuditWriter,
} from './repository'

const cloneLink = (link: LinksAdminItem): LinksAdminItem => ({ ...link })

const compareLinks = (left: LinksAdminItem, right: LinksAdminItem): number =>
  left.createdAt.localeCompare(right.createdAt) ||
  left.id.localeCompare(right.id)

const toPublicLink = ({
  id,
  label,
  url,
  colorToken,
}: LinksAdminItem): LinksPublicItem => ({
  id,
  label,
  url,
  colorToken,
})

/**
 * A transaction-like repository for focused behavior tests. Audit is appended
 * before state is swapped, so an injected audit failure leaves data untouched.
 */
export const createInMemoryLinksRepository = (
  initialLinks: readonly LinksAdminItem[] = [],
  appendAuditEvent?: LinksAuditWriter['append'],
  generateId: () => string = () => crypto.randomUUID(),
): InMemoryLinksRepository => {
  const links = new Map(
    initialLinks.map((link) => [link.id, cloneLink(link)] as const),
  )
  const auditEvents: LinksAuditEvent[] = []

  const recordAudit = async (event: LinksAuditEvent): Promise<void> => {
    await appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const orderedLinks = (): LinksAdminItem[] =>
    [...links.values()].sort(compareLinks)

  return {
    async listPublic() {
      return orderedLinks()
        .filter((link) => link.isActive)
        .map(toPublicLink)
    },

    async listAdmin() {
      return orderedLinks().map(cloneLink)
    },

    async create(input: LinksCreateInput, mutation) {
      const id = generateId()
      if (links.has(id)) {
        throw new Error(`Generated duplicate Links identifier ${id}`)
      }
      const timestamp = mutation.occurredAt.toISOString()
      const created: LinksAdminItem = {
        id,
        ...input,
        createdAt: timestamp,
        updatedAt: timestamp,
      }

      await recordAudit(
        createLinksAuditEvent('links.link.created', created, mutation),
      )
      links.set(id, created)
      return cloneLink(created)
    },

    async update(id: string, input: LinksContent, mutation) {
      const current = links.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const updated: LinksAdminItem = {
        ...current,
        ...input,
        updatedAt: mutation.occurredAt.toISOString(),
      }

      await recordAudit(
        createLinksAuditEvent('links.link.updated', updated, mutation, current),
      )
      links.set(id, updated)
      return { kind: 'saved', link: cloneLink(updated) }
    },

    async setActive(id: string, isActive: boolean, mutation) {
      const current = links.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const updated: LinksAdminItem = {
        ...current,
        isActive,
        updatedAt: mutation.occurredAt.toISOString(),
      }

      await recordAudit(
        createLinksAuditEvent(
          'links.link.activation-changed',
          updated,
          mutation,
          current,
        ),
      )
      links.set(id, updated)
      return { kind: 'saved', link: cloneLink(updated) }
    },

    async remove(id: string, mutation) {
      const current = links.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }

      await recordAudit(
        createLinksAuditEvent('links.link.removed', current, mutation),
      )
      links.delete(id)
      return { kind: 'removed', id }
    },

    listAuditEvents() {
      return auditEvents.map((event) => structuredClone(event))
    },
  }
}
