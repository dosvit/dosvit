import { createTenantAuditEventRepository } from '@dosvit/database/audit'
import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type * as tenantSchema from '@dosvit/database/tenant-schema'
import {
  petitionOutboxIntents,
  petitions,
} from '@dosvit/database/tenant-schema'
import {
  createDrizzlePetitionsRepository,
  type PetitionsMutation,
  type PetitionsRepository,
} from '@dosvit/petitions/server'
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  or,
  type SQL,
} from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

const featureKey = 'petitions'
const pageSize = 200
const acknowledgementBatchSize = 500
const maximumTransitionAttempts = 3
const systemActorId = '00000000-0000-4000-8000-000000000001'
const systemActorName = 'DOSVIT Petitions deadline scheduler'

type PetitionLifecycle = typeof petitions.$inferSelect.lifecycle
type DeadlineRepository = Pick<
  PetitionsRepository,
  'completeCollection' | 'findAdmin'
>

export type PetitionDeadlineCursor = {
  readonly availableAt: Date
  readonly id: string
}

export type PetitionDeadlineCandidate = {
  readonly intentId: string
  readonly petitionId: string
  readonly expectedRevision: number
  readonly lifecycle: PetitionLifecycle
  readonly availableAt: Date
}

export type PetitionDeadlineCandidatePage = {
  readonly candidates: readonly PetitionDeadlineCandidate[]
  readonly nextCursor: PetitionDeadlineCursor | null
}

export type PetitionDeadlineTarget = {
  readonly intentId: string
  readonly municipalityId: string
  readonly petitionId: string
}

export type PetitionDeadlineIntentSource = {
  listDue(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly now: Date
    readonly after: PetitionDeadlineCursor | null
    readonly limit: number
  }): Promise<PetitionDeadlineCandidatePage>
  markProcessed(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly intentIds: readonly string[]
    readonly processedAt: Date
  }): Promise<number>
}

export type PetitionDeadlineMunicipalityReconciliation = {
  readonly kind: 'missing' | 'feature-disabled' | 'reconciled'
  readonly municipalityId: string
  readonly inspectedIntents: number
  readonly transitionedPetitions: number
  readonly alreadySettledPetitions: number
  readonly targets: readonly PetitionDeadlineTarget[]
}

export type PetitionDeadlineFleetReconciliation = {
  readonly municipalitiesInspected: number
  readonly enabledMunicipalities: number
  readonly disabledMunicipalities: number
  readonly missingMunicipalities: number
  readonly inspectedIntents: number
  readonly transitionedPetitions: number
  readonly alreadySettledPetitions: number
  readonly targets: readonly PetitionDeadlineTarget[]
}

export type PetitionDeadlineOperations = {
  reconcileMunicipality(input: {
    readonly municipalityId: string
    readonly now: Date
  }): Promise<PetitionDeadlineMunicipalityReconciliation>
  reconcileFleet(input: {
    readonly now: Date
  }): Promise<PetitionDeadlineFleetReconciliation>
  markProcessed(input: {
    readonly targets: readonly PetitionDeadlineTarget[]
    readonly processedAt: Date
  }): Promise<number>
}

export const createDrizzlePetitionDeadlineIntentSource =
  (): PetitionDeadlineIntentSource => ({
    async listDue(input) {
      const conditions: SQL<unknown>[] = [
        eq(petitionOutboxIntents.kind, 'deadline-evaluation'),
        isNull(petitionOutboxIntents.processedAt),
        lte(petitionOutboxIntents.availableAt, input.now),
      ]
      if (input.after) {
        conditions.push(
          or(
            gt(petitionOutboxIntents.availableAt, input.after.availableAt),
            and(
              eq(petitionOutboxIntents.availableAt, input.after.availableAt),
              gt(petitionOutboxIntents.id, input.after.id),
            ),
          ) as SQL<unknown>,
        )
      }

      const rows = await input.database
        .select({
          intentId: petitionOutboxIntents.id,
          petitionId: petitions.id,
          expectedRevision: petitions.revision,
          lifecycle: petitions.lifecycle,
          availableAt: petitionOutboxIntents.availableAt,
        })
        .from(petitionOutboxIntents)
        .innerJoin(
          petitions,
          eq(petitions.id, petitionOutboxIntents.petitionId),
        )
        .where(and(...conditions))
        .orderBy(
          asc(petitionOutboxIntents.availableAt),
          asc(petitionOutboxIntents.id),
        )
        .limit(input.limit)

      const last = rows.at(-1)
      return {
        candidates: rows,
        nextCursor:
          rows.length === input.limit && last
            ? { availableAt: last.availableAt, id: last.intentId }
            : null,
      }
    },

    async markProcessed(input) {
      if (input.intentIds.length === 0) return 0
      const rows = await input.database
        .update(petitionOutboxIntents)
        .set({ processedAt: input.processedAt })
        .where(
          and(
            eq(petitionOutboxIntents.kind, 'deadline-evaluation'),
            isNull(petitionOutboxIntents.processedAt),
            inArray(petitionOutboxIntents.id, input.intentIds),
          ),
        )
        .returning({ id: petitionOutboxIntents.id })
      return rows.length
    },
  })

const emptyMunicipalityResult = (
  kind: 'missing' | 'feature-disabled',
  municipalityId: string,
): PetitionDeadlineMunicipalityReconciliation => ({
  kind,
  municipalityId,
  inspectedIntents: 0,
  transitionedPetitions: 0,
  alreadySettledPetitions: 0,
  targets: [],
})

const isDeadlineSettled = (lifecycle: PetitionLifecycle): boolean =>
  lifecycle === 'insufficient-support' ||
  lifecycle === 'awaiting-response' ||
  lifecycle === 'answered'

const deadlineFailure = (
  candidate: PetitionDeadlineCandidate,
  failure: string,
): Error =>
  new Error(
    `Petitions deadline intent ${candidate.intentId} could not be reconciled: ${failure}.`,
  )

const mutationFor = (
  municipality: ReadyMunicipality,
  candidate: PetitionDeadlineCandidate,
  occurredAt: Date,
): PetitionsMutation => ({
  actor: {
    actorId: systemActorId,
    displayName: systemActorName,
    email: null,
    phone: null,
    municipalityId: municipality.id,
    subject: 'system:petitions-deadline',
    organizationId:
      municipality.logtoOrganizationId ?? 'unconfigured-municipality',
  },
  requestId: `petition-deadline:${candidate.intentId}`,
  occurredAt,
})

const settleCandidate = async (
  repository: DeadlineRepository,
  municipality: ReadyMunicipality,
  candidate: PetitionDeadlineCandidate,
  now: Date,
): Promise<'transitioned' | 'already-settled'> => {
  if (isDeadlineSettled(candidate.lifecycle)) return 'already-settled'
  if (candidate.lifecycle !== 'collecting') {
    throw deadlineFailure(candidate, `unexpected ${candidate.lifecycle} state`)
  }

  let expectedRevision = candidate.expectedRevision
  for (let attempt = 1; attempt <= maximumTransitionAttempts; attempt += 1) {
    const result = await repository.completeCollection(
      candidate.petitionId,
      expectedRevision,
      mutationFor(municipality, candidate, now),
    )
    if (result.kind === 'ok') return 'transitioned'
    if (
      result.kind !== 'revision-conflict' &&
      result.kind !== 'invalid-state'
    ) {
      throw deadlineFailure(candidate, result.kind)
    }

    const current = await repository.findAdmin(candidate.petitionId)
    if (!current) throw deadlineFailure(candidate, 'petition disappeared')
    if (isDeadlineSettled(current.lifecycle)) return 'already-settled'
    if (current.lifecycle !== 'collecting') {
      throw deadlineFailure(candidate, `unexpected ${current.lifecycle} state`)
    }
    expectedRevision = current.revision
  }

  throw deadlineFailure(candidate, 'concurrent updates did not settle')
}

export const createRuntimePetitionDeadlineOperations = (input: {
  readonly runtime: MunicipalityDatabaseRuntime
  readonly source?: PetitionDeadlineIntentSource
  readonly createRepository?: (
    database: NodePgDatabase<typeof tenantSchema>,
    municipality: ReadyMunicipality,
  ) => DeadlineRepository
}): PetitionDeadlineOperations => {
  const source = input.source ?? createDrizzlePetitionDeadlineIntentSource()

  const createRepository = (
    database: NodePgDatabase<typeof tenantSchema>,
    municipality: ReadyMunicipality,
  ): DeadlineRepository => {
    if (input.createRepository) {
      return input.createRepository(database, municipality)
    }
    return createDrizzlePetitionsRepository(database, {
      municipalityId: municipality.id,
      memberProfiles: [],
      createAuditWriter: (transaction) => {
        const writer = createTenantAuditEventRepository(transaction, {
          municipalityId: municipality.id,
          organizationId:
            municipality.logtoOrganizationId ?? 'unconfigured-municipality',
        })
        return {
          append: (event) =>
            writer.append({
              id: event.id,
              actor: { kind: 'system', name: systemActorName },
              requestId: event.requestId,
              featureKey: event.featureKey,
              action: event.action,
              target: event.target,
              details: event.details,
              occurredAt: new Date(event.occurredAt),
            }),
        }
      },
      objectDownloadUrl: () => {
        throw new Error('Petitions object downloads are unavailable to jobs.')
      },
    })
  }

  const reconcileMunicipality: PetitionDeadlineOperations['reconcileMunicipality'] =
    async ({ municipalityId, now }) => {
      // Resolve immediately before tenant access so a stale fleet snapshot cannot
      // execute a disabled feature's lifecycle transition.
      const municipality =
        await input.runtime.resolveReadyMunicipalityById(municipalityId)
      if (!municipality)
        return emptyMunicipalityResult('missing', municipalityId)
      if (!municipality.enabledFeatures.some(({ key }) => key === featureKey)) {
        return emptyMunicipalityResult('feature-disabled', municipality.id)
      }

      return input.runtime.withTenantDatabase(
        municipality,
        async (database) => {
          const repository = createRepository(database, municipality)
          const targets: PetitionDeadlineTarget[] = []
          let after: PetitionDeadlineCursor | null = null
          let inspectedIntents = 0
          let transitionedPetitions = 0
          let alreadySettledPetitions = 0

          do {
            const page = await source.listDue({
              database,
              now,
              after,
              limit: pageSize,
            })
            for (const candidate of page.candidates) {
              const outcome = await settleCandidate(
                repository,
                municipality,
                candidate,
                now,
              )
              inspectedIntents += 1
              if (outcome === 'transitioned') transitionedPetitions += 1
              else alreadySettledPetitions += 1
              targets.push({
                intentId: candidate.intentId,
                municipalityId: municipality.id,
                petitionId: candidate.petitionId,
              })
            }
            if (
              after &&
              page.nextCursor &&
              after.id === page.nextCursor.id &&
              after.availableAt.getTime() ===
                page.nextCursor.availableAt.getTime()
            ) {
              throw new Error('Petitions deadline cursor did not advance.')
            }
            after = page.nextCursor
          } while (after)

          return {
            kind: 'reconciled',
            municipalityId: municipality.id,
            inspectedIntents,
            transitionedPetitions,
            alreadySettledPetitions,
            targets,
          }
        },
      )
    }

  return {
    reconcileMunicipality,

    async reconcileFleet({ now }) {
      const results: PetitionDeadlineMunicipalityReconciliation[] = []
      for (const municipality of await input.runtime.listReadyMunicipalities()) {
        results.push(
          await reconcileMunicipality({ municipalityId: municipality.id, now }),
        )
      }
      return {
        municipalitiesInspected: results.length,
        enabledMunicipalities: results.filter(
          ({ kind }) => kind === 'reconciled',
        ).length,
        disabledMunicipalities: results.filter(
          ({ kind }) => kind === 'feature-disabled',
        ).length,
        missingMunicipalities: results.filter(({ kind }) => kind === 'missing')
          .length,
        inspectedIntents: results.reduce(
          (total, result) => total + result.inspectedIntents,
          0,
        ),
        transitionedPetitions: results.reduce(
          (total, result) => total + result.transitionedPetitions,
          0,
        ),
        alreadySettledPetitions: results.reduce(
          (total, result) => total + result.alreadySettledPetitions,
          0,
        ),
        targets: results.flatMap(({ targets }) => targets),
      }
    },

    async markProcessed({ targets, processedAt }) {
      const targetsByMunicipality = new Map<string, Set<string>>()
      for (const target of targets) {
        const intentIds =
          targetsByMunicipality.get(target.municipalityId) ?? new Set<string>()
        intentIds.add(target.intentId)
        targetsByMunicipality.set(target.municipalityId, intentIds)
      }

      let marked = 0
      for (const [municipalityId, intentIds] of targetsByMunicipality) {
        const municipality =
          await input.runtime.resolveReadyMunicipalityById(municipalityId)
        if (!municipality) {
          throw new Error(
            `Cannot acknowledge Petitions deadline intents for missing municipality ${municipalityId}.`,
          )
        }
        const ids = [...intentIds]
        marked += await input.runtime.withTenantDatabase(
          municipality,
          async (database) => {
            let municipalityMarked = 0
            for (
              let offset = 0;
              offset < ids.length;
              offset += acknowledgementBatchSize
            ) {
              municipalityMarked += await source.markProcessed({
                database,
                intentIds: ids.slice(offset, offset + acknowledgementBatchSize),
                processedAt,
              })
            }
            return municipalityMarked
          },
        )
      }
      return marked
    },
  }
}
