import type {
  EnterpriseAsset,
  EnterpriseDetail,
  EnterpriseDictionaryEntry,
  EnterpriseOffering,
  EnterpriseOwnershipType,
  EnterpriseScheduleEntry,
  EnterpriseStoredObject,
} from '@dosvit/contracts/enterprises-registry'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { eq, notInArray, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { enterprisesRegistryFeatureDefinition } from '../definition'
import { createInMemoryEnterprisesRegistryRepository } from './in-memory-repository'
import type {
  EnterpriseMutationResult,
  EnterprisesRegistryAuditWriter,
  EnterprisesRegistryMutation,
  EnterprisesRegistryRepository,
  EnterprisesRegistryRepositorySeed,
  OwnershipTypeMutationResult,
  OwnershipTypeReorderResult,
  SectorMutationResult,
  SectorReorderResult,
} from './repository'
import {
  createDictionaryReorderAuditEvent,
  createEnterpriseAuditEvent,
  createOwnershipTypeAuditEvent,
  createSectorAuditEvent,
} from './repository'
import {
  enterpriseAssets,
  enterpriseDocumentLinks,
  enterpriseOfferings,
  enterpriseOwnershipTypes,
  enterpriseScheduleEntries,
  enterpriseSectors,
  enterprises,
} from './schema'

type StoredEnterpriseRow = typeof enterprises.$inferSelect
type StoredSectorRow = typeof enterpriseSectors.$inferSelect
type StoredOwnershipTypeRow = typeof enterpriseOwnershipTypes.$inferSelect
type StoredScheduleRow = typeof enterpriseScheduleEntries.$inferSelect
type StoredOfferingRow = typeof enterpriseOfferings.$inferSelect
type StoredAssetRow = typeof enterpriseAssets.$inferSelect

export type DrizzleEnterprisesRegistryRepositoryOptions = {
  readonly municipalityId: string
  readonly objectDownloadUrl: (
    objectId: string,
    objectKey: string,
  ) => string | null
  readonly objectImageUrl: (
    objectId: string,
    objectKey: string,
    mediaType: string,
  ) => string | null
}

const toSector = (row: StoredSectorRow): EnterpriseDictionaryEntry => ({
  id: row.id,
  title: row.title,
  color: row.color,
  isActive: row.isActive,
  sortOrder: row.sortOrder,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const toOwnershipType = (
  row: StoredOwnershipTypeRow,
): EnterpriseOwnershipType => ({
  id: row.id,
  title: row.title,
  isActive: row.isActive,
  sortOrder: row.sortOrder,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const toScheduleEntry = (row: StoredScheduleRow): EnterpriseScheduleEntry => ({
  id: row.id,
  label: row.label,
  workingHours: row.workingHours,
  breakHours: row.breakHours,
  sortOrder: row.sortOrder,
})

const toOffering = (row: StoredOfferingRow): EnterpriseOffering => ({
  id: row.id,
  kind: row.kind,
  status: row.status,
  title: row.title,
  description: row.description,
  sortOrder: row.sortOrder,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const toStoredObject = (
  row: typeof storedObjects.$inferSelect,
  options: DrizzleEnterprisesRegistryRepositoryOptions | undefined,
) => ({
  id: row.id,
  municipalityId: row.municipalityId,
  ownerFeature: row.ownerFeature,
  originalName: row.originalName,
  mediaType: row.mediaType,
  sizeBytes: row.sizeBytes,
  state: row.state,
  downloadUrl:
    row.state === 'ready'
      ? (options?.objectDownloadUrl(row.id, row.objectKey) ?? null)
      : null,
  imageUrl:
    row.state === 'ready' && row.mediaType.startsWith('image/')
      ? (options?.objectImageUrl(row.id, row.objectKey, row.mediaType) ?? null)
      : null,
})

const toAsset = (
  row: StoredAssetRow,
  objectById: ReadonlyMap<string, EnterpriseStoredObject>,
): EnterpriseAsset => {
  const object = objectById.get(row.objectId)
  if (!object) {
    throw new Error(
      `Enterprise asset ${row.id} references missing object ${row.objectId}.`,
    )
  }
  return {
    id: row.id,
    object: {
      id: object.id,
      originalName: object.originalName,
      mediaType: object.mediaType,
      sizeBytes: object.sizeBytes,
      downloadUrl: object.downloadUrl,
      imageUrl: object.imageUrl,
    },
    caption: row.caption,
    sortOrder: row.sortOrder,
  }
}

const toEnterprise = (
  row: StoredEnterpriseRow,
  sector: EnterpriseDictionaryEntry,
  ownershipType: EnterpriseOwnershipType,
  schedule: readonly EnterpriseScheduleEntry[],
  offerings: readonly EnterpriseOffering[],
  mainImage: EnterpriseAsset | null,
  gallery: readonly EnterpriseAsset[],
  attachments: readonly EnterpriseAsset[],
  relatedDocumentIds: readonly string[],
): EnterpriseDetail => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  status: row.status,
  publicPath: `${enterprisesRegistryFeatureDefinition.publicPath}/${row.slug}`,
  sector,
  ownershipType,
  propertyType: row.propertyType,
  edrpou: row.edrpou,
  employeeCount: row.employeeCount,
  managerName: row.managerName,
  locality: row.addressLocality,
  territorialUnitId: row.territorialUnitId,
  latitude: row.latitude,
  longitude: row.longitude,
  description: row.description,
  phones: [...row.phones],
  emails: [...row.emails],
  website: row.website,
  address: {
    territorialUnitId: row.territorialUnitId,
    locality: row.addressLocality,
    street: row.addressStreet,
    building: row.addressBuilding,
    postcode: row.addressPostcode,
    latitude: row.latitude,
    longitude: row.longitude,
  },
  schedule: [...schedule],
  offerings: [...offerings],
  mainImage,
  gallery: [...gallery],
  attachments: [...attachments],
  relatedDocumentIds: [...relatedDocumentIds],
  relatedDocuments: [],
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  publishedAt: row.publishedAt?.toISOString() ?? null,
  archivedAt: row.archivedAt?.toISOString() ?? null,
})

const enterpriseValues = (enterprise: EnterpriseDetail) => ({
  id: enterprise.id,
  slug: enterprise.slug,
  status: enterprise.status,
  sectorId: enterprise.sector.id,
  ownershipTypeId: enterprise.ownershipType.id,
  propertyType: enterprise.propertyType,
  edrpou: enterprise.edrpou,
  employeeCount: enterprise.employeeCount,
  title: enterprise.title,
  managerName: enterprise.managerName,
  description: enterprise.description,
  phones: [...enterprise.phones],
  emails: [...enterprise.emails],
  website: enterprise.website,
  territorialUnitId: enterprise.address.territorialUnitId,
  addressLocality: enterprise.address.locality,
  addressStreet: enterprise.address.street,
  addressBuilding: enterprise.address.building,
  addressPostcode: enterprise.address.postcode,
  latitude: enterprise.address.latitude,
  longitude: enterprise.address.longitude,
  createdAt: new Date(enterprise.createdAt),
  updatedAt: new Date(enterprise.updatedAt),
  publishedAt: enterprise.publishedAt ? new Date(enterprise.publishedAt) : null,
  archivedAt: enterprise.archivedAt ? new Date(enterprise.archivedAt) : null,
})

/**
 * The first slice loads one municipality registry as a coherent graph. This
 * keeps visibility and historical-dictionary rules identical between memory
 * tests and PostgreSQL while the real production inventory is still being
 * characterized.
 */
export const createDrizzleEnterprisesRegistryRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => EnterprisesRegistryAuditWriter,
  options?: DrizzleEnterprisesRegistryRepositoryOptions,
): EnterprisesRegistryRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const loadSeed = async (
    executor: Executor,
  ): Promise<EnterprisesRegistryRepositorySeed> => {
    const sectorRows = await executor.select().from(enterpriseSectors)
    const ownershipTypeRows = await executor
      .select()
      .from(enterpriseOwnershipTypes)
    const enterpriseRows = await executor.select().from(enterprises)
    const scheduleRows = await executor.select().from(enterpriseScheduleEntries)
    const offeringRows = await executor.select().from(enterpriseOfferings)
    const objectRows = await executor.select().from(storedObjects)
    const assetRows = await executor.select().from(enterpriseAssets)
    const documentRows = await executor.select().from(enterpriseDocumentLinks)
    const sectors = sectorRows.map(toSector)
    const ownershipTypes = ownershipTypeRows.map(toOwnershipType)
    const sectorsById = new Map(sectors.map((sector) => [sector.id, sector]))
    const ownershipTypesById = new Map(
      ownershipTypes.map((ownershipType) => [ownershipType.id, ownershipType]),
    )
    const objectSeeds = objectRows.map((row) => toStoredObject(row, options))
    const objectById = new Map<string, EnterpriseStoredObject>(
      objectSeeds.map((object) => [object.id, object]),
    )
    const scheduleByEnterprise = new Map<string, EnterpriseScheduleEntry[]>()
    for (const row of scheduleRows) {
      const entries = scheduleByEnterprise.get(row.enterpriseId) ?? []
      entries.push(toScheduleEntry(row))
      scheduleByEnterprise.set(row.enterpriseId, entries)
    }
    const offeringsByEnterprise = new Map<string, EnterpriseOffering[]>()
    for (const row of offeringRows) {
      const entries = offeringsByEnterprise.get(row.enterpriseId) ?? []
      entries.push(toOffering(row))
      offeringsByEnterprise.set(row.enterpriseId, entries)
    }
    const mainImageByEnterprise = new Map<string, EnterpriseAsset>()
    const galleryByEnterprise = new Map<string, EnterpriseAsset[]>()
    const attachmentsByEnterprise = new Map<string, EnterpriseAsset[]>()
    for (const row of assetRows) {
      const asset = toAsset(row, objectById)
      if (row.role === 'main-image') {
        mainImageByEnterprise.set(row.enterpriseId, asset)
        continue
      }
      const destination =
        row.role === 'gallery' ? galleryByEnterprise : attachmentsByEnterprise
      const values = destination.get(row.enterpriseId) ?? []
      values.push(asset)
      destination.set(row.enterpriseId, values)
    }
    for (const values of [
      ...galleryByEnterprise.values(),
      ...attachmentsByEnterprise.values(),
    ]) {
      values.sort(
        (left, right) =>
          left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
      )
    }
    const documentsByEnterprise = new Map<string, string[]>()
    for (const row of [...documentRows].sort(
      (left, right) =>
        left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
    )) {
      const values = documentsByEnterprise.get(row.enterpriseId) ?? []
      values.push(row.documentId)
      documentsByEnterprise.set(row.enterpriseId, values)
    }

    const mappedEnterprises = enterpriseRows.map((row) => {
      const sector = sectorsById.get(row.sectorId)
      const ownershipType = ownershipTypesById.get(row.ownershipTypeId)
      if (!sector || !ownershipType) {
        throw new Error(
          `Enterprise ${row.id} references a missing registry dictionary value.`,
        )
      }
      const schedule = (scheduleByEnterprise.get(row.id) ?? []).sort(
        (left, right) =>
          left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
      )
      const offerings = (offeringsByEnterprise.get(row.id) ?? []).sort(
        (left, right) =>
          left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
      )
      return toEnterprise(
        row,
        sector,
        ownershipType,
        schedule,
        offerings,
        mainImageByEnterprise.get(row.id) ?? null,
        galleryByEnterprise.get(row.id) ?? [],
        attachmentsByEnterprise.get(row.id) ?? [],
        documentsByEnterprise.get(row.id) ?? [],
      )
    })
    return {
      ...(options ? { municipalityId: options.municipalityId } : {}),
      sectors,
      ownershipTypes,
      enterprises: mappedEnterprises,
      storedObjects: objectSeeds,
    }
  }

  const readRepository = async () =>
    createInMemoryEnterprisesRegistryRepository(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockedRepository = async (transaction: Transaction) => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:enterprises-registry-write'))`,
    )
    return createInMemoryEnterprisesRegistryRepository(
      await loadSeed(transaction),
    )
  }

  const persistEnterprise = async (
    transaction: Transaction,
    enterprise: EnterpriseDetail,
  ): Promise<void> => {
    const values = enterpriseValues(enterprise)
    await transaction
      .insert(enterprises)
      .values(values)
      .onConflictDoUpdate({
        target: enterprises.id,
        set: {
          slug: values.slug,
          status: values.status,
          sectorId: values.sectorId,
          ownershipTypeId: values.ownershipTypeId,
          propertyType: values.propertyType,
          edrpou: values.edrpou,
          employeeCount: values.employeeCount,
          title: values.title,
          managerName: values.managerName,
          description: values.description,
          phones: values.phones,
          emails: values.emails,
          website: values.website,
          territorialUnitId: values.territorialUnitId,
          addressLocality: values.addressLocality,
          addressStreet: values.addressStreet,
          addressBuilding: values.addressBuilding,
          addressPostcode: values.addressPostcode,
          latitude: values.latitude,
          longitude: values.longitude,
          updatedAt: values.updatedAt,
          publishedAt: values.publishedAt,
          archivedAt: values.archivedAt,
        },
      })

    const scheduleIds = enterprise.schedule.map((entry) => entry.id)
    if (scheduleIds.length === 0) {
      await transaction
        .delete(enterpriseScheduleEntries)
        .where(eq(enterpriseScheduleEntries.enterpriseId, enterprise.id))
    } else {
      await transaction.delete(enterpriseScheduleEntries).where(
        sql`${enterpriseScheduleEntries.enterpriseId} = ${enterprise.id}
            and ${notInArray(enterpriseScheduleEntries.id, scheduleIds)}`,
      )
    }
    for (const entry of enterprise.schedule) {
      await transaction
        .insert(enterpriseScheduleEntries)
        .values({
          id: entry.id,
          enterpriseId: enterprise.id,
          label: entry.label,
          workingHours: entry.workingHours,
          breakHours: entry.breakHours,
          sortOrder: entry.sortOrder,
        })
        .onConflictDoUpdate({
          target: enterpriseScheduleEntries.id,
          set: {
            enterpriseId: enterprise.id,
            label: entry.label,
            workingHours: entry.workingHours,
            breakHours: entry.breakHours,
            sortOrder: entry.sortOrder,
          },
        })
    }

    const offeringIds = enterprise.offerings.map((offering) => offering.id)
    if (offeringIds.length === 0) {
      await transaction
        .delete(enterpriseOfferings)
        .where(eq(enterpriseOfferings.enterpriseId, enterprise.id))
    } else {
      await transaction.delete(enterpriseOfferings).where(
        sql`${enterpriseOfferings.enterpriseId} = ${enterprise.id}
            and ${notInArray(enterpriseOfferings.id, offeringIds)}`,
      )
    }
    for (const offering of enterprise.offerings) {
      await transaction
        .insert(enterpriseOfferings)
        .values({
          id: offering.id,
          enterpriseId: enterprise.id,
          kind: offering.kind,
          status: offering.status,
          title: offering.title,
          description: offering.description,
          sortOrder: offering.sortOrder,
          createdAt: new Date(offering.createdAt),
          updatedAt: new Date(offering.updatedAt),
        })
        .onConflictDoUpdate({
          target: enterpriseOfferings.id,
          set: {
            enterpriseId: enterprise.id,
            kind: offering.kind,
            status: offering.status,
            title: offering.title,
            description: offering.description,
            sortOrder: offering.sortOrder,
            updatedAt: new Date(offering.updatedAt),
          },
        })
    }

    const assets = [
      ...(enterprise.mainImage
        ? [{ role: 'main-image' as const, asset: enterprise.mainImage }]
        : []),
      ...enterprise.gallery.map((asset) => ({
        role: 'gallery' as const,
        asset,
      })),
      ...enterprise.attachments.map((asset) => ({
        role: 'attachment' as const,
        asset,
      })),
    ]
    const assetIds = assets.map(({ asset }) => asset.id)
    if (assetIds.length === 0) {
      await transaction
        .delete(enterpriseAssets)
        .where(eq(enterpriseAssets.enterpriseId, enterprise.id))
    } else {
      await transaction.delete(enterpriseAssets).where(
        sql`${enterpriseAssets.enterpriseId} = ${enterprise.id}
            and ${notInArray(enterpriseAssets.id, assetIds)}`,
      )
    }
    for (const { role, asset } of assets) {
      await transaction
        .insert(enterpriseAssets)
        .values({
          id: asset.id,
          enterpriseId: enterprise.id,
          objectId: asset.object.id,
          role,
          caption: asset.caption,
          sortOrder: asset.sortOrder,
          createdAt: new Date(enterprise.updatedAt),
          updatedAt: new Date(enterprise.updatedAt),
        })
        .onConflictDoUpdate({
          target: enterpriseAssets.id,
          set: {
            enterpriseId: enterprise.id,
            objectId: asset.object.id,
            role,
            caption: asset.caption,
            sortOrder: asset.sortOrder,
            updatedAt: new Date(enterprise.updatedAt),
          },
        })
    }

    await transaction
      .delete(enterpriseDocumentLinks)
      .where(eq(enterpriseDocumentLinks.enterpriseId, enterprise.id))
    if (enterprise.relatedDocumentIds.length > 0) {
      await transaction.insert(enterpriseDocumentLinks).values(
        enterprise.relatedDocumentIds.map((documentId, sortOrder) => ({
          id: crypto.randomUUID(),
          enterpriseId: enterprise.id,
          documentId,
          sortOrder,
          createdAt: new Date(enterprise.updatedAt),
        })),
      )
    }
  }

  const persistSector = async (
    transaction: Transaction,
    sector: EnterpriseDictionaryEntry,
  ): Promise<void> => {
    await transaction
      .insert(enterpriseSectors)
      .values({
        id: sector.id,
        title: sector.title,
        color: sector.color,
        isActive: sector.isActive,
        sortOrder: sector.sortOrder,
        createdAt: new Date(sector.createdAt),
        updatedAt: new Date(sector.updatedAt),
      })
      .onConflictDoUpdate({
        target: enterpriseSectors.id,
        set: {
          title: sector.title,
          color: sector.color,
          isActive: sector.isActive,
          sortOrder: sector.sortOrder,
          updatedAt: new Date(sector.updatedAt),
        },
      })
  }

  const persistOwnershipType = async (
    transaction: Transaction,
    ownershipType: EnterpriseOwnershipType,
  ): Promise<void> => {
    await transaction
      .insert(enterpriseOwnershipTypes)
      .values({
        id: ownershipType.id,
        title: ownershipType.title,
        isActive: ownershipType.isActive,
        sortOrder: ownershipType.sortOrder,
        createdAt: new Date(ownershipType.createdAt),
        updatedAt: new Date(ownershipType.updatedAt),
      })
      .onConflictDoUpdate({
        target: enterpriseOwnershipTypes.id,
        set: {
          title: ownershipType.title,
          isActive: ownershipType.isActive,
          sortOrder: ownershipType.sortOrder,
          updatedAt: new Date(ownershipType.updatedAt),
        },
      })
  }

  const saveEnterpriseResult = async (
    transaction: Transaction,
    result: EnterpriseMutationResult,
    action: Extract<
      Parameters<typeof createEnterpriseAuditEvent>[0],
      `enterprises-registry.enterprise.${string}`
    >,
    mutation: EnterprisesRegistryMutation,
  ): Promise<EnterpriseMutationResult> => {
    if (result.kind !== 'saved') {
      return result
    }
    await persistEnterprise(transaction, result.enterprise)
    await createAuditWriter(transaction).append(
      createEnterpriseAuditEvent(action, result.enterprise, mutation),
    )
    return result
  }

  const saveSectorResult = async (
    transaction: Transaction,
    result: SectorMutationResult,
    action: Parameters<typeof createSectorAuditEvent>[0],
    mutation: EnterprisesRegistryMutation,
  ): Promise<SectorMutationResult> => {
    if (result.kind !== 'saved') {
      return result
    }
    await persistSector(transaction, result.sector)
    await createAuditWriter(transaction).append(
      createSectorAuditEvent(action, result.sector, mutation),
    )
    return result
  }

  const saveOwnershipTypeResult = async (
    transaction: Transaction,
    result: OwnershipTypeMutationResult,
    action: Parameters<typeof createOwnershipTypeAuditEvent>[0],
    mutation: EnterprisesRegistryMutation,
  ): Promise<OwnershipTypeMutationResult> => {
    if (result.kind !== 'saved') {
      return result
    }
    await persistOwnershipType(transaction, result.ownershipType)
    await createAuditWriter(transaction).append(
      createOwnershipTypeAuditEvent(action, result.ownershipType, mutation),
    )
    return result
  }

  return {
    async listPublic(query) {
      return (await readRepository()).listPublic(query)
    },

    async findPublic(slug) {
      return (await readRepository()).findPublic(slug)
    },

    async publicFacets() {
      return (await readRepository()).publicFacets()
    },

    async resolveReferences(ids) {
      return (await readRepository()).resolveReferences(ids)
    },

    async listAdmin(query) {
      return (await readRepository()).listAdmin(query)
    },

    async findAdmin(id) {
      return (await readRepository()).findAdmin(id)
    },

    async statistics() {
      return (await readRepository()).statistics()
    },

    async create(status, input, mutation) {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        return saveEnterpriseResult(
          transaction,
          await repository.create(status, input, mutation),
          'enterprises-registry.enterprise.created',
          mutation,
        )
      })
    },

    async update(id, input, mutation) {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        return saveEnterpriseResult(
          transaction,
          await repository.update(id, input, mutation),
          'enterprises-registry.enterprise.updated',
          mutation,
        )
      })
    },

    async setStatus(id, status, mutation) {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        return saveEnterpriseResult(
          transaction,
          await repository.setStatus(id, status, mutation),
          status === 'active'
            ? 'enterprises-registry.enterprise.activated'
            : 'enterprises-registry.enterprise.deactivated',
          mutation,
        )
      })
    },

    async archive(id, mutation) {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        return saveEnterpriseResult(
          transaction,
          await repository.archive(id, mutation),
          'enterprises-registry.enterprise.archived',
          mutation,
        )
      })
    },

    async listSectors() {
      return (await readRepository()).listSectors()
    },

    async createSector(input, mutation) {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        return saveSectorResult(
          transaction,
          await repository.createSector(input, mutation),
          'enterprises-registry.sector.created',
          mutation,
        )
      })
    },

    async updateSector(id, input, mutation) {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        return saveSectorResult(
          transaction,
          await repository.updateSector(id, input, mutation),
          'enterprises-registry.sector.updated',
          mutation,
        )
      })
    },

    async setSectorState(id, isActive, mutation) {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        return saveSectorResult(
          transaction,
          await repository.setSectorState(id, isActive, mutation),
          isActive
            ? 'enterprises-registry.sector.activated'
            : 'enterprises-registry.sector.deactivated',
          mutation,
        )
      })
    },

    async reorderSectors(orderedIds, mutation): Promise<SectorReorderResult> {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await repository.reorderSectors(orderedIds, mutation)
        if (result.kind !== 'saved') {
          return result
        }
        for (const sector of result.sectors) {
          await persistSector(transaction, sector)
        }
        await createAuditWriter(transaction).append(
          createDictionaryReorderAuditEvent('sectors', orderedIds, mutation),
        )
        return result
      })
    },

    async listOwnershipTypes() {
      return (await readRepository()).listOwnershipTypes()
    },

    async createOwnershipType(input, mutation) {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        return saveOwnershipTypeResult(
          transaction,
          await repository.createOwnershipType(input, mutation),
          'enterprises-registry.ownership-type.created',
          mutation,
        )
      })
    },

    async updateOwnershipType(id, input, mutation) {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        return saveOwnershipTypeResult(
          transaction,
          await repository.updateOwnershipType(id, input, mutation),
          'enterprises-registry.ownership-type.updated',
          mutation,
        )
      })
    },

    async setOwnershipTypeState(id, isActive, mutation) {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        return saveOwnershipTypeResult(
          transaction,
          await repository.setOwnershipTypeState(id, isActive, mutation),
          isActive
            ? 'enterprises-registry.ownership-type.activated'
            : 'enterprises-registry.ownership-type.deactivated',
          mutation,
        )
      })
    },

    async reorderOwnershipTypes(
      orderedIds,
      mutation,
    ): Promise<OwnershipTypeReorderResult> {
      return database.transaction(async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await repository.reorderOwnershipTypes(
          orderedIds,
          mutation,
        )
        if (result.kind !== 'saved') {
          return result
        }
        for (const ownershipType of result.ownershipTypes) {
          await persistOwnershipType(transaction, ownershipType)
        }
        await createAuditWriter(transaction).append(
          createDictionaryReorderAuditEvent(
            'ownership-types',
            orderedIds,
            mutation,
          ),
        )
        return result
      })
    },
  }
}
