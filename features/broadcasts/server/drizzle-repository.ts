import type {
  BroadcastAboutAdmin,
  BroadcastAdminVideo,
  BroadcastCover,
  BroadcastReferences,
} from '@dosvit/contracts/broadcasts'
import { broadcastCoverMediaTypeSchema } from '@dosvit/contracts/broadcasts'
import {
  documentConvocations,
  documentSessions,
} from '@dosvit/documents/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryBroadcastsRepository } from './in-memory-repository'
import type {
  BroadcastsAuditWriter,
  BroadcastsRepository,
  BroadcastsRepositorySeed,
  BroadcastVideoMutationResult,
  BroadcastVideoRemoveResult,
  InMemoryBroadcastsRepository,
} from './repository'
import { broadcastAboutSections, broadcastVideos } from './schema'

type StoredVideoRow = typeof broadcastVideos.$inferSelect
type StoredAboutRow = typeof broadcastAboutSections.$inferSelect
type StoredConvocationRow = typeof documentConvocations.$inferSelect
type StoredSessionRow = typeof documentSessions.$inferSelect
type StoredObjectRow = typeof storedObjects.$inferSelect

const toConvocation = (
  row: StoredConvocationRow,
): BroadcastReferences['convocations'][number] => ({
  id: row.id,
  title: row.title,
  sortOrder: row.sortOrder,
})

const toReferences = (
  convocationRows: readonly StoredConvocationRow[],
  sessionRows: readonly StoredSessionRow[],
): BroadcastReferences => {
  const convocations = convocationRows.map(toConvocation)
  const convocationById = new Map(
    convocations.map((convocation) => [convocation.id, convocation]),
  )
  return {
    convocations,
    sessions: sessionRows.map((row) => ({
      id: row.id,
      title: row.title,
      sortOrder: row.sortOrder,
      convocation: row.convocationId
        ? {
            ...(convocationById.get(row.convocationId) ??
              missingConvocation(row)),
          }
        : null,
    })),
  }
}

const missingConvocation = (row: StoredSessionRow): never => {
  throw new Error(
    `Document session ${row.id} references missing convocation ${row.convocationId}.`,
  )
}

const toVideo = (
  row: StoredVideoRow,
  references: BroadcastReferences,
  cover: BroadcastCover | null,
): BroadcastAdminVideo => {
  const session = row.sessionId
    ? (references.sessions.find((item) => item.id === row.sessionId) ??
      missingReference('session', row.id, row.sessionId))
    : null
  const convocation = row.convocationId
    ? (references.convocations.find((item) => item.id === row.convocationId) ??
      missingReference('convocation', row.id, row.convocationId))
    : null
  if (
    row.kind === 'surveillance' &&
    (session !== null || convocation !== null)
  ) {
    throw new Error(
      `Surveillance broadcast ${row.id} contains governance references.`,
    )
  }
  if (session?.convocation && session.convocation.id !== convocation?.id) {
    throw new Error(
      `Broadcast ${row.id} has a mismatched session and convocation pair.`,
    )
  }
  return {
    id: row.id,
    kind: row.kind,
    state: row.state,
    title: row.title,
    description: row.description,
    durationLabel: row.durationLabel,
    youtubeVideoId: row.youtubeVideoId,
    youtubeWatchUrl: `https://www.youtube.com/watch?v=${row.youtubeVideoId}`,
    youtubeEmbedUrl: `https://www.youtube-nocookie.com/embed/${row.youtubeVideoId}`,
    eventAt: row.eventAt.toISOString(),
    session: session
      ? {
          ...session,
          convocation: session.convocation ? { ...session.convocation } : null,
        }
      : null,
    convocation: convocation ? { ...convocation } : null,
    cover: cover ? { ...cover } : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt?.toISOString() ?? null,
  }
}

const missingReference = (
  type: 'session' | 'convocation',
  videoId: string,
  referenceId: string,
): never => {
  throw new Error(
    `Broadcast ${videoId} references missing ${type} ${referenceId}.`,
  )
}

const toAbout = (row: StoredAboutRow): BroadcastAboutAdmin => ({
  kind: row.kind,
  body: structuredClone(row.body),
  bodyHtml: row.bodyHtml,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const videoValues = (video: BroadcastAdminVideo) => ({
  id: video.id,
  kind: video.kind,
  state: video.state,
  title: video.title,
  description: video.description,
  durationLabel: video.durationLabel,
  youtubeVideoId: video.youtubeVideoId,
  eventAt: new Date(video.eventAt),
  sessionId: video.session?.id ?? null,
  convocationId: video.convocation?.id ?? null,
  coverObjectId: video.cover?.id ?? null,
  createdAt: new Date(video.createdAt),
  updatedAt: new Date(video.updatedAt),
  archivedAt: video.archivedAt ? new Date(video.archivedAt) : null,
})

/**
 * PostgreSQL and the supplied audit writer share every mutation transaction.
 * The in-memory aggregate centralizes lifecycle and governance decisions.
 */
export const createDrizzleBroadcastsRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => BroadcastsAuditWriter,
  mediaReferences: {
    readonly municipalityId: string
    readonly objectImageUrl?: (
      objectId: string,
      objectKey: string,
      mediaType: string,
    ) => string | null
  },
): BroadcastsRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const loadSeed = async (
    executor: Executor,
  ): Promise<BroadcastsRepositorySeed> => {
    const videoRows = await executor.select().from(broadcastVideos)
    const aboutRows = await executor.select().from(broadcastAboutSections)
    const convocationRows = await executor.select().from(documentConvocations)
    const sessionRows = await executor.select().from(documentSessions)
    const objectRows = await executor
      .select()
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.municipalityId, mediaReferences.municipalityId),
          eq(storedObjects.ownerFeature, 'broadcasts'),
        ),
      )
    const references = toReferences(convocationRows, sessionRows)
    const objectSeeds = objectRows.map((row: StoredObjectRow) => {
      const mediaType = broadcastCoverMediaTypeSchema.safeParse(row.mediaType)
      return {
        id: row.id,
        municipalityId: row.municipalityId,
        ownerFeature: row.ownerFeature,
        originalName: row.originalName,
        mediaType: row.mediaType,
        sizeBytes: row.sizeBytes,
        imageUrl:
          row.state === 'ready' && mediaType.success
            ? (mediaReferences.objectImageUrl?.(
                row.id,
                row.objectKey,
                mediaType.data,
              ) ?? null)
            : null,
        state: row.state,
      }
    })
    const objectById = new Map(objectSeeds.map((object) => [object.id, object]))
    const coverFor = (row: StoredVideoRow): BroadcastCover | null => {
      if (row.coverObjectId === null) {
        return null
      }
      const object = objectById.get(row.coverObjectId)
      const mediaType = object
        ? broadcastCoverMediaTypeSchema.safeParse(object.mediaType)
        : null
      if (object?.state !== 'ready' || !mediaType?.success) {
        throw new Error(
          `Broadcast ${row.id} references an unavailable cover object ${row.coverObjectId}.`,
        )
      }
      return {
        id: object.id,
        originalName: object.originalName,
        mediaType: mediaType.data,
        sizeBytes: object.sizeBytes,
        imageUrl: object.imageUrl,
      }
    }
    return {
      municipalityId: mediaReferences.municipalityId,
      references,
      videos: videoRows.map((row) => toVideo(row, references, coverFor(row))),
      aboutSections: aboutRows.map(toAbout),
      storedObjects: objectSeeds,
    }
  }

  const readRepository = async (): Promise<InMemoryBroadcastsRepository> =>
    createInMemoryBroadcastsRepository(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<InMemoryBroadcastsRepository> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:broadcasts-write'))`,
    )
    return createInMemoryBroadcastsRepository(
      await loadSeed(transaction),
      createAuditWriter(transaction).append,
    )
  }

  const persistVideo = async (
    transaction: Transaction,
    video: BroadcastAdminVideo,
  ): Promise<void> => {
    const values = videoValues(video)
    await transaction
      .insert(broadcastVideos)
      .values(values)
      .onConflictDoUpdate({
        target: broadcastVideos.id,
        set: {
          state: values.state,
          title: values.title,
          description: values.description,
          durationLabel: values.durationLabel,
          youtubeVideoId: values.youtubeVideoId,
          eventAt: values.eventAt,
          sessionId: values.sessionId,
          convocationId: values.convocationId,
          coverObjectId: values.coverObjectId,
          updatedAt: values.updatedAt,
          archivedAt: values.archivedAt,
        },
      })
  }

  const lockGovernanceReferences = async (
    transaction: Transaction,
    selection: {
      readonly sessionId: string | null
      readonly convocationId: string | null
    },
  ): Promise<void> => {
    if (selection.convocationId) {
      await transaction
        .select({ id: documentConvocations.id })
        .from(documentConvocations)
        .where(eq(documentConvocations.id, selection.convocationId))
        .for('share')
    }
    if (selection.sessionId) {
      await transaction
        .select({ id: documentSessions.id })
        .from(documentSessions)
        .where(eq(documentSessions.id, selection.sessionId))
        .for('share')
    }
  }

  const mutateVideo = async (
    operation: (
      repository: InMemoryBroadcastsRepository,
    ) => Promise<BroadcastVideoMutationResult>,
    governance?: {
      readonly sessionId: string | null
      readonly convocationId: string | null
    },
  ): Promise<BroadcastVideoMutationResult> =>
    database.transaction(
      async (transaction) => {
        if (governance) {
          await lockGovernanceReferences(transaction, governance)
        }
        const repository = await lockedRepository(transaction)
        const result = await operation(repository)
        if (result.kind === 'saved') {
          await persistVideo(transaction, result.video)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  return {
    async listPublic(query) {
      return (await readRepository()).listPublic(query)
    },

    async findPublic(id) {
      return (await readRepository()).findPublic(id)
    },

    async listPublicFacets(kind) {
      return (await readRepository()).listPublicFacets(kind)
    },

    async findAbout(kind) {
      return (await readRepository()).findAbout(kind)
    },

    async listAdmin(query) {
      return (await readRepository()).listAdmin(query)
    },

    async findAdmin(id) {
      return (await readRepository()).findAdmin(id)
    },

    async listAdminReferences() {
      return (await readRepository()).listAdminReferences()
    },

    async create(input, mutation) {
      return mutateVideo(
        (repository) => repository.create(input, mutation),
        input,
      )
    },

    async update(id, input, mutation) {
      return mutateVideo(
        (repository) => repository.update(id, input, mutation),
        input,
      )
    },

    async publish(id, mutation) {
      return mutateVideo((repository) => repository.publish(id, mutation))
    },

    async unpublish(id, mutation) {
      return mutateVideo((repository) => repository.unpublish(id, mutation))
    },

    async archive(id, mutation) {
      return mutateVideo((repository) => repository.archive(id, mutation))
    },

    async restore(id, mutation) {
      return mutateVideo((repository) => repository.restore(id, mutation))
    },

    async remove(id, mutation) {
      return database.transaction(
        async (transaction): Promise<BroadcastVideoRemoveResult> => {
          const repository = await lockedRepository(transaction)
          const result = await repository.remove(id, mutation)
          if (result.kind === 'removed') {
            await transaction
              .delete(broadcastVideos)
              .where(eq(broadcastVideos.id, result.id))
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },

    async updateAbout(input, mutation) {
      return database.transaction(
        async (transaction) => {
          const repository = await lockedRepository(transaction)
          const aboutSections = await repository.updateAbout(input, mutation)
          for (const about of aboutSections) {
            await transaction
              .insert(broadcastAboutSections)
              .values({
                kind: about.kind,
                body: structuredClone(about.body),
                bodyHtml: about.bodyHtml,
                createdAt: new Date(about.createdAt),
                updatedAt: new Date(about.updatedAt),
              })
              .onConflictDoUpdate({
                target: broadcastAboutSections.kind,
                set: {
                  body: structuredClone(about.body),
                  bodyHtml: about.bodyHtml,
                  updatedAt: new Date(about.updatedAt),
                },
              })
          }
          return aboutSections
        },
        { isolationLevel: 'serializable' },
      )
    },
  }
}
