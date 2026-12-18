import type {
  OpenBudgetAttachmentMediaType,
  OpenBudgetClassifier,
  OpenBudgetPeriod,
  OpenBudgetSettings,
} from '@dosvit/contracts/open-budget'
import { openBudgetAttachmentMediaTypes } from '@dosvit/contracts/open-budget'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryOpenBudgetRepository } from './in-memory-repository'
import type {
  OpenBudgetMutation,
  OpenBudgetOfficialProjectionRecord,
  OpenBudgetRepositorySeed,
} from './model'
import type { OpenBudgetAuditWriter, OpenBudgetRepository } from './repository'
import {
  openBudgetAttachments,
  openBudgetClassifiers,
  openBudgetEntries,
  openBudgetOfficialProjections,
  openBudgetPeriods,
  openBudgetSettings,
  openBudgetValues,
} from './schema'

export type DrizzleOpenBudgetRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  readonly createAuditWriter: (
    transaction: Transaction,
  ) => OpenBudgetAuditWriter
  readonly generateId?: () => string
}

type SettingsRow = typeof openBudgetSettings.$inferSelect
type EntryRow = typeof openBudgetEntries.$inferSelect
type PeriodRow = typeof openBudgetPeriods.$inferSelect
type ValueRow = typeof openBudgetValues.$inferSelect
type ProjectionRow = typeof openBudgetOfficialProjections.$inferSelect

const settingsFromRow = (row: SettingsRow): OpenBudgetSettings => ({
  mode: row.mode,
  officialBudgetId: row.officialBudgetId,
  titleText: row.titleText,
  relatedDocumentsTagId: row.relatedDocumentsTagId,
  responsibleUnitId: row.responsibleUnitId,
  showParticipationBudget: row.showParticipationBudget,
  revision: row.revision,
})

const periodFromRow = (row: PeriodRow): OpenBudgetPeriod => ({
  id: row.id,
  year: row.year,
  quarter: row.quarter,
  revision: row.revision,
  updatedAt: row.updatedAt.toISOString(),
})

const projectionFromRow = (
  row: ProjectionRow,
): OpenBudgetOfficialProjectionRecord => ({
  budgetId: row.budgetId,
  title: row.title,
  periodLabel: row.periodLabel,
  currency: row.currency,
  incomePlan: row.incomePlan,
  incomeFact: row.incomeFact,
  expenditurePlan: row.expenditurePlan,
  expenditureFact: row.expenditureFact,
  externalUrl: row.externalUrl,
  sourceUpdatedAt: row.sourceUpdatedAt?.toISOString() ?? null,
  fetchedAt: row.fetchedAt.toISOString(),
  sourcePayloadSha256: row.sourcePayloadSha256,
})

const settingsAuditEvent = (
  previous: OpenBudgetSettings,
  current: OpenBudgetSettings,
  previousAttachmentObjectIds: readonly string[],
  currentAttachmentObjectIds: readonly string[],
  mutation: OpenBudgetMutation,
) => ({
  featureKey: 'open-budget' as const,
  action: 'open-budget.settings.updated' as const,
  actor: { kind: 'authenticated' as const, ...mutation.actor },
  requestId: mutation.requestId,
  target: { type: 'open-budget-settings' as const, id: 'singleton' as const },
  details: {
    previous,
    current,
    previousAttachmentObjectIds,
    currentAttachmentObjectIds,
  },
  occurredAt: mutation.occurredAt,
})

export const createDrizzleOpenBudgetRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzleOpenBudgetRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): OpenBudgetRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const generateId = options.generateId ?? (() => crypto.randomUUID())
  const allowedAttachmentMediaTypes = new Set<string>(
    openBudgetAttachmentMediaTypes,
  )

  const loadSeed = async (
    executor: Executor,
  ): Promise<OpenBudgetRepositorySeed> => {
    // One node-postgres transaction owns one client, so keep reads sequential.
    const settingsRows = await executor
      .select()
      .from(openBudgetSettings)
      .orderBy(asc(openBudgetSettings.singleton))
    const periodRows = await executor
      .select()
      .from(openBudgetPeriods)
      .orderBy(
        asc(openBudgetPeriods.year),
        asc(openBudgetPeriods.quarter),
        asc(openBudgetPeriods.id),
      )
    const classifierRows = await executor
      .select()
      .from(openBudgetClassifiers)
      .orderBy(
        asc(openBudgetClassifiers.type),
        asc(openBudgetClassifiers.sortOrder),
        asc(openBudgetClassifiers.id),
      )
    const entryRows = await executor
      .select()
      .from(openBudgetEntries)
      .orderBy(
        asc(openBudgetEntries.classifierId),
        asc(openBudgetEntries.sortOrder),
        asc(openBudgetEntries.id),
      )
    const valueRows = await executor
      .select()
      .from(openBudgetValues)
      .orderBy(asc(openBudgetValues.periodId), asc(openBudgetValues.entryId))
    const projectionRows = await executor
      .select()
      .from(openBudgetOfficialProjections)
      .orderBy(asc(openBudgetOfficialProjections.budgetId))
    const attachmentRows = await executor
      .select({ relation: openBudgetAttachments, object: storedObjects })
      .from(openBudgetAttachments)
      .innerJoin(
        storedObjects,
        eq(openBudgetAttachments.storedObjectId, storedObjects.id),
      )
      .orderBy(
        asc(openBudgetAttachments.sort),
        asc(openBudgetAttachments.storedObjectId),
      )

    const settings = settingsRows[0]
    if (!settings || settingsRows.length !== 1) {
      throw new Error('Open Budget requires exactly one settings row.')
    }
    for (const row of attachmentRows) {
      if (
        row.object.municipalityId !== options.municipalityId ||
        row.object.ownerFeature !== 'open-budget' ||
        row.object.state !== 'ready' ||
        row.object.readyAt === null ||
        !allowedAttachmentMediaTypes.has(row.object.mediaType)
      ) {
        throw new Error(
          'Open Budget attachment relation must reference a ready object owned by this municipality.',
        )
      }
    }

    const periodsById = new Map(periodRows.map((row) => [row.id, row]))
    const valuesByEntry = new Map<string, ValueRow[]>()
    for (const value of valueRows) {
      const values = valuesByEntry.get(value.entryId) ?? []
      values.push(value)
      valuesByEntry.set(value.entryId, values)
    }
    const entriesByClassifier = new Map<string, EntryRow[]>()
    for (const entry of entryRows) {
      const entries = entriesByClassifier.get(entry.classifierId) ?? []
      entries.push(entry)
      entriesByClassifier.set(entry.classifierId, entries)
    }

    const classifiers: OpenBudgetClassifier[] = classifierRows.map(
      (classifier) => ({
        id: classifier.id,
        type: classifier.type,
        code: classifier.code,
        name: classifier.name,
        alias: classifier.alias,
        isDefault: classifier.isDefault,
        isTotal: classifier.isTotal,
        isProfitable: classifier.isProfitable,
        sortOrder: classifier.sortOrder,
        entries: (entriesByClassifier.get(classifier.id) ?? []).map(
          (entry) => ({
            id: entry.id,
            code: entry.code,
            name: entry.name,
            groupCode: entry.groupCode,
            groupName: entry.groupName,
            isTransfer: entry.isTransfer,
            sortOrder: entry.sortOrder,
            values: (valuesByEntry.get(entry.id) ?? [])
              .map((value) => {
                const period = periodsById.get(value.periodId)
                if (!period) {
                  throw new Error(
                    `Open Budget value references missing period ${value.periodId}.`,
                  )
                }
                return {
                  period: { year: period.year, quarter: period.quarter },
                  plan: value.plan,
                  fact: value.fact,
                }
              })
              .sort(
                (left, right) =>
                  left.period.year - right.period.year ||
                  left.period.quarter - right.period.quarter,
              ),
          }),
        ),
      }),
    )

    return {
      municipalityId: options.municipalityId,
      settings: settingsFromRow(settings),
      attachments: attachmentRows.map(({ relation, object }) => {
        if (!object.readyAt) {
          throw new Error(
            `Open Budget attachment ${object.id} is not ready for projection.`,
          )
        }
        return {
          objectId: object.id,
          objectKey: object.objectKey,
          originalName: object.originalName,
          mediaType: object.mediaType as OpenBudgetAttachmentMediaType,
          sizeBytes: object.sizeBytes,
          sha256: object.sha256,
          sort: relation.sort,
          createdAt: object.createdAt.toISOString(),
          readyAt: object.readyAt.toISOString(),
        }
      }),
      periods: periodRows.map(periodFromRow),
      classifiers,
      officialProjections: projectionRows.map(projectionFromRow),
    }
  }

  const readAggregate = async () =>
    createInMemoryOpenBudgetRepository(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockWrites = async (transaction: Transaction): Promise<void> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:open-budget-write'))`,
    )
  }

  return {
    municipalityId: options.municipalityId,

    async publicPage(input) {
      return (await readAggregate()).publicPage(input)
    },

    async findPublicAttachmentForDownload(input) {
      const rows = await database
        .select({ relation: openBudgetAttachments, object: storedObjects })
        .from(openBudgetAttachments)
        .innerJoin(
          storedObjects,
          eq(openBudgetAttachments.storedObjectId, storedObjects.id),
        )
        .where(
          and(
            eq(openBudgetAttachments.storedObjectId, input.objectId),
            eq(storedObjects.municipalityId, options.municipalityId),
            eq(storedObjects.ownerFeature, 'open-budget'),
            eq(storedObjects.state, 'ready'),
          ),
        )
        .limit(1)
      const row = rows[0]
      if (
        !row ||
        row.object.readyAt === null ||
        !allowedAttachmentMediaTypes.has(row.object.mediaType)
      ) {
        return null
      }
      return {
        objectId: row.object.id,
        objectKey: row.object.objectKey,
        originalName: row.object.originalName,
        mediaType: row.object.mediaType as OpenBudgetAttachmentMediaType,
        sizeBytes: row.object.sizeBytes,
        sort: row.relation.sort,
      }
    },

    async adminOverview() {
      return (await readAggregate()).adminOverview()
    },

    async updateSettings(input, mutation) {
      return database.transaction(
        async (transaction) => {
          await lockWrites(transaction)
          const rows = await transaction
            .select()
            .from(openBudgetSettings)
            .where(eq(openBudgetSettings.singleton, true))
            .limit(2)
          const row = rows[0]
          if (!row || rows.length !== 1) {
            throw new Error('Open Budget requires exactly one settings row.')
          }
          if (row.revision !== input.expectedRevision) {
            return { kind: 'revision-conflict' } as const
          }
          const previousAttachmentRows = await transaction
            .select()
            .from(openBudgetAttachments)
            .orderBy(
              asc(openBudgetAttachments.sort),
              asc(openBudgetAttachments.storedObjectId),
            )
          const previousAttachmentObjectIds = previousAttachmentRows.map(
            ({ storedObjectId }) => storedObjectId,
          )
          const nextAttachmentObjectIds =
            input.attachmentObjectIds ?? previousAttachmentObjectIds
          if (input.attachmentObjectIds !== undefined) {
            const objectRows =
              nextAttachmentObjectIds.length === 0
                ? []
                : await transaction
                    .select()
                    .from(storedObjects)
                    .where(inArray(storedObjects.id, nextAttachmentObjectIds))
            if (
              objectRows.length !== nextAttachmentObjectIds.length ||
              objectRows.some(
                (object) =>
                  object.municipalityId !== options.municipalityId ||
                  object.ownerFeature !== 'open-budget' ||
                  object.state !== 'ready' ||
                  object.readyAt === null ||
                  !allowedAttachmentMediaTypes.has(object.mediaType),
              )
            ) {
              return { kind: 'invalid-attachment' } as const
            }
          }
          const updatedRows = await transaction
            .update(openBudgetSettings)
            .set({
              mode: input.mode,
              officialBudgetId: input.officialBudgetId,
              titleText: input.titleText,
              relatedDocumentsTagId: input.relatedDocumentsTagId,
              responsibleUnitId: input.responsibleUnitId,
              showParticipationBudget: input.showParticipationBudget,
              revision: row.revision + 1,
              updatedAt: mutation.occurredAt,
            })
            .where(
              and(
                eq(openBudgetSettings.singleton, true),
                eq(openBudgetSettings.revision, input.expectedRevision),
              ),
            )
            .returning()
          const updated = updatedRows[0]
          if (!updated) {
            return { kind: 'revision-conflict' } as const
          }
          if (input.attachmentObjectIds !== undefined) {
            await transaction.delete(openBudgetAttachments)
            if (nextAttachmentObjectIds.length > 0) {
              await transaction.insert(openBudgetAttachments).values(
                nextAttachmentObjectIds.map((storedObjectId, sort) => ({
                  storedObjectId,
                  sort,
                  createdAt: mutation.occurredAt,
                  updatedAt: mutation.occurredAt,
                })),
              )
            }
          }
          const previousSettings = settingsFromRow(row)
          const nextSettings = settingsFromRow(updated)
          await options
            .createAuditWriter(transaction)
            .append(
              settingsAuditEvent(
                previousSettings,
                nextSettings,
                previousAttachmentObjectIds,
                nextAttachmentObjectIds,
                mutation,
              ),
            )
          return { kind: 'saved', value: nextSettings } as const
        },
        { isolationLevel: 'serializable' },
      )
    },

    async replaceLocalPeriod(input, mutation) {
      return database.transaction(
        async (transaction) => {
          await lockWrites(transaction)
          const existingRows = await transaction
            .select()
            .from(openBudgetPeriods)
            .where(
              and(
                eq(openBudgetPeriods.year, input.period.year),
                eq(openBudgetPeriods.quarter, input.period.quarter),
              ),
            )
            .limit(2)
          const existing = existingRows[0]
          if (existingRows.length > 1) {
            throw new Error('Open Budget period uniqueness is violated.')
          }
          if (
            (existing === undefined && input.expectedRevision !== null) ||
            (existing !== undefined && input.expectedRevision === null) ||
            (existing !== undefined &&
              existing.revision !== input.expectedRevision)
          ) {
            return { kind: 'revision-conflict' } as const
          }

          const classifierRows = await transaction
            .select()
            .from(openBudgetClassifiers)
          const classifiersById = new Map(
            classifierRows.map((classifier) => [classifier.id, classifier]),
          )
          const entryRows = await transaction.select().from(openBudgetEntries)
          const entriesById = new Map(
            entryRows.map((entry) => [entry.id, entry]),
          )
          for (const classifier of input.classifiers) {
            const current = classifiersById.get(classifier.id)
            if (current && current.type !== classifier.type) {
              throw new Error(
                `Open Budget classifier ${classifier.id} cannot change type.`,
              )
            }
            for (const entry of classifier.entries) {
              const currentEntry = entriesById.get(entry.id)
              if (currentEntry && currentEntry.classifierId !== classifier.id) {
                throw new Error(
                  `Open Budget entry ${entry.id} cannot change classifier.`,
                )
              }
            }
          }

          const periodId = existing?.id ?? generateId()
          const revision = existing ? existing.revision + 1 : 0
          const periodRows = existing
            ? await transaction
                .update(openBudgetPeriods)
                .set({ revision, updatedAt: mutation.occurredAt })
                .where(
                  and(
                    eq(openBudgetPeriods.id, existing.id),
                    eq(openBudgetPeriods.revision, existing.revision),
                  ),
                )
                .returning()
            : await transaction
                .insert(openBudgetPeriods)
                .values({
                  id: periodId,
                  year: input.period.year,
                  quarter: input.period.quarter,
                  revision,
                  createdAt: mutation.occurredAt,
                  updatedAt: mutation.occurredAt,
                })
                .returning()
          const periodRow = periodRows[0]
          if (!periodRow) {
            return { kind: 'revision-conflict' } as const
          }

          await transaction
            .delete(openBudgetValues)
            .where(eq(openBudgetValues.periodId, periodId))

          let entryCount = 0
          for (const classifier of input.classifiers) {
            await transaction
              .insert(openBudgetClassifiers)
              .values({
                id: classifier.id,
                type: classifier.type,
                code: classifier.code,
                name: classifier.name,
                alias: classifier.alias,
                isDefault: classifier.isDefault,
                isTotal: classifier.isTotal,
                isProfitable: classifier.isProfitable,
                sortOrder: classifier.sortOrder,
                createdAt: mutation.occurredAt,
                updatedAt: mutation.occurredAt,
              })
              .onConflictDoUpdate({
                target: openBudgetClassifiers.id,
                set: {
                  code: classifier.code,
                  name: classifier.name,
                  alias: classifier.alias,
                  isDefault: classifier.isDefault,
                  isTotal: classifier.isTotal,
                  isProfitable: classifier.isProfitable,
                  sortOrder: classifier.sortOrder,
                  updatedAt: mutation.occurredAt,
                },
              })
            for (const entry of classifier.entries) {
              entryCount += 1
              await transaction
                .insert(openBudgetEntries)
                .values({
                  id: entry.id,
                  classifierId: classifier.id,
                  code: entry.code,
                  name: entry.name,
                  groupCode: entry.groupCode,
                  groupName: entry.groupName,
                  isTransfer: entry.isTransfer,
                  sortOrder: entry.sortOrder,
                  createdAt: mutation.occurredAt,
                  updatedAt: mutation.occurredAt,
                })
                .onConflictDoUpdate({
                  target: openBudgetEntries.id,
                  set: {
                    code: entry.code,
                    name: entry.name,
                    groupCode: entry.groupCode,
                    groupName: entry.groupName,
                    isTransfer: entry.isTransfer,
                    sortOrder: entry.sortOrder,
                    updatedAt: mutation.occurredAt,
                  },
                })
              await transaction.insert(openBudgetValues).values({
                periodId,
                entryId: entry.id,
                plan: entry.plan,
                fact: entry.fact,
              })
            }
          }

          const result = {
            period: periodFromRow(periodRow),
            classifierCount: input.classifiers.length,
            entryCount,
            valueCount: entryCount,
          }
          await options.createAuditWriter(transaction).append({
            featureKey: 'open-budget',
            action: 'open-budget.period.replaced',
            actor: { kind: 'authenticated', ...mutation.actor },
            requestId: mutation.requestId,
            target: { type: 'open-budget-period', id: periodId },
            details: {
              year: input.period.year,
              quarter: input.period.quarter,
              previousRevision: existing?.revision ?? null,
              revision,
              classifierCount: result.classifierCount,
              entryCount: result.entryCount,
              valueCount: result.valueCount,
            },
            occurredAt: mutation.occurredAt,
          })
          return { kind: 'saved', value: result } as const
        },
        { isolationLevel: 'serializable' },
      )
    },

    async deleteLocalPeriod(input, mutation) {
      return database.transaction(
        async (transaction) => {
          await lockWrites(transaction)
          const rows = await transaction
            .select()
            .from(openBudgetPeriods)
            .where(eq(openBudgetPeriods.id, input.id))
            .limit(1)
          const row = rows[0]
          if (!row) {
            return { kind: 'not-found' } as const
          }
          if (row.revision !== input.expectedRevision) {
            return { kind: 'revision-conflict' } as const
          }
          const deleted = await transaction
            .delete(openBudgetPeriods)
            .where(
              and(
                eq(openBudgetPeriods.id, input.id),
                eq(openBudgetPeriods.revision, input.expectedRevision),
              ),
            )
            .returning({ id: openBudgetPeriods.id })
          if (!deleted[0]) {
            return { kind: 'revision-conflict' } as const
          }
          await options.createAuditWriter(transaction).append({
            featureKey: 'open-budget',
            action: 'open-budget.period.deleted',
            actor: { kind: 'authenticated', ...mutation.actor },
            requestId: mutation.requestId,
            target: { type: 'open-budget-period', id: row.id },
            details: {
              year: row.year,
              quarter: row.quarter,
              revision: row.revision,
            },
            occurredAt: mutation.occurredAt,
          })
          return { kind: 'saved', value: { deleted: true } } as const
        },
        { isolationLevel: 'serializable' },
      )
    },

    async upsertOfficialProjection(projection) {
      await database
        .insert(openBudgetOfficialProjections)
        .values({
          budgetId: projection.budgetId,
          title: projection.title,
          periodLabel: projection.periodLabel,
          currency: projection.currency,
          incomePlan: projection.incomePlan,
          incomeFact: projection.incomeFact,
          expenditurePlan: projection.expenditurePlan,
          expenditureFact: projection.expenditureFact,
          externalUrl: projection.externalUrl,
          sourceUpdatedAt: projection.sourceUpdatedAt
            ? new Date(projection.sourceUpdatedAt)
            : null,
          fetchedAt: new Date(projection.fetchedAt),
          sourcePayloadSha256: projection.sourcePayloadSha256,
        })
        .onConflictDoUpdate({
          target: openBudgetOfficialProjections.budgetId,
          set: {
            title: projection.title,
            periodLabel: projection.periodLabel,
            currency: projection.currency,
            incomePlan: projection.incomePlan,
            incomeFact: projection.incomeFact,
            expenditurePlan: projection.expenditurePlan,
            expenditureFact: projection.expenditureFact,
            externalUrl: projection.externalUrl,
            sourceUpdatedAt: projection.sourceUpdatedAt
              ? new Date(projection.sourceUpdatedAt)
              : null,
            fetchedAt: new Date(projection.fetchedAt),
            sourcePayloadSha256: projection.sourcePayloadSha256,
          },
        })
    },
  }
}
