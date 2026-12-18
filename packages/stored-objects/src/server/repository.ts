import type {
  PendingStoredObject,
  ReadyStoredObject,
  StoredObject,
} from '../lifecycle'

export type StoredObjectRepository = {
  readonly createPending: (object: PendingStoredObject) => Promise<void>
  readonly discardPending: (id: string) => Promise<boolean>
  readonly find: (id: string) => Promise<StoredObject | null>
  readonly markReady: (
    id: string,
    readyAt: Date,
  ) => Promise<ReadyStoredObject | null>
}
