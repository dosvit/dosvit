import type {
  LandingAdminInformer,
  LandingAdminSection,
  LandingAdminShortcut,
  LandingAdminUsefulLink,
  LandingAppearanceWrite,
  LandingContributionKey,
  LandingGalleryItemWrite,
  LandingInformerCreate,
  LandingInformerUpdate,
  LandingPartnerCreate,
  LandingPartnerUpdate,
  LandingUsefulLinkCreate,
  LandingUsefulLinkUpdate,
} from '@dosvit/contracts/landing'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryLandingRepository } from './in-memory-repository'
import type {
  LandingAuditWriter,
  LandingMutation,
  LandingPartnerSeed,
  LandingRemoveResult,
  LandingRepository,
  LandingRepositorySeed,
  LandingWriteResult,
} from './repository'
import {
  landingGalleryItems,
  landingInformers,
  landingPartners,
  landingSections,
  landingSettings,
  landingShortcuts,
  landingUsefulLinks,
} from './schema'

type LandingDrizzleOptions = {
  readonly municipalityId: string
  readonly imageUrl: (objectId: string, objectKey: string) => string
  readonly generateId?: () => string
}

type SettingsRow = typeof landingSettings.$inferSelect

const settingsSeed = (
  row: SettingsRow,
): LandingRepositorySeed['appearance'] => ({
  emblemSize: row.emblemSize,
  titleSize: row.titleSize,
  emblemAlignment: row.emblemAlignment,
  identitySurface: row.identitySurface,
  informersSurface: row.informersSurface,
  coverMode: row.coverMode,
  coverObjectId: row.coverObjectId,
  showCommunityHead: row.showCommunityHead,
  informerSize: row.informerSize,
  informerCardsHaveBackground: row.informerCardsHaveBackground,
  welcomeEnabled: row.welcomeEnabled,
  welcomeText: row.welcomeText,
  shortcutCorner: row.shortcutCorner,
  shortcutShape: row.shortcutShape,
  shortcutSize: row.shortcutSize,
  youtubeVideoId: row.youtubeVideoId,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

/**
 * Landing configuration is a bounded snapshot. Every write locks the singleton
 * settings row, applies the in-memory domain rules, and persists that snapshot
 * plus audit in one transaction.
 */
export const createDrizzleLandingRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => LandingAuditWriter,
  options: LandingDrizzleOptions,
): LandingRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = NodePgDatabase<Schema> | Transaction

  const loadSeed = async (
    executor: Executor,
    lockSettings: boolean,
  ): Promise<LandingRepositorySeed> => {
    const settingsQuery = executor
      .select()
      .from(landingSettings)
      .where(eq(landingSettings.singleton, true))
      .limit(1)
    const [settings] = lockSettings
      ? await settingsQuery.for('update')
      : await settingsQuery
    if (!settings) {
      throw new Error('Landing settings singleton is missing')
    }

    const objectRows = await executor
      .select()
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.municipalityId, options.municipalityId),
          eq(storedObjects.ownerFeature, 'landing'),
        ),
      )
      .orderBy(asc(storedObjects.id))
    const galleryRows = await executor
      .select()
      .from(landingGalleryItems)
      .orderBy(asc(landingGalleryItems.sortOrder), asc(landingGalleryItems.id))
    const informerRows = await executor
      .select()
      .from(landingInformers)
      .orderBy(asc(landingInformers.sortOrder), asc(landingInformers.id))
    const shortcutRows = await executor
      .select()
      .from(landingShortcuts)
      .orderBy(asc(landingShortcuts.sortOrder), asc(landingShortcuts.id))
    const sectionRows = await executor
      .select()
      .from(landingSections)
      .orderBy(asc(landingSections.sortOrder), asc(landingSections.id))
    const partnerRows = await executor
      .select()
      .from(landingPartners)
      .orderBy(asc(landingPartners.sortOrder), asc(landingPartners.id))
    const usefulLinkRows = await executor
      .select()
      .from(landingUsefulLinks)
      .orderBy(asc(landingUsefulLinks.sortOrder), asc(landingUsefulLinks.id))

    return {
      municipalityId: options.municipalityId,
      storedObjects: objectRows.map((object) => ({
        id: object.id,
        municipalityId: object.municipalityId,
        ownerFeature: object.ownerFeature,
        state: object.state,
        objectKey: object.objectKey,
        originalName: object.originalName,
        mediaType: object.mediaType,
        sizeBytes: object.sizeBytes,
        sha256: object.sha256,
        createdAt: object.createdAt.toISOString(),
        readyAt: object.readyAt?.toISOString() ?? null,
        retiredAt: object.retiredAt?.toISOString() ?? null,
        deletedAt: object.deletedAt?.toISOString() ?? null,
        imageUrl: options.imageUrl(object.id, object.objectKey),
      })),
      appearance: settingsSeed(settings),
      gallery: galleryRows.map((item) => ({
        id: item.id,
        objectId: item.objectId,
        altText: item.altText,
        sortOrder: item.sortOrder,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      })),
      informers: informerRows.map(
        (item): LandingAdminInformer => ({
          id: item.id,
          value: item.value,
          title: item.title,
          description: item.description,
          sortOrder: item.sortOrder,
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        }),
      ),
      shortcuts: shortcutRows.map(
        (item): LandingAdminShortcut => ({
          id: item.id,
          featureKey: item.featureKey,
          sortOrder: item.sortOrder,
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        }),
      ),
      sections: sectionRows.map(
        (item): LandingAdminSection => ({
          id: item.id,
          contributionKey: item.contributionKey,
          sortOrder: item.sortOrder,
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        }),
      ),
      partners: partnerRows.map(
        (item): LandingPartnerSeed => ({
          id: item.id,
          logoObjectId: item.logoObjectId,
          label: item.label,
          url: item.url,
          isActive: item.isActive,
          sortOrder: item.sortOrder,
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        }),
      ),
      usefulLinks: usefulLinkRows.map(
        (item): LandingAdminUsefulLink => ({
          id: item.id,
          title: item.title,
          url: item.url,
          isActive: item.isActive,
          sortOrder: item.sortOrder,
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        }),
      ),
    }
  }

  const persistSnapshot = async (
    transaction: Transaction,
    repository: LandingRepository,
  ): Promise<void> => {
    const editor = await repository.getEditor()
    const appearance = editor.appearance
    await transaction
      .update(landingSettings)
      .set({
        emblemSize: appearance.emblemSize,
        titleSize: appearance.titleSize,
        emblemAlignment: appearance.emblemAlignment,
        identitySurface: appearance.identitySurface,
        informersSurface: appearance.informersSurface,
        coverMode: appearance.coverMode,
        coverObjectId: appearance.cover?.id ?? null,
        showCommunityHead: appearance.showCommunityHead,
        informerSize: appearance.informerSize,
        informerCardsHaveBackground: appearance.informerCardsHaveBackground,
        welcomeEnabled: appearance.welcomeEnabled,
        welcomeText: appearance.welcomeText,
        shortcutCorner: appearance.shortcutCorner,
        shortcutShape: appearance.shortcutShape,
        shortcutSize: appearance.shortcutSize,
        youtubeVideoId: appearance.youtubeVideoId,
        updatedAt: new Date(appearance.updatedAt),
      })
      .where(eq(landingSettings.singleton, true))

    await transaction.delete(landingGalleryItems)
    await transaction.delete(landingInformers)
    await transaction.delete(landingShortcuts)
    await transaction.delete(landingSections)
    await transaction.delete(landingPartners)
    await transaction.delete(landingUsefulLinks)

    if (editor.gallery.length > 0) {
      await transaction.insert(landingGalleryItems).values(
        editor.gallery.map((item) => ({
          id: item.id,
          objectId: item.object.id,
          altText: item.altText,
          sortOrder: item.sortOrder,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
    }
    if (editor.informers.length > 0) {
      await transaction.insert(landingInformers).values(
        editor.informers.map((item) => ({
          id: item.id,
          value: item.value,
          title: item.title,
          description: item.description,
          sortOrder: item.sortOrder,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
    }
    if (editor.shortcuts.length > 0) {
      await transaction.insert(landingShortcuts).values(
        editor.shortcuts.map((item) => ({
          id: item.id,
          featureKey: item.featureKey,
          sortOrder: item.sortOrder,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
    }
    if (editor.sections.length > 0) {
      await transaction.insert(landingSections).values(
        editor.sections.map((item) => ({
          id: item.id,
          contributionKey: item.contributionKey,
          sortOrder: item.sortOrder,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
    }
    if (editor.partners.length > 0) {
      await transaction.insert(landingPartners).values(
        editor.partners.map((item) => ({
          id: item.id,
          logoObjectId: item.logo.id,
          label: item.label,
          url: item.url,
          isActive: item.isActive,
          sortOrder: item.sortOrder,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
    }
    if (editor.usefulLinks.length > 0) {
      await transaction.insert(landingUsefulLinks).values(
        editor.usefulLinks.map((item) => ({
          id: item.id,
          title: item.title,
          url: item.url,
          isActive: item.isActive,
          sortOrder: item.sortOrder,
          createdAt: new Date(item.createdAt),
          updatedAt: new Date(item.updatedAt),
        })),
      )
    }
  }

  const withReadRepository = async () =>
    createInMemoryLandingRepository(
      await loadSeed(database, false),
      undefined,
      options.generateId,
    )

  const mutate = async <
    Result extends LandingWriteResult<unknown> | LandingRemoveResult,
  >(
    operation: (repository: LandingRepository) => Promise<Result>,
  ): Promise<Result> =>
    database.transaction(async (transaction) => {
      const repository = createInMemoryLandingRepository(
        await loadSeed(transaction, true),
        createAuditWriter(transaction).append,
        options.generateId,
      )
      const result = await operation(repository)
      if (result.kind === 'saved' || result.kind === 'removed') {
        await persistSnapshot(transaction, repository)
      }
      return result
    })

  return {
    async getPage(enabledFeatureKeys) {
      return (await withReadRepository()).getPage(enabledFeatureKeys)
    },

    async getEditor() {
      return (await withReadRepository()).getEditor()
    },

    async updateAppearance(input: LandingAppearanceWrite, mutation) {
      return mutate((repository) =>
        repository.updateAppearance(input, mutation),
      )
    },

    async replaceGallery(items: readonly LandingGalleryItemWrite[], mutation) {
      return mutate((repository) => repository.replaceGallery(items, mutation))
    },

    async createInformer(input: LandingInformerCreate, mutation) {
      return mutate((repository) => repository.createInformer(input, mutation))
    },

    async updateInformer(input: LandingInformerUpdate, mutation) {
      return mutate((repository) => repository.updateInformer(input, mutation))
    },

    async removeInformer(
      id: string,
      mutation: LandingMutation,
    ): Promise<LandingRemoveResult> {
      return mutate((repository) => repository.removeInformer(id, mutation))
    },

    async reorderInformers(orderedIds, mutation) {
      return mutate((repository) =>
        repository.reorderInformers(orderedIds, mutation),
      )
    },

    async replaceShortcuts(featureKeys, mutation) {
      return mutate((repository) =>
        repository.replaceShortcuts(featureKeys, mutation),
      )
    },

    async replaceSections(
      contributionKeys: readonly LandingContributionKey[],
      mutation,
    ) {
      return mutate((repository) =>
        repository.replaceSections(contributionKeys, mutation),
      )
    },

    async createPartner(input: LandingPartnerCreate, mutation) {
      return mutate((repository) => repository.createPartner(input, mutation))
    },

    async updatePartner(input: LandingPartnerUpdate, mutation) {
      return mutate((repository) => repository.updatePartner(input, mutation))
    },

    async setPartnerActive(id, isActive, mutation) {
      return mutate((repository) =>
        repository.setPartnerActive(id, isActive, mutation),
      )
    },

    async removePartner(id, mutation) {
      return mutate((repository) => repository.removePartner(id, mutation))
    },

    async reorderPartners(orderedIds, mutation) {
      return mutate((repository) =>
        repository.reorderPartners(orderedIds, mutation),
      )
    },

    async createUsefulLink(input: LandingUsefulLinkCreate, mutation) {
      return mutate((repository) =>
        repository.createUsefulLink(input, mutation),
      )
    },

    async updateUsefulLink(input: LandingUsefulLinkUpdate, mutation) {
      return mutate((repository) =>
        repository.updateUsefulLink(input, mutation),
      )
    },

    async setUsefulLinkActive(id, isActive, mutation) {
      return mutate((repository) =>
        repository.setUsefulLinkActive(id, isActive, mutation),
      )
    },

    async removeUsefulLink(id, mutation) {
      return mutate((repository) => repository.removeUsefulLink(id, mutation))
    },

    async reorderUsefulLinks(orderedIds, mutation) {
      return mutate((repository) =>
        repository.reorderUsefulLinks(orderedIds, mutation),
      )
    },
  }
}
