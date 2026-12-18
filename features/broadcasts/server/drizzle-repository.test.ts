import {
  documentConvocations,
  documentSessions,
} from '@dosvit/documents/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { describe, expect, it } from 'vitest'

import { createDrizzleBroadcastsRepository } from './drizzle-repository'
import type { BroadcastsAuditEvent, BroadcastsMutation } from './repository'
import { broadcastAboutSections, broadcastVideos } from './schema'
import { createBroadcastsTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const seededAt = new Date('2026-01-01T00:00:00.000Z')
const fixture = createBroadcastsTestFixture(
  municipalityId,
  'Вигадана тестова громада',
  seededAt,
)

type Write = {
  readonly table: unknown
  readonly values: unknown
}

const rowsFromFixture = (): Map<unknown, readonly unknown[]> =>
  new Map<unknown, readonly unknown[]>([
    [
      broadcastVideos,
      fixture.videos.map((video) => ({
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
      })),
    ],
    [
      broadcastAboutSections,
      fixture.aboutSections.map((section) => ({
        ...section,
        createdAt: new Date(section.createdAt),
        updatedAt: new Date(section.updatedAt),
      })),
    ],
    [documentConvocations, fixture.references.convocations],
    [
      documentSessions,
      fixture.references.sessions.map((session) => ({
        ...session,
        convocationId: session.convocation?.id ?? null,
      })),
    ],
    [
      storedObjects,
      fixture.storedObjects.map((object) => ({
        ...object,
        objectKey: `originals/${municipalityId}/broadcasts/${object.id}.jpg`,
        sha256: '0'.repeat(64),
        createdAt: seededAt,
        readyAt: seededAt,
        retiredAt: null,
        deletedAt: null,
      })),
    ],
  ])

const createDatabaseDouble = (
  rows: ReadonlyMap<unknown, readonly unknown[]>,
) => {
  const inserts: Write[] = []
  const transactionOptions: unknown[] = []
  const executor = {
    select() {
      let table: unknown
      const resolve = () => Promise.resolve(rows.get(table) ?? [])
      const builder = {
        from(nextTable: unknown) {
          table = nextTable
          return builder
        },
        where() {
          return builder
        },
        for() {
          return resolve()
        },
        // biome-ignore lint/suspicious/noThenProperty: Drizzle query builders are intentionally thenable.
        then<ResultOne = readonly unknown[], ResultTwo = never>(
          fulfilled?:
            | ((
                value: readonly unknown[],
              ) => ResultOne | PromiseLike<ResultOne>)
            | null,
          rejected?:
            | ((reason: unknown) => ResultTwo | PromiseLike<ResultTwo>)
            | null,
        ) {
          return resolve().then(fulfilled, rejected)
        },
      }
      return builder
    },
    execute() {
      return Promise.resolve({ rows: [] })
    },
    insert(table: unknown) {
      return {
        values(values: unknown) {
          inserts.push({ table, values })
          const complete = Promise.resolve()
          return {
            onConflictDoUpdate() {
              return complete
            },
            // biome-ignore lint/suspicious/noThenProperty: Drizzle insert builders are intentionally thenable.
            then: complete.then.bind(complete),
          }
        },
      }
    },
    delete() {
      throw new Error('This test must not remove a broadcast.')
    },
  }
  const database = {
    ...executor,
    transaction<Result>(
      operation: (transaction: typeof executor) => Promise<Result>,
      options?: unknown,
    ) {
      transactionOptions.push(options)
      return operation(executor)
    },
  } as unknown as NodePgDatabase<Record<string, unknown>>
  return { database, inserts, transactionOptions }
}

describe('Broadcasts Drizzle repository covers', () => {
  it('projects a signed image and persists its object reference', async () => {
    const current = fixture.videos.find((video) => video.cover)
    if (!current?.cover) {
      throw new Error('Covered Broadcast fixture is missing.')
    }
    const databaseDouble = createDatabaseDouble(rowsFromFixture())
    const auditEvents: BroadcastsAuditEvent[] = []
    const repository = createDrizzleBroadcastsRepository(
      databaseDouble.database,
      () => ({
        async append(event) {
          auditEvents.push(event)
        },
      }),
      {
        municipalityId,
        objectImageUrl: (_objectId, objectKey) =>
          `https://imagor.example.test/unsafe/fit-in/1600x900/${objectKey}`,
      },
    )

    await expect(repository.findPublic(current.id)).resolves.toMatchObject({
      cover: {
        id: current.cover.id,
        imageUrl: expect.stringContaining('imagor.example.test'),
      },
    })

    const mutation: BroadcastsMutation = {
      actor: {
        id: '00000000-0000-4000-8000-000000000003',
        municipalityId,
        subject: 'user_test_hromada',
        organizationId: 'org_test_hromada',
        displayName: 'Вигадана адміністраторка',
      },
      requestId: 'request_broadcasts_drizzle_cover',
      occurredAt: new Date('2026-08-01T12:00:00.000Z'),
    }
    const result = await repository.update(
      current.id,
      {
        kind: current.kind,
        title: `${current.title} · оновлено`,
        description: current.description,
        durationLabel: current.durationLabel,
        youtubeVideoId: current.youtubeVideoId,
        eventAt: current.eventAt,
        sessionId: current.session?.id ?? null,
        convocationId: current.convocation?.id ?? null,
        coverObjectId: current.cover.id,
        expectedUpdatedAt: current.updatedAt,
      },
      mutation,
    )

    expect(result).toMatchObject({
      kind: 'saved',
      video: { cover: { id: current.cover.id } },
    })
    expect(
      databaseDouble.inserts.find(({ table }) => table === broadcastVideos)
        ?.values,
    ).toMatchObject({ coverObjectId: current.cover.id })
    expect(auditEvents[0]?.details).toMatchObject({
      previousCoverObjectId: current.cover.id,
      coverObjectId: current.cover.id,
    })
    expect(databaseDouble.transactionOptions.at(-1)).toEqual({
      isolationLevel: 'serializable',
    })
  })
})
