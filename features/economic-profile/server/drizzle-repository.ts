import type {
  EconomicProfileAdminSection,
  EconomicProfileAsset,
  EconomicProfileSectionKey,
} from '@dosvit/contracts/economic-profile'
import {
  economicProfileAssetRoleSchema,
  economicProfileSectionPayloadSchema,
} from '@dosvit/contracts/economic-profile'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryEconomicProfileRepository } from './in-memory-repository'
import type {
  EconomicProfileAssetMutationResult,
  EconomicProfileAssetRemoveResult,
  EconomicProfileAssetReorderResult,
  EconomicProfileAuditWriter,
  EconomicProfileRepository,
  EconomicProfileRepositorySeed,
  EconomicProfileSectionMutationResult,
  InMemoryEconomicProfileRepository,
} from './repository'
import { economicProfileAssets, economicProfileSections } from './schema'

export type DrizzleEconomicProfileRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  readonly territorialUnitIds: readonly string[]
  readonly objectDownloadUrl: (
    objectId: string,
    objectKey: string,
  ) => string | null
  readonly objectImageUrl: (
    objectId: string,
    objectKey: string,
    mediaType: string,
  ) => string | null
  readonly createAuditWriter: (
    transaction: Transaction,
  ) => EconomicProfileAuditWriter
}

type MutationResult =
  | EconomicProfileSectionMutationResult
  | EconomicProfileAssetMutationResult
  | EconomicProfileAssetRemoveResult
  | EconomicProfileAssetReorderResult

/**
 * Every mutation evaluates the in-memory domain model, appends shared audit,
 * and persists the resulting section aggregate in one serializable
 * transaction.
 */
export const createDrizzleEconomicProfileRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzleEconomicProfileRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): EconomicProfileRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const loadSeed = async (
    executor: Executor,
  ): Promise<EconomicProfileRepositorySeed> => {
    const sectionRows = await executor.select().from(economicProfileSections)
    const assetRows = await executor.select().from(economicProfileAssets)
    const objectRows = await executor
      .select()
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.municipalityId, options.municipalityId),
          eq(storedObjects.ownerFeature, 'economic-profile'),
        ),
      )

    return {
      municipalityId: options.municipalityId,
      territorialUnitIds: [...options.territorialUnitIds],
      sections: sectionRows.map((row) => {
        if (row.payloadVersion !== 1) {
          throw new Error(
            `Unsupported Economic Profile payload version ${row.payloadVersion} for ${row.key}.`,
          )
        }
        return {
          key: row.key,
          payloadVersion: 1,
          payload: economicProfileSectionPayloadSchema.parse(row.payload),
          isVisible: row.isVisible,
          revision: row.revision,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        }
      }),
      assets: assetRows.map((row) => ({
        id: row.id,
        sectionKey: row.sectionKey,
        itemKey: row.itemKey,
        role: economicProfileAssetRoleSchema.parse(row.role),
        position: row.position,
        storedObjectId: row.storedObjectId,
        alt: row.alt,
        caption: row.caption,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      storedObjects: objectRows.map((row) => ({
        id: row.id,
        municipalityId: row.municipalityId,
        ownerFeature: row.ownerFeature,
        objectKey: row.objectKey,
        originalName: row.originalName,
        mediaType: row.mediaType,
        sizeBytes: row.sizeBytes,
        sha256: row.sha256,
        state: row.state,
        downloadUrl:
          row.state === 'ready'
            ? options.objectDownloadUrl(row.id, row.objectKey)
            : null,
        imageUrl:
          row.state === 'ready' && row.mediaType.startsWith('image/')
            ? options.objectImageUrl(row.id, row.objectKey, row.mediaType)
            : null,
        createdAt: row.createdAt.toISOString(),
        readyAt: row.readyAt?.toISOString() ?? null,
        retiredAt: row.retiredAt?.toISOString() ?? null,
        deletedAt: row.deletedAt?.toISOString() ?? null,
      })),
    }
  }

  const readRepository = async (): Promise<InMemoryEconomicProfileRepository> =>
    createInMemoryEconomicProfileRepository(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<InMemoryEconomicProfileRepository> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:economic-profile-write'))`,
    )
    return createInMemoryEconomicProfileRepository(
      await loadSeed(transaction),
      options.createAuditWriter(transaction).append,
    )
  }

  const sectionValues = (section: EconomicProfileAdminSection) => ({
    key: section.key,
    payloadVersion: section.payloadVersion,
    payload: structuredClone(section.payload),
    isVisible: section.isVisible,
    revision: section.revision,
    createdAt: new Date(section.createdAt),
    updatedAt: new Date(section.updatedAt),
  })

  const assetValues = (asset: EconomicProfileAsset) => ({
    id: asset.id,
    sectionKey: asset.sectionKey,
    itemKey: asset.itemKey,
    role: asset.role,
    position: asset.position,
    storedObjectId: asset.object.id,
    alt: asset.alt,
    caption: asset.caption,
    createdAt: new Date(asset.createdAt),
    updatedAt: new Date(asset.updatedAt),
  })

  const persistSection = async (
    transaction: Transaction,
    section: EconomicProfileAdminSection,
  ): Promise<void> => {
    const values = sectionValues(section)
    await transaction
      .insert(economicProfileSections)
      .values(values)
      .onConflictDoUpdate({
        target: economicProfileSections.key,
        set: {
          payloadVersion: values.payloadVersion,
          payload: values.payload,
          isVisible: values.isVisible,
          revision: values.revision,
          updatedAt: values.updatedAt,
        },
      })
    await transaction
      .delete(economicProfileAssets)
      .where(eq(economicProfileAssets.sectionKey, section.key))
    if (section.assets.length > 0) {
      await transaction
        .insert(economicProfileAssets)
        .values(section.assets.map(assetValues))
    }
  }

  const mutate = async <Result extends MutationResult>(
    sectionKey: EconomicProfileSectionKey,
    operation: (
      repository: InMemoryEconomicProfileRepository,
    ) => Promise<Result>,
  ): Promise<Result> =>
    database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await operation(repository)
        if (result.kind === 'saved' || result.kind === 'removed') {
          const section = await repository.findSection(sectionKey)
          if (!section) {
            throw new Error(
              `Economic Profile section ${sectionKey} disappeared during mutation.`,
            )
          }
          await persistSection(transaction, section)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  return {
    async getCategory(category, core) {
      return (await readRepository()).getCategory(category, core)
    },

    async listSections() {
      return (await readRepository()).listSections()
    },

    async findSection(key) {
      return (await readRepository()).findSection(key)
    },

    async saveSection(input, mutation) {
      return mutate(input.key, (repository) =>
        repository.saveSection(input, mutation),
      )
    },

    async setSectionVisibility(input, mutation) {
      return mutate(input.key, (repository) =>
        repository.setSectionVisibility(input, mutation),
      )
    },

    async attachAsset(input, mutation) {
      return mutate(input.sectionKey, (repository) =>
        repository.attachAsset(input, mutation),
      )
    },

    async removeAsset(input, mutation) {
      return mutate(input.sectionKey, (repository) =>
        repository.removeAsset(input, mutation),
      )
    },

    async reorderAssets(input, mutation) {
      return mutate(input.sectionKey, (repository) =>
        repository.reorderAssets(input, mutation),
      )
    },

    async updateAssetMetadata(input, mutation) {
      return mutate(input.sectionKey, (repository) =>
        repository.updateAssetMetadata(input, mutation),
      )
    },
  }
}
