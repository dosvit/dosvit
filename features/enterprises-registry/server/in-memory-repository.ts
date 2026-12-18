import type {
  EnterpriseAsset,
  EnterpriseAssetWrite,
  EnterpriseDetail,
  EnterpriseDictionaryEntry,
  EnterpriseFacets,
  EnterpriseOffering,
  EnterpriseOwnershipType,
  EnterpriseReference,
  EnterpriseStatistics,
  EnterpriseStoredObject,
  EnterpriseSummary,
  EnterpriseWrite,
} from '@dosvit/contracts/enterprises-registry'

import { enterprisesRegistryFeatureDefinition } from '../definition'
import type {
  EnterpriseAdminListQuery,
  EnterpriseListQuery,
  EnterpriseMutationResult,
  EnterprisesRegistryAuditEvent,
  EnterprisesRegistryAuditWriter,
  EnterprisesRegistryRepositorySeed,
  InMemoryEnterprisesRegistryRepository,
  OwnershipTypeMutationResult,
  SectorMutationResult,
} from './repository'
import {
  createDictionaryReorderAuditEvent,
  createEnterpriseAuditEvent,
  createOwnershipTypeAuditEvent,
  createSectorAuditEvent,
} from './repository'

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

const cloneSector = (
  sector: EnterpriseDictionaryEntry,
): EnterpriseDictionaryEntry => ({ ...sector })

const cloneOwnershipType = (
  ownershipType: EnterpriseOwnershipType,
): EnterpriseOwnershipType => ({ ...ownershipType })

const cloneEnterprise = (enterprise: EnterpriseDetail): EnterpriseDetail => ({
  ...enterprise,
  sector: cloneSector(enterprise.sector),
  ownershipType: cloneOwnershipType(enterprise.ownershipType),
  phones: [...enterprise.phones],
  emails: [...enterprise.emails],
  address: { ...enterprise.address },
  schedule: enterprise.schedule.map((entry) => ({ ...entry })),
  offerings: enterprise.offerings.map((offering) => ({ ...offering })),
  mainImage: enterprise.mainImage
    ? { ...enterprise.mainImage, object: { ...enterprise.mainImage.object } }
    : null,
  gallery: enterprise.gallery.map((asset) => ({
    ...asset,
    object: { ...asset.object },
  })),
  attachments: enterprise.attachments.map((asset) => ({
    ...asset,
    object: { ...asset.object },
  })),
  relatedDocumentIds: [...enterprise.relatedDocumentIds],
  relatedDocuments: enterprise.relatedDocuments.map((document) => ({
    ...document,
    type: { ...document.type },
  })),
})

const compareDictionaries = (
  left: EnterpriseDictionaryEntry | EnterpriseOwnershipType,
  right: EnterpriseDictionaryEntry | EnterpriseOwnershipType,
): number =>
  left.sortOrder - right.sortOrder ||
  ukrainianCollator.compare(left.title, right.title) ||
  left.id.localeCompare(right.id)

const compareEnterprises = (
  left: EnterpriseDetail,
  right: EnterpriseDetail,
): number =>
  ukrainianCollator.compare(left.title, right.title) ||
  left.id.localeCompare(right.id)

const toSummary = (enterprise: EnterpriseDetail): EnterpriseSummary => ({
  id: enterprise.id,
  slug: enterprise.slug,
  title: enterprise.title,
  status: enterprise.status,
  publicPath: enterprise.publicPath,
  sector: cloneSector(enterprise.sector),
  ownershipType: cloneOwnershipType(enterprise.ownershipType),
  propertyType: enterprise.propertyType,
  edrpou: enterprise.edrpou,
  employeeCount: enterprise.employeeCount,
  managerName: enterprise.managerName,
  locality: enterprise.locality,
  territorialUnitId: enterprise.territorialUnitId,
  latitude: enterprise.latitude,
  longitude: enterprise.longitude,
  mainImage: enterprise.mainImage
    ? { ...enterprise.mainImage, object: { ...enterprise.mainImage.object } }
    : null,
  updatedAt: enterprise.updatedAt,
})

const toPublicSummary = (enterprise: EnterpriseDetail): EnterpriseSummary => {
  const summary = toSummary(enterprise)
  return summary.mainImage?.object.imageUrl === null
    ? { ...summary, mainImage: null }
    : summary
}

const matchesSearch = (
  enterprise: EnterpriseDetail,
  search: string | undefined,
): boolean => {
  const query = search?.trim().toLocaleLowerCase('uk-UA')
  if (!query) {
    return true
  }
  return [enterprise.title, enterprise.edrpou]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('uk-UA')
    .includes(query)
}

const matchesFilters = (
  enterprise: EnterpriseDetail,
  query: EnterpriseListQuery,
): boolean =>
  matchesSearch(enterprise, query.search) &&
  (query.sectorIds.length === 0 ||
    query.sectorIds.includes(enterprise.sector.id)) &&
  (query.ownershipTypeIds.length === 0 ||
    query.ownershipTypeIds.includes(enterprise.ownershipType.id)) &&
  (query.territorialUnitIds.length === 0 ||
    query.territorialUnitIds.includes(enterprise.territorialUnitId))

const statisticsFor = (
  enterprises: readonly EnterpriseDetail[],
): EnterpriseStatistics => ({
  active: enterprises.filter((enterprise) => enterprise.status === 'active')
    .length,
  total: enterprises.length,
  employees: enterprises
    .filter((enterprise) => enterprise.status === 'active')
    .reduce((sum, enterprise) => sum + (enterprise.employeeCount ?? 0), 0),
})

const toPublicDetail = (enterprise: EnterpriseDetail): EnterpriseDetail => ({
  ...cloneEnterprise(enterprise),
  mainImage:
    enterprise.mainImage?.object.imageUrl === null
      ? null
      : enterprise.mainImage
        ? {
            ...enterprise.mainImage,
            object: { ...enterprise.mainImage.object },
          }
        : null,
  gallery: enterprise.gallery
    .filter((asset) => asset.object.imageUrl !== null)
    .map((asset) => ({ ...asset, object: { ...asset.object } })),
  attachments: enterprise.attachments
    .filter((asset) => asset.object.downloadUrl !== null)
    .map((asset) => ({ ...asset, object: { ...asset.object } })),
  offerings: enterprise.offerings
    .filter((offering) => offering.status === 'active')
    .sort(
      (left, right) =>
        left.sortOrder - right.sortOrder ||
        ukrainianCollator.compare(left.title, right.title) ||
        left.id.localeCompare(right.id),
    )
    .map((offering) => ({ ...offering })),
})

const nextOfferings = (
  input: EnterpriseWrite,
  current: EnterpriseDetail | null,
  timestamp: string,
): readonly EnterpriseOffering[] => {
  const existing = new Map(
    (current?.offerings ?? []).map((offering) => [offering.id, offering]),
  )
  return input.offerings.map((offering) => {
    const id = offering.id ?? crypto.randomUUID()
    return {
      ...offering,
      id,
      createdAt: existing.get(id)?.createdAt ?? timestamp,
      updatedAt: timestamp,
    }
  })
}

const nestedIdsAreUnique = (input: EnterpriseWrite): boolean => {
  const scheduleIds = input.schedule
    .map((entry) => entry.id)
    .filter((id): id is string => id !== undefined)
  const offeringIds = input.offerings
    .map((entry) => entry.id)
    .filter((id): id is string => id !== undefined)
  const assetIds = [
    ...(input.mainImage ? [input.mainImage] : []),
    ...input.gallery,
    ...input.attachments,
  ].flatMap((asset) => (asset.id === undefined ? [] : [asset.id]))
  return (
    new Set(scheduleIds).size === scheduleIds.length &&
    new Set(offeringIds).size === offeringIds.length &&
    new Set(assetIds).size === assetIds.length
  )
}

type EnterpriseAssetRole = 'main-image' | 'gallery' | 'attachment'

type ResolvedEnterpriseAssets = {
  readonly mainImage: EnterpriseAsset | null
  readonly gallery: readonly EnterpriseAsset[]
  readonly attachments: readonly EnterpriseAsset[]
}

const currentAssets = (
  enterprise: EnterpriseDetail | null,
): ReadonlyMap<
  string,
  { readonly role: EnterpriseAssetRole; readonly asset: EnterpriseAsset }
> => {
  const assets = new Map<
    string,
    { readonly role: EnterpriseAssetRole; readonly asset: EnterpriseAsset }
  >()
  if (!enterprise) return assets
  if (enterprise.mainImage) {
    assets.set(enterprise.mainImage.id, {
      role: 'main-image',
      asset: enterprise.mainImage,
    })
  }
  for (const asset of enterprise.gallery) {
    assets.set(asset.id, { role: 'gallery', asset })
  }
  for (const asset of enterprise.attachments) {
    assets.set(asset.id, { role: 'attachment', asset })
  }
  return assets
}

const resolveAssets = (
  input: EnterpriseWrite,
  current: EnterpriseDetail | null,
  resolveObject: (
    objectId: string,
    imageOnly: boolean,
  ) => EnterpriseStoredObject | 'not-ready',
): ResolvedEnterpriseAssets | 'object-not-ready' | 'invalid-state' => {
  const existing = currentAssets(current)
  const usedRelationIds = new Set<string>()
  const usedObjectIds = new Set<string>()

  const resolve = (
    value: EnterpriseAssetWrite,
    role: EnterpriseAssetRole,
  ): EnterpriseAsset | 'object-not-ready' | 'invalid-state' => {
    const relation = value.id ? existing.get(value.id) : undefined
    if (
      (value.id && (!relation || usedRelationIds.has(value.id))) ||
      usedObjectIds.has(value.objectId)
    ) {
      return 'invalid-state'
    }
    if (value.id) usedRelationIds.add(value.id)
    usedObjectIds.add(value.objectId)

    if (
      relation?.role === role &&
      relation.asset.object.id === value.objectId
    ) {
      return {
        ...relation.asset,
        caption: value.caption,
        sortOrder: value.sortOrder,
        object: { ...relation.asset.object },
      }
    }

    const object = resolveObject(value.objectId, role !== 'attachment')
    if (object === 'not-ready') return 'object-not-ready'
    return {
      id: value.id ?? crypto.randomUUID(),
      object: { ...object },
      caption: value.caption,
      sortOrder: value.sortOrder,
    }
  }

  const mainImage = input.mainImage
    ? resolve(input.mainImage, 'main-image')
    : null
  if (mainImage === 'object-not-ready' || mainImage === 'invalid-state') {
    return mainImage
  }
  const collect = (
    values: readonly EnterpriseAssetWrite[],
    role: Extract<EnterpriseAssetRole, 'gallery' | 'attachment'>,
  ): readonly EnterpriseAsset[] | 'object-not-ready' | 'invalid-state' => {
    const assets: EnterpriseAsset[] = []
    for (const value of values) {
      const asset = resolve(value, role)
      if (asset === 'object-not-ready' || asset === 'invalid-state') {
        return asset
      }
      assets.push(asset)
    }
    return assets
  }
  const gallery = collect(input.gallery, 'gallery')
  const attachments = collect(input.attachments, 'attachment')
  if (gallery === 'object-not-ready' || gallery === 'invalid-state') {
    return gallery
  }
  if (attachments === 'object-not-ready' || attachments === 'invalid-state') {
    return attachments
  }
  return { mainImage, gallery, attachments }
}

const buildEnterprise = (
  id: string,
  status: EnterpriseDetail['status'],
  input: EnterpriseWrite,
  sector: EnterpriseDictionaryEntry,
  ownershipType: EnterpriseOwnershipType,
  timestamp: string,
  current: EnterpriseDetail | null,
  assets: ResolvedEnterpriseAssets,
): EnterpriseDetail => ({
  id,
  slug: input.slug,
  title: input.title,
  status,
  publicPath: `${enterprisesRegistryFeatureDefinition.publicPath}/${input.slug}`,
  sector: cloneSector(sector),
  ownershipType: cloneOwnershipType(ownershipType),
  propertyType: input.propertyType,
  edrpou: input.edrpou,
  employeeCount: input.employeeCount,
  managerName: input.managerName,
  locality: input.address.locality,
  territorialUnitId: input.address.territorialUnitId,
  latitude: input.address.latitude,
  longitude: input.address.longitude,
  description: input.description,
  phones: [...input.phones],
  emails: [...input.emails],
  website: input.website,
  address: { ...input.address },
  schedule: input.schedule.map((entry) => ({
    ...entry,
    id: entry.id ?? crypto.randomUUID(),
  })),
  offerings: [...nextOfferings(input, current, timestamp)],
  mainImage: assets.mainImage,
  gallery: [...assets.gallery],
  attachments: [...assets.attachments],
  relatedDocumentIds: [...input.relatedDocumentIds],
  relatedDocuments: [],
  createdAt: current?.createdAt ?? timestamp,
  updatedAt: timestamp,
  publishedAt: status === 'active' ? (current?.publishedAt ?? timestamp) : null,
  archivedAt: status === 'archived' ? timestamp : null,
})

const facetValues = (
  enterprises: readonly EnterpriseDetail[],
  select: (enterprise: EnterpriseDetail) => {
    readonly id: string
    readonly label: string
  },
): EnterpriseFacets['sectors'] => {
  const values = new Map<string, { label: string; count: number }>()
  for (const enterprise of enterprises) {
    const selected = select(enterprise)
    const current = values.get(selected.id)
    values.set(selected.id, {
      label: current?.label ?? selected.label,
      count: (current?.count ?? 0) + 1,
    })
  }
  return [...values]
    .map(([id, value]) => ({ id, ...value }))
    .sort(
      (left, right) =>
        ukrainianCollator.compare(left.label, right.label) ||
        left.id.localeCompare(right.id),
    )
}

/**
 * This repository keeps the complete municipality registry in memory so its
 * tests exercise visibility, dictionary selection, and audit ordering without
 * substituting mocks for domain behavior.
 */
export const createInMemoryEnterprisesRegistryRepository = (
  seed: EnterprisesRegistryRepositorySeed = {},
  appendAuditEvent?: EnterprisesRegistryAuditWriter['append'],
): InMemoryEnterprisesRegistryRepository => {
  const sectors = new Map(
    (seed.sectors ?? []).map((sector) => [sector.id, cloneSector(sector)]),
  )
  const ownershipTypes = new Map(
    (seed.ownershipTypes ?? []).map((ownershipType) => [
      ownershipType.id,
      cloneOwnershipType(ownershipType),
    ]),
  )
  const enterprises = new Map(
    (seed.enterprises ?? []).map((enterprise) => [
      enterprise.id,
      cloneEnterprise(enterprise),
    ]),
  )
  const storedObjects = new Map(
    (seed.storedObjects ?? []).map((object) => [object.id, { ...object }]),
  )
  const resolveObject = (
    objectId: string,
    imageOnly: boolean,
  ): EnterpriseStoredObject | 'not-ready' => {
    const object = storedObjects.get(objectId)
    if (
      !object ||
      object.state !== 'ready' ||
      object.ownerFeature !== enterprisesRegistryFeatureDefinition.key ||
      (seed.municipalityId !== undefined &&
        object.municipalityId !== seed.municipalityId) ||
      (imageOnly && !object.mediaType.startsWith('image/'))
    ) {
      return 'not-ready'
    }
    return {
      id: object.id,
      originalName: object.originalName,
      mediaType: object.mediaType,
      sizeBytes: object.sizeBytes,
      downloadUrl: object.downloadUrl,
      imageUrl: object.imageUrl,
    }
  }
  const auditEvents: EnterprisesRegistryAuditEvent[] = []

  const recordAudit = async (
    event: EnterprisesRegistryAuditEvent,
  ): Promise<void> => {
    await appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const validateWrite = (
    id: string | null,
    input: EnterpriseWrite,
  ):
    | {
        readonly sector: EnterpriseDictionaryEntry
        readonly ownershipType: EnterpriseOwnershipType
        readonly assets: ResolvedEnterpriseAssets
      }
    | EnterpriseMutationResult => {
    if (
      [...enterprises.values()].some(
        (enterprise) => enterprise.id !== id && enterprise.slug === input.slug,
      )
    ) {
      return { kind: 'slug-conflict' }
    }
    if (!nestedIdsAreUnique(input)) {
      return { kind: 'invalid-state' }
    }
    const scheduleIds = new Set(
      input.schedule
        .map((entry) => entry.id)
        .filter((entryId): entryId is string => entryId !== undefined),
    )
    const offeringIds = new Set(
      input.offerings
        .map((offering) => offering.id)
        .filter((offeringId): offeringId is string => offeringId !== undefined),
    )
    const assetIds = new Set(
      [
        ...(input.mainImage ? [input.mainImage] : []),
        ...input.gallery,
        ...input.attachments,
      ].flatMap((asset) => (asset.id === undefined ? [] : [asset.id])),
    )
    const stealsNestedRecord = [...enterprises.values()].some(
      (enterprise) =>
        enterprise.id !== id &&
        (enterprise.schedule.some((entry) => scheduleIds.has(entry.id)) ||
          enterprise.offerings.some((offering) =>
            offeringIds.has(offering.id),
          ) ||
          [...currentAssets(enterprise).keys()].some((assetId) =>
            assetIds.has(assetId),
          )),
    )
    if (stealsNestedRecord) {
      return { kind: 'invalid-state' }
    }
    const sector = sectors.get(input.sectorId)
    const ownershipType = ownershipTypes.get(input.ownershipTypeId)
    if (!sector || !ownershipType) {
      return { kind: 'dictionary-not-found' }
    }

    const current = id ? (enterprises.get(id) ?? null) : null
    const selectsInactiveSector =
      !sector.isActive && current?.sector.id !== sector.id
    const selectsInactiveOwnership =
      !ownershipType.isActive && current?.ownershipType.id !== ownershipType.id
    if (selectsInactiveSector || selectsInactiveOwnership) {
      return { kind: 'dictionary-inactive' }
    }
    const assets = resolveAssets(input, current, resolveObject)
    if (assets === 'object-not-ready' || assets === 'invalid-state') {
      return { kind: assets }
    }
    return { sector, ownershipType, assets }
  }

  const saveEnterprise = async (
    enterprise: EnterpriseDetail,
    action: Extract<
      EnterprisesRegistryAuditEvent['action'],
      `enterprises-registry.enterprise.${string}`
    >,
    mutation: Parameters<typeof createEnterpriseAuditEvent>[2],
  ): Promise<EnterpriseMutationResult> => {
    const auditEvent = createEnterpriseAuditEvent(action, enterprise, mutation)
    await recordAudit(auditEvent)
    enterprises.set(enterprise.id, cloneEnterprise(enterprise))
    return { kind: 'saved', enterprise: cloneEnterprise(enterprise) }
  }

  return {
    async listPublic(query) {
      const filtered = [...enterprises.values()]
        .filter(
          (enterprise) =>
            enterprise.status === 'active' && matchesFilters(enterprise, query),
        )
        .sort(compareEnterprises)
      const offset = (query.page - 1) * query.pageSize
      return {
        items: filtered
          .slice(offset, offset + query.pageSize)
          .map(toPublicSummary),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findPublic(slug) {
      const enterprise = [...enterprises.values()].find(
        (candidate) => candidate.slug === slug && candidate.status === 'active',
      )
      return enterprise ? toPublicDetail(enterprise) : null
    },

    async publicFacets() {
      const visible = [...enterprises.values()].filter(
        (enterprise) => enterprise.status === 'active',
      )
      return {
        sectors: facetValues(visible, (enterprise) => ({
          id: enterprise.sector.id,
          label: enterprise.sector.title,
        })),
        ownershipTypes: facetValues(visible, (enterprise) => ({
          id: enterprise.ownershipType.id,
          label: enterprise.ownershipType.title,
        })),
        territorialUnits: facetValues(visible, (enterprise) => ({
          id: enterprise.territorialUnitId,
          label: enterprise.locality,
        })),
      }
    },

    async resolveReferences(ids) {
      const requestedIds = new Set(ids)
      return [...enterprises.values()]
        .filter((enterprise) => requestedIds.has(enterprise.id))
        .sort(compareEnterprises)
        .map(
          (enterprise): EnterpriseReference => ({
            id: enterprise.id,
            slug: enterprise.slug,
            title: enterprise.title,
            status: enterprise.status,
            publicPath: enterprise.publicPath,
          }),
        )
    },

    async listAdmin(query: EnterpriseAdminListQuery) {
      const all = [...enterprises.values()]
      const filtered = all
        .filter(
          (enterprise) =>
            matchesFilters(enterprise, query) &&
            (query.statuses.length === 0 ||
              query.statuses.includes(enterprise.status)),
        )
        .sort(compareEnterprises)
      const offset = (query.page - 1) * query.pageSize
      return {
        items: filtered.slice(offset, offset + query.pageSize).map(toSummary),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
        statistics: statisticsFor(all),
      }
    },

    async findAdmin(id) {
      const enterprise = enterprises.get(id)
      return enterprise ? cloneEnterprise(enterprise) : null
    },

    async statistics() {
      return statisticsFor([...enterprises.values()])
    },

    async create(status, input, mutation) {
      const validation = validateWrite(null, input)
      if (!('sector' in validation)) {
        return validation
      }
      const timestamp = mutation.occurredAt.toISOString()
      const enterprise = buildEnterprise(
        crypto.randomUUID(),
        status,
        input,
        validation.sector,
        validation.ownershipType,
        timestamp,
        null,
        validation.assets,
      )
      return saveEnterprise(
        enterprise,
        'enterprises-registry.enterprise.created',
        mutation,
      )
    },

    async update(id, input, mutation) {
      const current = enterprises.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.status === 'archived') {
        return { kind: 'invalid-state' }
      }
      const validation = validateWrite(id, input)
      if (!('sector' in validation)) {
        return validation
      }
      const enterprise = buildEnterprise(
        id,
        current.status,
        input,
        validation.sector,
        validation.ownershipType,
        mutation.occurredAt.toISOString(),
        current,
        validation.assets,
      )
      return saveEnterprise(
        enterprise,
        'enterprises-registry.enterprise.updated',
        mutation,
      )
    },

    async setStatus(id, status, mutation) {
      const current = enterprises.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.status === 'archived') {
        return { kind: 'invalid-state' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const enterprise: EnterpriseDetail = {
        ...cloneEnterprise(current),
        status,
        updatedAt: timestamp,
        publishedAt:
          status === 'active' ? (current.publishedAt ?? timestamp) : null,
      }
      return saveEnterprise(
        enterprise,
        status === 'active'
          ? 'enterprises-registry.enterprise.activated'
          : 'enterprises-registry.enterprise.deactivated',
        mutation,
      )
    },

    async archive(id, mutation) {
      const current = enterprises.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.status === 'archived') {
        return { kind: 'invalid-state' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const enterprise: EnterpriseDetail = {
        ...cloneEnterprise(current),
        status: 'archived',
        updatedAt: timestamp,
        publishedAt: null,
        archivedAt: timestamp,
      }
      return saveEnterprise(
        enterprise,
        'enterprises-registry.enterprise.archived',
        mutation,
      )
    },

    async listSectors() {
      return [...sectors.values()].sort(compareDictionaries).map(cloneSector)
    },

    async createSector(input, mutation) {
      const duplicate = [...sectors.values()].some(
        (sector) =>
          sector.title.localeCompare(input.title, 'uk-UA', {
            sensitivity: 'base',
          }) === 0,
      )
      if (duplicate) {
        return { kind: 'title-conflict' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const sector: EnterpriseDictionaryEntry = {
        id: crypto.randomUUID(),
        title: input.title,
        color: input.color,
        isActive: true,
        sortOrder:
          Math.max(0, ...[...sectors.values()].map((item) => item.sortOrder)) +
          10,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      await recordAudit(
        createSectorAuditEvent(
          'enterprises-registry.sector.created',
          sector,
          mutation,
        ),
      )
      sectors.set(sector.id, cloneSector(sector))
      return { kind: 'saved', sector: cloneSector(sector) }
    },

    async updateSector(id, input, mutation): Promise<SectorMutationResult> {
      const current = sectors.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const duplicate = [...sectors.values()].some(
        (sector) =>
          sector.id !== id &&
          sector.title.localeCompare(input.title, 'uk-UA', {
            sensitivity: 'base',
          }) === 0,
      )
      if (duplicate) {
        return { kind: 'title-conflict' }
      }
      const sector = {
        ...current,
        ...input,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createSectorAuditEvent(
          'enterprises-registry.sector.updated',
          sector,
          mutation,
        ),
      )
      sectors.set(id, cloneSector(sector))
      return { kind: 'saved', sector: cloneSector(sector) }
    },

    async setSectorState(id, isActive, mutation) {
      const current = sectors.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const sector = {
        ...current,
        isActive,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createSectorAuditEvent(
          isActive
            ? 'enterprises-registry.sector.activated'
            : 'enterprises-registry.sector.deactivated',
          sector,
          mutation,
        ),
      )
      sectors.set(id, cloneSector(sector))
      return { kind: 'saved', sector: cloneSector(sector) }
    },

    async reorderSectors(orderedIds, mutation) {
      if (
        orderedIds.length !== sectors.size ||
        new Set(orderedIds).size !== sectors.size ||
        orderedIds.some((id) => !sectors.has(id))
      ) {
        return { kind: 'order-conflict' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const reordered = orderedIds.map((id, index) => {
        const sector = sectors.get(id)
        if (!sector) {
          throw new Error(`Validated sector ${id} disappeared during reorder.`)
        }
        return {
          ...sector,
          sortOrder: (index + 1) * 10,
          updatedAt: timestamp,
        }
      })
      await recordAudit(
        createDictionaryReorderAuditEvent('sectors', orderedIds, mutation),
      )
      for (const sector of reordered) {
        sectors.set(sector.id, cloneSector(sector))
      }
      return { kind: 'saved', sectors: reordered.map(cloneSector) }
    },

    async listOwnershipTypes() {
      return [...ownershipTypes.values()]
        .sort(compareDictionaries)
        .map(cloneOwnershipType)
    },

    async createOwnershipType(input, mutation) {
      const duplicate = [...ownershipTypes.values()].some(
        (ownershipType) =>
          ownershipType.title.localeCompare(input.title, 'uk-UA', {
            sensitivity: 'base',
          }) === 0,
      )
      if (duplicate) {
        return { kind: 'title-conflict' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const ownershipType: EnterpriseOwnershipType = {
        id: crypto.randomUUID(),
        title: input.title,
        isActive: true,
        sortOrder:
          Math.max(
            0,
            ...[...ownershipTypes.values()].map((item) => item.sortOrder),
          ) + 10,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      await recordAudit(
        createOwnershipTypeAuditEvent(
          'enterprises-registry.ownership-type.created',
          ownershipType,
          mutation,
        ),
      )
      ownershipTypes.set(ownershipType.id, cloneOwnershipType(ownershipType))
      return {
        kind: 'saved',
        ownershipType: cloneOwnershipType(ownershipType),
      }
    },

    async updateOwnershipType(
      id,
      input,
      mutation,
    ): Promise<OwnershipTypeMutationResult> {
      const current = ownershipTypes.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const duplicate = [...ownershipTypes.values()].some(
        (ownershipType) =>
          ownershipType.id !== id &&
          ownershipType.title.localeCompare(input.title, 'uk-UA', {
            sensitivity: 'base',
          }) === 0,
      )
      if (duplicate) {
        return { kind: 'title-conflict' }
      }
      const ownershipType = {
        ...current,
        ...input,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createOwnershipTypeAuditEvent(
          'enterprises-registry.ownership-type.updated',
          ownershipType,
          mutation,
        ),
      )
      ownershipTypes.set(id, cloneOwnershipType(ownershipType))
      return {
        kind: 'saved',
        ownershipType: cloneOwnershipType(ownershipType),
      }
    },

    async setOwnershipTypeState(id, isActive, mutation) {
      const current = ownershipTypes.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const ownershipType = {
        ...current,
        isActive,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createOwnershipTypeAuditEvent(
          isActive
            ? 'enterprises-registry.ownership-type.activated'
            : 'enterprises-registry.ownership-type.deactivated',
          ownershipType,
          mutation,
        ),
      )
      ownershipTypes.set(id, cloneOwnershipType(ownershipType))
      return {
        kind: 'saved',
        ownershipType: cloneOwnershipType(ownershipType),
      }
    },

    async reorderOwnershipTypes(orderedIds, mutation) {
      if (
        orderedIds.length !== ownershipTypes.size ||
        new Set(orderedIds).size !== ownershipTypes.size ||
        orderedIds.some((id) => !ownershipTypes.has(id))
      ) {
        return { kind: 'order-conflict' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const reordered = orderedIds.map((id, index) => {
        const ownershipType = ownershipTypes.get(id)
        if (!ownershipType) {
          throw new Error(
            `Validated ownership type ${id} disappeared during reorder.`,
          )
        }
        return {
          ...ownershipType,
          sortOrder: (index + 1) * 10,
          updatedAt: timestamp,
        }
      })
      await recordAudit(
        createDictionaryReorderAuditEvent(
          'ownership-types',
          orderedIds,
          mutation,
        ),
      )
      for (const ownershipType of reordered) {
        ownershipTypes.set(ownershipType.id, cloneOwnershipType(ownershipType))
      }
      return {
        kind: 'saved',
        ownershipTypes: reordered.map(cloneOwnershipType),
      }
    },

    listAuditEvents() {
      return structuredClone(auditEvents)
    },
  }
}
