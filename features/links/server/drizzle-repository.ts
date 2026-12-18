import type {
  LinksAdminItem,
  LinksContent,
  LinksCreateInput,
  LinksPublicItem,
} from '@dosvit/contracts/links'
import { asc, eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import {
  createLinksAuditEvent,
  type LinksAuditWriter,
  type LinksMutationResult,
  type LinksRemoveResult,
  type LinksRepository,
} from './repository'
import { linksExternalLinks } from './schema'

type StoredLink = typeof linksExternalLinks.$inferSelect

const toAdminLink = (row: StoredLink): LinksAdminItem => ({
  id: row.id,
  label: row.label,
  url: row.url,
  colorToken: row.colorToken,
  isActive: row.isActive,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const toPublicLink = (row: StoredLink): LinksPublicItem => ({
  id: row.id,
  label: row.label,
  url: row.url,
  colorToken: row.colorToken,
})

/**
 * Every mutating method uses one PostgreSQL transaction for the row change and
 * audit append. The injected writer must use the provided transaction.
 */
export const createDrizzleLinksRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => LinksAuditWriter,
): LinksRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]

  const lockLink = async (
    transaction: Transaction,
    id: string,
  ): Promise<StoredLink | null> => {
    const [row] = await transaction
      .select()
      .from(linksExternalLinks)
      .where(eq(linksExternalLinks.id, id))
      .limit(1)
      .for('update')
    return row ?? null
  }

  return {
    async listPublic() {
      const rows = await database
        .select()
        .from(linksExternalLinks)
        .where(eq(linksExternalLinks.isActive, true))
        .orderBy(asc(linksExternalLinks.createdAt), asc(linksExternalLinks.id))
      return rows.map(toPublicLink)
    },

    async listAdmin() {
      const rows = await database
        .select()
        .from(linksExternalLinks)
        .orderBy(asc(linksExternalLinks.createdAt), asc(linksExternalLinks.id))
      return rows.map(toAdminLink)
    },

    async create(input: LinksCreateInput, mutation) {
      return database.transaction(async (transaction) => {
        const [row] = await transaction
          .insert(linksExternalLinks)
          .values({
            ...input,
            createdAt: mutation.occurredAt,
            updatedAt: mutation.occurredAt,
          })
          .returning()
        if (!row) {
          throw new Error('Links insert did not return the created row')
        }

        const created = toAdminLink(row)
        await createAuditWriter(transaction).append(
          createLinksAuditEvent('links.link.created', created, mutation),
        )
        return created
      })
    },

    async update(
      id: string,
      input: LinksContent,
      mutation,
    ): Promise<LinksMutationResult> {
      return database.transaction(async (transaction) => {
        const stored = await lockLink(transaction, id)
        if (!stored) {
          return { kind: 'not-found' }
        }
        const current = toAdminLink(stored)
        const [row] = await transaction
          .update(linksExternalLinks)
          .set({
            ...input,
            updatedAt: mutation.occurredAt,
          })
          .where(eq(linksExternalLinks.id, id))
          .returning()
        if (!row) {
          return { kind: 'not-found' }
        }

        const updated = toAdminLink(row)
        await createAuditWriter(transaction).append(
          createLinksAuditEvent(
            'links.link.updated',
            updated,
            mutation,
            current,
          ),
        )
        return { kind: 'saved', link: updated }
      })
    },

    async setActive(
      id: string,
      isActive: boolean,
      mutation,
    ): Promise<LinksMutationResult> {
      return database.transaction(async (transaction) => {
        const stored = await lockLink(transaction, id)
        if (!stored) {
          return { kind: 'not-found' }
        }
        const current = toAdminLink(stored)
        const [row] = await transaction
          .update(linksExternalLinks)
          .set({
            isActive,
            updatedAt: mutation.occurredAt,
          })
          .where(eq(linksExternalLinks.id, id))
          .returning()
        if (!row) {
          return { kind: 'not-found' }
        }

        const updated = toAdminLink(row)
        await createAuditWriter(transaction).append(
          createLinksAuditEvent(
            'links.link.activation-changed',
            updated,
            mutation,
            current,
          ),
        )
        return { kind: 'saved', link: updated }
      })
    },

    async remove(id: string, mutation): Promise<LinksRemoveResult> {
      return database.transaction(async (transaction) => {
        const stored = await lockLink(transaction, id)
        if (!stored) {
          return { kind: 'not-found' }
        }
        const current = toAdminLink(stored)
        const [removed] = await transaction
          .delete(linksExternalLinks)
          .where(eq(linksExternalLinks.id, id))
          .returning({ id: linksExternalLinks.id })
        if (!removed) {
          return { kind: 'not-found' }
        }

        await createAuditWriter(transaction).append(
          createLinksAuditEvent('links.link.removed', current, mutation),
        )
        return { kind: 'removed', id: removed.id }
      })
    },
  }
}
