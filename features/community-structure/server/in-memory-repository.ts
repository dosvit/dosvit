import type {
  CommunityStructureDictionary,
  CommunityStructureDictionaryKind,
  CommunityStructureStatistics,
  CommunityStructureStoredObject,
  CommunityStructureUnitFileWrite,
  CommunityStructureUnitWrite,
} from '@dosvit/contracts/community-structure'

import { buildCommunityStructureTree } from './public-tree'
import {
  type CommunityStructureAdminListQuery,
  type CommunityStructureAuditEvent,
  type CommunityStructureAuditWriter,
  type CommunityStructureDictionaryMutationResult,
  type CommunityStructureMutationResult,
  type CommunityStructureRepositorySeed,
  copyStoredCommunityStructureUnit,
  createCommunityStructureAuditEvent,
  createCommunityStructureDictionaryAuditEvent,
  type InMemoryCommunityStructureRepository,
} from './repository'
import {
  type CommunityStructureDictionaryMaps,
  communityStructureUnitLabel,
  communityStructureUnitPosition,
  compareStoredUnits,
  type StoredCommunityStructureUnit,
  type StoredCommunityStructureUnitFile,
  type StoredElectedTerm,
  toAdminDetail,
  toAdminItem,
  toPublicDetail,
  toUnitReference,
} from './unit-model'
import { validateCommunityStructureWrite } from './unit-validation'

const statisticsFor = (
  units: readonly StoredCommunityStructureUnit[],
): CommunityStructureStatistics => ({
  person: {
    active: units.filter(
      (unit) => unit.kind === 'person' && unit.status === 'active',
    ).length,
    total: units.filter((unit) => unit.kind === 'person').length,
  },
  department: {
    active: units.filter(
      (unit) => unit.kind === 'department' && unit.status === 'active',
    ).length,
    total: units.filter((unit) => unit.kind === 'department').length,
  },
})

const storedTerms = (
  input: Extract<CommunityStructureUnitWrite, { kind: 'person' }>,
): readonly StoredElectedTerm[] =>
  input.electedTerms.map((term) => ({
    id: term.id ?? crypto.randomUUID(),
    role: term.role,
    title: term.title,
    officeStatus: term.officeStatus,
    startsOn: term.startsOn,
    endsOn: term.endsOn,
    displayAfterEnd: term.displayAfterEnd,
    convocation: term.convocation,
    districtNumber: term.districtNumber,
    districtAddresses: [...term.districtAddresses],
    partyId: term.partyId,
    commissionId: term.commissionId,
  }))

type ResolveWriteResult =
  | { readonly kind: 'ready'; readonly unit: StoredCommunityStructureUnit }
  | {
      readonly kind:
        | 'reference-not-found'
        | 'object-not-ready'
        | 'nested-id-conflict'
    }

const dictionaryValues = (
  kind: CommunityStructureDictionaryKind,
  parties: Map<string, CommunityStructureDictionary>,
  commissions: Map<string, CommunityStructureDictionary>,
): Map<string, CommunityStructureDictionary> =>
  kind === 'party' ? parties : commissions

const storedFiles = (
  values: readonly CommunityStructureUnitFileWrite[],
  current: readonly StoredCommunityStructureUnitFile[],
  resolveObject: (
    objectId: string,
    imageOnly: boolean,
  ) => CommunityStructureStoredObject | 'not-found' | 'not-ready',
):
  | readonly StoredCommunityStructureUnitFile[]
  | 'object-not-ready'
  | 'nested-id-conflict' => {
  const existingIds = new Set(current.map((item) => item.id))
  const desiredIds = new Set<string>()
  const result: StoredCommunityStructureUnitFile[] = []
  for (const value of values) {
    if (
      (value.id && (!existingIds.has(value.id) || desiredIds.has(value.id))) ||
      result.some(
        (item) =>
          item.object.id === value.objectId ||
          item.sortOrder === value.sortOrder,
      )
    ) {
      return 'nested-id-conflict'
    }
    const object = resolveObject(value.objectId, false)
    if (object === 'not-found' || object === 'not-ready') {
      return 'object-not-ready'
    }
    const id = value.id ?? crypto.randomUUID()
    desiredIds.add(id)
    result.push({
      id,
      object,
      title: value.title,
      sortOrder: value.sortOrder,
    })
  }
  return result
}

const storedUnit = (
  id: string,
  input: CommunityStructureUnitWrite,
  createdAt: string,
  updatedAt: string,
  current: StoredCommunityStructureUnit | null,
  resolveObject: (
    objectId: string,
    imageOnly: boolean,
  ) => CommunityStructureStoredObject | 'not-found' | 'not-ready',
  dictionaries: CommunityStructureDictionaryMaps,
): ResolveWriteResult => {
  const photo = input.photoObjectId
    ? resolveObject(input.photoObjectId, true)
    : null
  if (photo === 'not-found' || photo === 'not-ready') {
    return { kind: 'object-not-ready' }
  }
  const files = storedFiles(input.files, current?.files ?? [], resolveObject)
  const reports = storedFiles(
    input.reports,
    current?.reports ?? [],
    resolveObject,
  )
  if (files === 'object-not-ready' || reports === 'object-not-ready') {
    return { kind: 'object-not-ready' }
  }
  if (files === 'nested-id-conflict' || reports === 'nested-id-conflict') {
    return { kind: 'nested-id-conflict' }
  }
  if (
    input.kind === 'person' &&
    input.electedTerms.some(
      (term) =>
        (term.partyId !== null && !dictionaries.parties.has(term.partyId)) ||
        (term.commissionId !== null &&
          !dictionaries.commissions.has(term.commissionId)),
    )
  ) {
    return { kind: 'reference-not-found' }
  }
  const media = {
    photo,
    files,
    reports,
    relatedDocumentIds: [...input.relatedDocumentIds],
  }
  if (input.kind === 'department') {
    return {
      kind: 'ready',
      unit: {
        ...input,
        ...media,
        id,
        phones: [...input.phones],
        emails: [...input.emails],
        websites: [...input.websites],
        addressData: input.addressData ? { ...input.addressData } : null,
        schedule: input.schedule.map((entry) => ({ ...entry })),
        createdAt,
        updatedAt,
      },
    }
  }
  return {
    kind: 'ready',
    unit: {
      ...input,
      ...media,
      id,
      phones: [...input.phones],
      emails: [...input.emails],
      websites: [...input.websites],
      addressData: input.addressData ? { ...input.addressData } : null,
      schedule: input.schedule.map((entry) => ({ ...entry })),
      activities: input.activities.map((activity) => ({ ...activity })),
      authorities: [...input.authorities],
      electedTerms: storedTerms(input),
      createdAt,
      updatedAt,
    },
  }
}

const includesSearch = (
  unit: StoredCommunityStructureUnit,
  search: string | undefined,
): boolean => {
  const query = search?.trim().toLocaleLowerCase('uk-UA')
  if (!query) {
    return true
  }
  return [
    communityStructureUnitLabel(unit),
    communityStructureUnitPosition(unit),
    unit.kind === 'department' ? unit.description : null,
    unit.kind === 'department' ? unit.edrpou : null,
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('uk-UA')
    .includes(query)
}

/**
 * The in-memory adapter exercises the same domain rules as PostgreSQL without
 * hiding them behind mocks. It is intentionally scoped to this feature.
 */
export const createInMemoryCommunityStructureRepository = (
  seed: CommunityStructureRepositorySeed = {},
  appendAuditEvent?: CommunityStructureAuditWriter['append'],
): InMemoryCommunityStructureRepository => {
  const units = new Map(
    (seed.units ?? []).map((unit) => [
      unit.id,
      copyStoredCommunityStructureUnit(unit),
    ]),
  )
  const parties = new Map(
    (seed.parties ?? []).map((value) => [value.id, { ...value }]),
  )
  const commissions = new Map(
    (seed.commissions ?? []).map((value) => [value.id, { ...value }]),
  )
  const dictionaries: CommunityStructureDictionaryMaps = {
    parties,
    commissions,
  }
  const storedObjects = new Map(
    (seed.storedObjects ?? []).map((object) => [object.id, { ...object }]),
  )
  const resolveObject = (
    objectId: string,
    imageOnly: boolean,
  ): CommunityStructureStoredObject | 'not-found' | 'not-ready' => {
    const object = storedObjects.get(objectId)
    if (!object) {
      return 'not-found'
    }
    if (
      object.state !== 'ready' ||
      object.ownerFeature !== 'community-structure' ||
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
  const auditEvents: CommunityStructureAuditEvent[] = []
  const allUnits = (): StoredCommunityStructureUnit[] => [...units.values()]

  return {
    async listPublic(search, now) {
      return buildCommunityStructureTree(allUnits(), search, now)
    },

    async findPublic(slug, now) {
      const unit = allUnits().find(
        (candidate) => candidate.slug === slug && candidate.status === 'active',
      )
      return unit ? toPublicDetail(unit, units, now, dictionaries) : null
    },

    async listAdmin(query: CommunityStructureAdminListQuery) {
      const all = allUnits()
      const filtered = all
        .filter(
          (unit) =>
            (!query.kind || unit.kind === query.kind) &&
            (!query.status || unit.status === query.status) &&
            includesSearch(unit, query.search),
        )
        .sort(compareStoredUnits)
      const offset = (query.page - 1) * query.pageSize
      return {
        items: filtered
          .slice(offset, offset + query.pageSize)
          .map((unit) => toAdminItem(unit, units)),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
        statistics: statisticsFor(all),
      }
    },

    async findAdmin(id, now) {
      const unit = units.get(id)
      return unit ? toAdminDetail(unit, units, now, dictionaries) : null
    },

    async listReferences() {
      return allUnits().sort(compareStoredUnits).map(toUnitReference)
    },

    async listRelatedDocumentIds(unitId) {
      return [...(units.get(unitId)?.relatedDocumentIds ?? [])]
    },

    async create(input, mutation) {
      const now = mutation.occurredAt
      const conflict = validateCommunityStructureWrite(allUnits(), input)
      if (conflict) {
        return { kind: conflict }
      }
      const timestamp = now.toISOString()
      const resolved = storedUnit(
        crypto.randomUUID(),
        input,
        timestamp,
        timestamp,
        null,
        resolveObject,
        dictionaries,
      )
      if (resolved.kind !== 'ready') {
        return { kind: resolved.kind }
      }
      const unit = resolved.unit
      const nextUnits = new Map(units).set(unit.id, unit)
      const saved = toAdminDetail(unit, nextUnits, now, dictionaries)
      const auditEvent = createCommunityStructureAuditEvent(
        'community-structure.unit.created',
        saved,
        mutation,
      )
      await appendAuditEvent?.(auditEvent)
      auditEvents.push(structuredClone(auditEvent))
      units.set(unit.id, unit)
      return {
        kind: 'saved',
        unit: saved,
      }
    },

    async update(
      id,
      input,
      mutation,
    ): Promise<CommunityStructureMutationResult> {
      const now = mutation.occurredAt
      const current = units.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const conflict = validateCommunityStructureWrite(allUnits(), input, id)
      if (conflict) {
        return { kind: conflict }
      }
      const resolved = storedUnit(
        id,
        input,
        current.createdAt,
        now.toISOString(),
        current,
        resolveObject,
        dictionaries,
      )
      if (resolved.kind !== 'ready') {
        return { kind: resolved.kind }
      }
      const unit = resolved.unit
      const nextUnits = new Map(units).set(id, unit)
      const saved = toAdminDetail(unit, nextUnits, now, dictionaries)
      const auditEvent = createCommunityStructureAuditEvent(
        'community-structure.unit.updated',
        saved,
        mutation,
      )
      await appendAuditEvent?.(auditEvent)
      auditEvents.push(structuredClone(auditEvent))
      units.set(id, unit)
      return {
        kind: 'saved',
        unit: saved,
      }
    },

    async listDictionaries(kind) {
      return [...dictionaryValues(kind, parties, commissions).values()]
        .map((value) => ({ ...value }))
        .sort((left, right) => left.title.localeCompare(right.title, 'uk-UA'))
    },

    async createDictionary(kind, input, mutation) {
      const values = dictionaryValues(kind, parties, commissions)
      if (
        [...values.values()].some(
          (value) =>
            value.title.localeCompare(input.title, 'uk-UA', {
              sensitivity: 'base',
            }) === 0,
        )
      ) {
        return { kind: 'title-conflict' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const value: CommunityStructureDictionary = {
        id: crypto.randomUUID(),
        title: input.title,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      const auditEvent = createCommunityStructureDictionaryAuditEvent(
        `community-structure.${kind}.created`,
        kind,
        value,
        mutation,
      )
      await appendAuditEvent?.(auditEvent)
      auditEvents.push(structuredClone(auditEvent))
      values.set(value.id, value)
      return { kind: 'saved', value: { ...value } }
    },

    async updateDictionary(
      kind,
      id,
      input,
      mutation,
    ): Promise<CommunityStructureDictionaryMutationResult> {
      const values = dictionaryValues(kind, parties, commissions)
      const current = values.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (
        [...values.values()].some(
          (value) =>
            value.id !== id &&
            value.title.localeCompare(input.title, 'uk-UA', {
              sensitivity: 'base',
            }) === 0,
        )
      ) {
        return { kind: 'title-conflict' }
      }
      const value = {
        ...current,
        title: input.title,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      const auditEvent = createCommunityStructureDictionaryAuditEvent(
        `community-structure.${kind}.updated`,
        kind,
        value,
        mutation,
      )
      await appendAuditEvent?.(auditEvent)
      auditEvents.push(structuredClone(auditEvent))
      values.set(id, value)
      return { kind: 'saved', value: { ...value } }
    },

    async removeDictionary(kind, id, mutation) {
      const values = dictionaryValues(kind, parties, commissions)
      const current = values.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const inUse = allUnits().some(
        (unit) =>
          unit.kind === 'person' &&
          unit.electedTerms.some((term) =>
            kind === 'party' ? term.partyId === id : term.commissionId === id,
          ),
      )
      if (inUse) {
        return { kind: 'in-use' }
      }
      const auditEvent = createCommunityStructureDictionaryAuditEvent(
        `community-structure.${kind}.removed`,
        kind,
        current,
        mutation,
      )
      await appendAuditEvent?.(auditEvent)
      auditEvents.push(structuredClone(auditEvent))
      values.delete(id)
      return { kind: 'removed', id }
    },

    listAuditEvents() {
      return structuredClone(auditEvents)
    },
  }
}
