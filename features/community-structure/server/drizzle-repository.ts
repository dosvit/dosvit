import type {
  CommunityStructureAdminDetail,
  CommunityStructureDictionary,
  CommunityStructureDictionaryKind,
  CommunityStructureDictionaryWrite,
  CommunityStructureStoredObject,
  CommunityStructureUnitWrite,
} from '@dosvit/contracts/community-structure'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, eq, notInArray, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryCommunityStructureRepository } from './in-memory-repository'
import type {
  CommunityStructureAuditWriter,
  CommunityStructureDictionaryMutationResult,
  CommunityStructureDictionaryRemoveResult,
  CommunityStructureMutation,
  CommunityStructureMutationResult,
  CommunityStructureRepository,
  CommunityStructureRepositorySeed,
  InMemoryCommunityStructureRepository,
} from './repository'
import {
  communityStructureCommissions,
  communityStructureElectedTerms,
  communityStructureParties,
  communityStructureUnitDocuments,
  communityStructureUnitFiles,
  communityStructureUnitReports,
  communityStructureUnits,
} from './schema'
import type {
  StoredCommunityStructureUnit,
  StoredCommunityStructureUnitFile,
  StoredElectedTerm,
} from './unit-model'

type StoredUnitRow = typeof communityStructureUnits.$inferSelect
type StoredTermRow = typeof communityStructureElectedTerms.$inferSelect
type StoredFileRow = typeof communityStructureUnitFiles.$inferSelect

export type DrizzleCommunityStructureRepositoryOptions = {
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

const requiredText = (
  value: string | null,
  field: string,
  id: string,
): string => {
  if (value !== null) return value
  throw new Error(`Community Structure ${id} has no ${field}.`)
}

const toDictionary = (
  row:
    | typeof communityStructureParties.$inferSelect
    | typeof communityStructureCommissions.$inferSelect,
): CommunityStructureDictionary => ({
  id: row.id,
  title: row.title,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const toStoredTerm = (row: StoredTermRow): StoredElectedTerm => ({
  id: row.id,
  role: row.role,
  title: row.title,
  officeStatus: row.officeStatus,
  startsOn: row.startsOn,
  endsOn: row.endsOn,
  displayAfterEnd: row.displayAfterEnd,
  convocation: row.convocation,
  districtNumber: row.districtNumber,
  districtAddresses: [...row.districtAddresses],
  partyId: row.partyId,
  commissionId: row.commissionId,
})

const toStoredObject = (
  row: typeof storedObjects.$inferSelect,
  options: DrizzleCommunityStructureRepositoryOptions | undefined,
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

const toStoredFile = (
  row: StoredFileRow,
  objectById: ReadonlyMap<string, CommunityStructureStoredObject>,
): StoredCommunityStructureUnitFile => {
  const object = objectById.get(row.objectId)
  if (!object) {
    throw new Error(
      `Community Structure file ${row.id} references missing object ${row.objectId}.`,
    )
  }
  return {
    id: row.id,
    object: { ...object },
    title: row.title,
    sortOrder: row.sortOrder,
  }
}

const toStoredUnit = (
  row: StoredUnitRow,
  terms: readonly StoredElectedTerm[],
  photo: CommunityStructureStoredObject | null,
  files: readonly StoredCommunityStructureUnitFile[],
  reports: readonly StoredCommunityStructureUnitFile[],
  relatedDocumentIds: readonly string[],
): StoredCommunityStructureUnit => {
  const common = {
    id: row.id,
    slug: row.slug,
    status: row.status,
    displayInStructure: row.displayInStructure,
    sortOrder: row.sortOrder,
    parentId: row.parentId,
    phones: [...row.phones],
    emails: [...row.emails],
    websites: [...row.websites],
    address: row.address,
    addressData: row.addressData ? { ...row.addressData } : null,
    schedule: row.schedule.map((entry) => ({ ...entry })),
    photo: photo ? { ...photo } : null,
    files: files.map((file) => ({ ...file, object: { ...file.object } })),
    reports: reports.map((file) => ({ ...file, object: { ...file.object } })),
    relatedDocumentIds: [...relatedDocumentIds],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
  if (row.kind === 'department') {
    return {
      ...common,
      kind: 'department',
      title: requiredText(row.title, 'title', row.id),
      description: row.description,
      staffLabel: row.staffLabel,
      edrpou: row.edrpou,
      managerId: row.managerId,
    }
  }
  if (row.officeStatus === null) {
    throw new Error(`Community Structure ${row.id} has no office status.`)
  }
  return {
    ...common,
    kind: 'person',
    familyName: requiredText(row.familyName, 'family name', row.id),
    givenName: requiredText(row.givenName, 'given name', row.id),
    patronymic: row.patronymic,
    position: requiredText(row.position, 'position', row.id),
    officeStatus: row.officeStatus,
    departedOn: row.departedOn,
    displayAfterDeparture: row.displayAfterDeparture,
    education: row.education,
    birthDate: row.birthDate,
    showBirthDate: row.showBirthDate,
    activities: row.activities.map((activity) => ({ ...activity })),
    authorities: [...row.authorities],
    electedTerms: terms,
  }
}

const unitValues = (input: CommunityStructureUnitWrite, now: Date) => {
  const common = {
    slug: input.slug,
    kind: input.kind,
    status: input.status,
    displayInStructure: input.displayInStructure,
    sortOrder: input.sortOrder,
    parentId: input.parentId,
    photoObjectId: input.photoObjectId,
    phones: [...input.phones],
    emails: [...input.emails],
    websites: [...input.websites],
    address: input.address,
    addressData: input.addressData ? { ...input.addressData } : null,
    schedule: input.schedule.map((entry) => ({ ...entry })),
    updatedAt: now,
  }
  if (input.kind === 'department') {
    return {
      ...common,
      managerId: input.managerId,
      title: input.title,
      description: input.description,
      staffLabel: input.staffLabel,
      edrpou: input.edrpou,
      familyName: null,
      givenName: null,
      patronymic: null,
      position: null,
      officeStatus: null,
      departedOn: null,
      displayAfterDeparture: false,
      education: null,
      birthDate: null,
      showBirthDate: false,
      activities: [],
      authorities: [],
    }
  }
  return {
    ...common,
    managerId: null,
    title: null,
    description: null,
    staffLabel: null,
    edrpou: null,
    familyName: input.familyName,
    givenName: input.givenName,
    patronymic: input.patronymic,
    position: input.position,
    officeStatus: input.officeStatus,
    departedOn: input.departedOn,
    displayAfterDeparture: input.displayAfterDeparture,
    education: input.education,
    birthDate: input.birthDate,
    showBirthDate: input.showBirthDate,
    activities: input.activities.map((activity) => ({ ...activity })),
    authorities: [...input.authorities],
  }
}

const postgresErrorCode = (error: unknown): string | null =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  typeof error.code === 'string'
    ? error.code
    : null

/**
 * The modest municipality directory is loaded as one aggregate snapshot.
 * Writes, nested ownership, dictionary references, media readiness, audit,
 * and persistence all run inside one serializable transaction.
 */
export const createDrizzleCommunityStructureRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => CommunityStructureAuditWriter,
  options?: DrizzleCommunityStructureRepositoryOptions,
): CommunityStructureRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const loadSeed = async (
    executor: Executor,
  ): Promise<CommunityStructureRepositorySeed> => {
    const unitRows = await executor.select().from(communityStructureUnits)
    const termRows = await executor
      .select()
      .from(communityStructureElectedTerms)
    const partyRows = await executor.select().from(communityStructureParties)
    const commissionRows = await executor
      .select()
      .from(communityStructureCommissions)
    const objectRows = await executor.select().from(storedObjects)
    const fileRows = await executor.select().from(communityStructureUnitFiles)
    const reportRows = await executor
      .select()
      .from(communityStructureUnitReports)
    const documentRows = await executor
      .select()
      .from(communityStructureUnitDocuments)

    const objectSeeds = objectRows.map((row) => toStoredObject(row, options))
    const objectById = new Map(
      objectSeeds.map((object) => [object.id, object] as const),
    )
    const termsByPerson = new Map<string, StoredElectedTerm[]>()
    for (const row of termRows) {
      const values = termsByPerson.get(row.personId) ?? []
      values.push(toStoredTerm(row))
      termsByPerson.set(row.personId, values)
    }
    const collectFiles = (rows: readonly StoredFileRow[]) => {
      const byUnit = new Map<string, StoredCommunityStructureUnitFile[]>()
      for (const row of rows) {
        const values = byUnit.get(row.unitId) ?? []
        values.push(toStoredFile(row, objectById))
        byUnit.set(row.unitId, values)
      }
      for (const values of byUnit.values()) {
        values.sort((left, right) => left.sortOrder - right.sortOrder)
      }
      return byUnit
    }
    const filesByUnit = collectFiles(fileRows)
    const reportsByUnit = collectFiles(reportRows)
    const documentsByUnit = new Map<string, string[]>()
    for (const row of [...documentRows].sort(
      (left, right) => left.sortOrder - right.sortOrder,
    )) {
      const values = documentsByUnit.get(row.unitId) ?? []
      values.push(row.documentId)
      documentsByUnit.set(row.unitId, values)
    }
    const units = unitRows.map((row) => {
      const photo = row.photoObjectId ? objectById.get(row.photoObjectId) : null
      if (row.photoObjectId && !photo) {
        throw new Error(
          `Community Structure unit ${row.id} references missing photo ${row.photoObjectId}.`,
        )
      }
      return toStoredUnit(
        row,
        termsByPerson.get(row.id) ?? [],
        photo ?? null,
        filesByUnit.get(row.id) ?? [],
        reportsByUnit.get(row.id) ?? [],
        documentsByUnit.get(row.id) ?? [],
      )
    })
    return {
      ...(options ? { municipalityId: options.municipalityId } : {}),
      units,
      parties: partyRows.map(toDictionary),
      commissions: commissionRows.map(toDictionary),
      storedObjects: objectSeeds,
    }
  }

  const readRepository =
    async (): Promise<InMemoryCommunityStructureRepository> =>
      createInMemoryCommunityStructureRepository(
        await database.transaction((transaction) => loadSeed(transaction), {
          isolationLevel: 'repeatable read',
          accessMode: 'read only',
        }),
      )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<InMemoryCommunityStructureRepository> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:community-structure-write'))`,
    )
    return createInMemoryCommunityStructureRepository(
      await loadSeed(transaction),
      createAuditWriter(transaction).append,
    )
  }

  const persistTerms = async (
    transaction: Transaction,
    unit: CommunityStructureAdminDetail,
    occurredAt: Date,
  ): Promise<void> => {
    if (unit.kind !== 'person') return
    const ids = unit.electedTerms.map((term) => term.id)
    if (ids.length === 0) {
      await transaction
        .delete(communityStructureElectedTerms)
        .where(eq(communityStructureElectedTerms.personId, unit.id))
    } else {
      await transaction
        .delete(communityStructureElectedTerms)
        .where(
          and(
            eq(communityStructureElectedTerms.personId, unit.id),
            notInArray(communityStructureElectedTerms.id, ids),
          ),
        )
    }
    for (const term of unit.electedTerms) {
      await transaction
        .insert(communityStructureElectedTerms)
        .values({
          id: term.id,
          personId: unit.id,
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
          createdAt: occurredAt,
          updatedAt: occurredAt,
        })
        .onConflictDoUpdate({
          target: communityStructureElectedTerms.id,
          set: {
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
            updatedAt: occurredAt,
          },
        })
    }
  }

  const persistFiles = async (
    transaction: Transaction,
    table:
      | typeof communityStructureUnitFiles
      | typeof communityStructureUnitReports,
    unitId: string,
    files: CommunityStructureAdminDetail['files'],
    occurredAt: Date,
  ): Promise<void> => {
    await transaction.delete(table).where(eq(table.unitId, unitId))
    if (files.length === 0) return
    await transaction.insert(table).values(
      files.map((file) => ({
        id: file.id,
        unitId,
        objectId: file.object.id,
        title: file.title,
        sortOrder: file.sortOrder,
        createdAt: occurredAt,
        updatedAt: occurredAt,
      })),
    )
  }

  const persistUnit = async (
    transaction: Transaction,
    unit: CommunityStructureAdminDetail,
    input: CommunityStructureUnitWrite,
    mutation: CommunityStructureMutation,
  ): Promise<void> => {
    const values = unitValues(input, mutation.occurredAt)
    await transaction
      .insert(communityStructureUnits)
      .values({
        id: unit.id,
        ...values,
        createdAt: new Date(unit.createdAt),
      })
      .onConflictDoUpdate({
        target: communityStructureUnits.id,
        set: values,
      })
    await persistTerms(transaction, unit, mutation.occurredAt)
    await persistFiles(
      transaction,
      communityStructureUnitFiles,
      unit.id,
      unit.files,
      mutation.occurredAt,
    )
    await persistFiles(
      transaction,
      communityStructureUnitReports,
      unit.id,
      unit.reports,
      mutation.occurredAt,
    )
    await transaction
      .delete(communityStructureUnitDocuments)
      .where(eq(communityStructureUnitDocuments.unitId, unit.id))
    if (unit.relatedDocumentIds.length > 0) {
      await transaction.insert(communityStructureUnitDocuments).values(
        unit.relatedDocumentIds.map((documentId, sortOrder) => ({
          unitId: unit.id,
          documentId,
          sortOrder,
        })),
      )
    }
  }

  const mutateUnit = async (
    input: CommunityStructureUnitWrite,
    mutation: CommunityStructureMutation,
    operation: (
      repository: InMemoryCommunityStructureRepository,
    ) => Promise<CommunityStructureMutationResult>,
  ): Promise<CommunityStructureMutationResult> => {
    try {
      return await database.transaction(
        async (transaction) => {
          const repository = await lockedRepository(transaction)
          const result = await operation(repository)
          if (result.kind === 'saved') {
            await persistUnit(transaction, result.unit, input, mutation)
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    } catch (error) {
      return postgresErrorCode(error) === '23505'
        ? { kind: 'slug-conflict' }
        : Promise.reject(error)
    }
  }

  const persistDictionary = async (
    transaction: Transaction,
    kind: CommunityStructureDictionaryKind,
    value: CommunityStructureDictionary,
  ): Promise<void> => {
    const table =
      kind === 'party'
        ? communityStructureParties
        : communityStructureCommissions
    await transaction
      .insert(table)
      .values({
        id: value.id,
        title: value.title,
        createdAt: new Date(value.createdAt),
        updatedAt: new Date(value.updatedAt),
      })
      .onConflictDoUpdate({
        target: table.id,
        set: {
          title: value.title,
          updatedAt: new Date(value.updatedAt),
        },
      })
  }

  const mutateDictionary = async (
    kind: CommunityStructureDictionaryKind,
    operation: (
      repository: InMemoryCommunityStructureRepository,
    ) => Promise<CommunityStructureDictionaryMutationResult>,
  ): Promise<CommunityStructureDictionaryMutationResult> => {
    try {
      return await database.transaction(
        async (transaction) => {
          const repository = await lockedRepository(transaction)
          const result = await operation(repository)
          if (result.kind === 'saved') {
            await persistDictionary(transaction, kind, result.value)
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    } catch (error) {
      return postgresErrorCode(error) === '23505'
        ? { kind: 'title-conflict' }
        : Promise.reject(error)
    }
  }

  return {
    async listPublic(search, now) {
      return (await readRepository()).listPublic(search, now)
    },
    async findPublic(slug, now) {
      return (await readRepository()).findPublic(slug, now)
    },
    async listAdmin(query) {
      return (await readRepository()).listAdmin(query)
    },
    async findAdmin(id, now) {
      return (await readRepository()).findAdmin(id, now)
    },
    async listReferences() {
      return (await readRepository()).listReferences()
    },
    async listRelatedDocumentIds(unitId) {
      return (await readRepository()).listRelatedDocumentIds(unitId)
    },
    async create(input, mutation) {
      return mutateUnit(input, mutation, (repository) =>
        repository.create(input, mutation),
      )
    },
    async update(id, input, mutation) {
      return mutateUnit(input, mutation, (repository) =>
        repository.update(id, input, mutation),
      )
    },
    async listDictionaries(kind) {
      return (await readRepository()).listDictionaries(kind)
    },
    async createDictionary(kind, input, mutation) {
      return mutateDictionary(kind, (repository) =>
        repository.createDictionary(kind, input, mutation),
      )
    },
    async updateDictionary(kind, id, input, mutation) {
      return mutateDictionary(kind, (repository) =>
        repository.updateDictionary(kind, id, input, mutation),
      )
    },
    async removeDictionary(
      kind: CommunityStructureDictionaryKind,
      id: string,
      mutation: CommunityStructureMutation,
    ): Promise<CommunityStructureDictionaryRemoveResult> {
      return database.transaction(
        async (transaction) => {
          const repository = await lockedRepository(transaction)
          const result = await repository.removeDictionary(kind, id, mutation)
          if (result.kind === 'removed') {
            const table =
              kind === 'party'
                ? communityStructureParties
                : communityStructureCommissions
            await transaction.delete(table).where(eq(table.id, result.id))
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },
  }
}
