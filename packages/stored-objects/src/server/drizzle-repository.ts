import { and, eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import {
  createPendingStoredObject,
  markStoredObjectDeleted,
  markStoredObjectReady,
  retireStoredObject,
  type StoredObject,
} from '../lifecycle'
import { storedObjects } from '../schema'
import type { StoredObjectRepository } from './repository'

type StoredObjectRow = typeof storedObjects.$inferSelect

const toStoredObject = (row: StoredObjectRow): StoredObject => {
  const pending = createPendingStoredObject({
    id: row.id,
    municipalityId: row.municipalityId,
    ownerFeature: row.ownerFeature,
    objectKey: row.objectKey,
    originalName: row.originalName,
    mediaType: row.mediaType,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    createdAt: row.createdAt,
  })

  switch (row.state) {
    case 'pending':
      return pending
    case 'ready': {
      if (!row.readyAt) {
        throw new Error(`Ready stored object ${row.id} has no ready timestamp.`)
      }
      return markStoredObjectReady(pending, row.readyAt)
    }
    case 'retired': {
      if (!row.readyAt || !row.retiredAt) {
        throw new Error(
          `Retired stored object ${row.id} has incomplete lifecycle timestamps.`,
        )
      }
      return retireStoredObject(
        markStoredObjectReady(pending, row.readyAt),
        row.retiredAt,
      )
    }
    case 'deleted': {
      if (!row.readyAt || !row.retiredAt || !row.deletedAt) {
        throw new Error(
          `Deleted stored object ${row.id} has incomplete lifecycle timestamps.`,
        )
      }
      return markStoredObjectDeleted(
        retireStoredObject(
          markStoredObjectReady(pending, row.readyAt),
          row.retiredAt,
        ),
        row.deletedAt,
      )
    }
  }
}

export const createDrizzleStoredObjectRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  municipalityId: string,
  ownerFeature: string,
): StoredObjectRepository => {
  const ownedObject = (id: string) =>
    and(
      eq(storedObjects.id, id),
      eq(storedObjects.municipalityId, municipalityId),
      eq(storedObjects.ownerFeature, ownerFeature),
    )

  return {
    createPending: async (object) => {
      if (
        object.municipalityId !== municipalityId ||
        object.ownerFeature !== ownerFeature
      ) {
        throw new Error(
          'Stored object repository cannot create an object outside its owner scope.',
        )
      }

      await database.insert(storedObjects).values(object)
    },
    discardPending: async (id) => {
      const removed = await database
        .delete(storedObjects)
        .where(and(ownedObject(id), eq(storedObjects.state, 'pending')))
        .returning({ id: storedObjects.id })
      return removed.length === 1
    },
    find: async (id) => {
      const rows = await database
        .select()
        .from(storedObjects)
        .where(ownedObject(id))
        .limit(1)
      const row = rows[0]
      return row ? toStoredObject(row) : null
    },
    markReady: async (id, readyAt) => {
      const rows = await database
        .update(storedObjects)
        .set({
          state: 'ready',
          readyAt,
        })
        .where(and(ownedObject(id), eq(storedObjects.state, 'pending')))
        .returning()
      const row = rows[0]
      if (!row) {
        return null
      }
      const object = toStoredObject(row)
      return object.state === 'ready' ? object : null
    },
  }
}
