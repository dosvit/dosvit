import type {
  OpenBudgetClassifier,
  OpenBudgetPageInput,
  OpenBudgetPeriod,
} from '@dosvit/contracts/open-budget'

import type {
  OpenBudgetAuditEvent,
  OpenBudgetOfficialProjectionRecord,
} from './model'
import type {
  InMemoryOpenBudgetRepository,
  OpenBudgetAuditWriter,
  OpenBudgetRepositorySeed,
} from './repository'

const clone = <Value>(value: Value): Value => structuredClone(value)

const periodIndex = (period: {
  readonly year: number
  readonly quarter: number
}) => period.year * 4 + period.quarter - 1

const comparePeriods = (
  left: OpenBudgetPeriod,
  right: OpenBudgetPeriod,
): number =>
  periodIndex(left) - periodIndex(right) || left.id.localeCompare(right.id)

const inRange = (
  period: { readonly year: number; readonly quarter: number },
  input: OpenBudgetPageInput,
): boolean => {
  const index = periodIndex(period)
  return (
    (input.from === undefined || index >= periodIndex(input.from)) &&
    (input.to === undefined || index <= periodIndex(input.to))
  )
}

const sortClassifiers = (
  classifiers: readonly OpenBudgetClassifier[],
): OpenBudgetClassifier[] =>
  [...classifiers]
    .sort(
      (left, right) =>
        (left.type === right.type ? 0 : left.type === 'income' ? -1 : 1) ||
        left.sortOrder - right.sortOrder ||
        left.id.localeCompare(right.id),
    )
    .map((classifier) => ({
      ...clone(classifier),
      entries: [...classifier.entries].sort(
        (left, right) =>
          left.sortOrder - right.sortOrder || left.id.localeCompare(right.id),
      ),
    }))

export type InMemoryOpenBudgetRepositoryOptions = {
  readonly createId?: () => string
  readonly appendAuditEvent?: OpenBudgetAuditWriter['append']
}

export const createInMemoryOpenBudgetRepository = (
  seed: OpenBudgetRepositorySeed,
  options: InMemoryOpenBudgetRepositoryOptions = {},
): InMemoryOpenBudgetRepository => {
  let settings = clone(seed.settings)
  const knownAttachments = new Map(
    seed.attachments.map((attachment) => [
      attachment.objectId,
      clone(attachment),
    ]),
  )
  let attachments = seed.attachments.map(clone)
  let periods = new Map(
    seed.periods.map((period) => [period.id, clone(period)]),
  )
  let classifiers = new Map(
    seed.classifiers.map((classifier) => [classifier.id, clone(classifier)]),
  )
  const officialProjections = new Map(
    seed.officialProjections.map((projection) => [
      projection.budgetId,
      clone(projection),
    ]),
  )
  const auditEvents = (seed.auditEvents ?? []).map(clone)
  const createId = options.createId ?? (() => crypto.randomUUID())

  const appendAudit = async (event: OpenBudgetAuditEvent): Promise<void> => {
    await options.appendAuditEvent?.(clone(event))
    auditEvents.push(clone(event))
  }

  const selectedProjection = (): OpenBudgetOfficialProjectionRecord | null =>
    settings.officialBudgetId === null
      ? null
      : (officialProjections.get(settings.officialBudgetId) ?? null)

  const publicAttachments = () =>
    [...attachments]
      .sort(
        (left, right) =>
          left.sort - right.sort || left.objectId.localeCompare(right.objectId),
      )
      .map((attachment) => ({
        objectId: attachment.objectId,
        originalName: attachment.originalName,
        mediaType: attachment.mediaType,
        sizeBytes: attachment.sizeBytes,
        sort: attachment.sort,
      }))

  return {
    municipalityId: seed.municipalityId,

    async publicPage(input) {
      const availablePeriods = [...periods.values()].sort(comparePeriods)
      if (settings.mode === 'official') {
        const projection = selectedProjection()
        if (projection === null) {
          return {
            settings: clone(settings),
            attachments: publicAttachments(),
            availablePeriods,
            classifiers: [],
            officialProjection: null,
          }
        }
        const {
          sourcePayloadSha256: _sourcePayloadSha256,
          ...publicProjection
        } = projection
        return {
          settings: clone(settings),
          attachments: publicAttachments(),
          availablePeriods,
          classifiers: [],
          officialProjection: clone(publicProjection),
        }
      }

      const selected = sortClassifiers([...classifiers.values()])
        .map((classifier) => ({
          ...classifier,
          entries: classifier.entries
            .map((entry) => ({
              ...entry,
              values: entry.values
                .filter((value) => inRange(value.period, input))
                .sort(
                  (left, right) =>
                    periodIndex(left.period) - periodIndex(right.period),
                ),
            }))
            .filter((entry) => entry.values.length > 0),
        }))
        .filter((classifier) => classifier.entries.length > 0)

      return {
        settings: clone(settings),
        attachments: publicAttachments(),
        availablePeriods,
        classifiers: selected,
        officialProjection: null,
      }
    },

    async findPublicAttachmentForDownload(input) {
      return clone(
        attachments.find(
          (attachment) => attachment.objectId === input.objectId,
        ) ?? null,
      )
    },

    async adminOverview() {
      const periodRows = [...periods.values()].sort(comparePeriods)
      const classifierRows = [...classifiers.values()]
      const projection = selectedProjection()
      const publicProjection = projection
        ? (({ sourcePayloadSha256: _sourcePayloadSha256, ...value }) => value)(
            projection,
          )
        : null
      return {
        settings: clone(settings),
        attachments: publicAttachments(),
        periods: clone(periodRows),
        classifierCount: classifierRows.length,
        entryCount: classifierRows.reduce(
          (total, classifier) => total + classifier.entries.length,
          0,
        ),
        valueCount: classifierRows.reduce(
          (total, classifier) =>
            total +
            classifier.entries.reduce(
              (entryTotal, entry) => entryTotal + entry.values.length,
              0,
            ),
          0,
        ),
        officialProjection: clone(publicProjection),
      }
    },

    async updateSettings(input, mutation) {
      if (settings.revision !== input.expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      const nextAttachmentObjectIds =
        input.attachmentObjectIds ??
        [...attachments]
          .sort((left, right) => left.sort - right.sort)
          .map(({ objectId }) => objectId)
      if (nextAttachmentObjectIds.some((id) => !knownAttachments.has(id))) {
        return { kind: 'invalid-attachment' }
      }
      const next = {
        mode: input.mode,
        officialBudgetId: input.officialBudgetId,
        titleText: input.titleText,
        relatedDocumentsTagId: input.relatedDocumentsTagId,
        responsibleUnitId: input.responsibleUnitId,
        showParticipationBudget: input.showParticipationBudget,
        revision: settings.revision + 1,
      }
      await appendAudit({
        featureKey: 'open-budget',
        action: 'open-budget.settings.updated',
        actor: { kind: 'authenticated', ...mutation.actor },
        requestId: mutation.requestId,
        target: { type: 'open-budget-settings', id: 'singleton' },
        details: {
          previous: clone(settings),
          current: clone(next),
          previousAttachmentObjectIds: [...attachments]
            .sort((left, right) => left.sort - right.sort)
            .map(({ objectId }) => objectId),
          currentAttachmentObjectIds: [...nextAttachmentObjectIds],
        },
        occurredAt: mutation.occurredAt,
      })
      settings = next
      attachments = nextAttachmentObjectIds.map((objectId, sort) => {
        const attachment = knownAttachments.get(objectId)
        if (!attachment) {
          throw new Error(
            `Validated Open Budget attachment ${objectId} became unavailable.`,
          )
        }
        return { ...clone(attachment), sort }
      })
      return { kind: 'saved', value: clone(settings) }
    },

    async replaceLocalPeriod(input, mutation) {
      const existing = [...periods.values()].find(
        (period) =>
          period.year === input.period.year &&
          period.quarter === input.period.quarter,
      )
      if (
        (existing === undefined && input.expectedRevision !== null) ||
        (existing !== undefined && input.expectedRevision === null) ||
        (existing !== undefined && existing.revision !== input.expectedRevision)
      ) {
        return { kind: 'revision-conflict' }
      }

      const nextPeriod: OpenBudgetPeriod = {
        id: existing?.id ?? createId(),
        year: input.period.year,
        quarter: input.period.quarter,
        revision: existing ? existing.revision + 1 : 0,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      const nextClassifiers = new Map<string, OpenBudgetClassifier>()
      for (const classifier of classifiers.values()) {
        nextClassifiers.set(classifier.id, {
          ...clone(classifier),
          entries: classifier.entries.map((entry) => ({
            ...entry,
            values: entry.values.filter(
              (value) =>
                value.period.year !== input.period.year ||
                value.period.quarter !== input.period.quarter,
            ),
          })),
        })
      }

      let entryCount = 0
      for (const suppliedClassifier of input.classifiers) {
        const currentClassifier = nextClassifiers.get(suppliedClassifier.id)
        const existingEntries = new Map(
          (currentClassifier?.entries ?? []).map((entry) => [entry.id, entry]),
        )
        const suppliedIds = new Set<string>()
        const suppliedEntries = suppliedClassifier.entries.map((entry) => {
          entryCount += 1
          suppliedIds.add(entry.id)
          const previous = existingEntries.get(entry.id)
          return {
            id: entry.id,
            code: entry.code,
            name: entry.name,
            groupCode: entry.groupCode,
            groupName: entry.groupName,
            isTransfer: entry.isTransfer,
            sortOrder: entry.sortOrder,
            values: [
              ...(previous?.values ?? []),
              {
                period: clone(input.period),
                plan: entry.plan,
                fact: entry.fact,
              },
            ],
          }
        })
        const retainedEntries = [...existingEntries.values()].filter(
          (entry) => !suppliedIds.has(entry.id),
        )
        nextClassifiers.set(suppliedClassifier.id, {
          id: suppliedClassifier.id,
          type: suppliedClassifier.type,
          code: suppliedClassifier.code,
          name: suppliedClassifier.name,
          alias: suppliedClassifier.alias,
          isDefault: suppliedClassifier.isDefault,
          isTotal: suppliedClassifier.isTotal,
          isProfitable: suppliedClassifier.isProfitable,
          sortOrder: suppliedClassifier.sortOrder,
          entries: [...suppliedEntries, ...retainedEntries],
        })
      }

      const result = {
        period: nextPeriod,
        classifierCount: input.classifiers.length,
        entryCount,
        valueCount: entryCount,
      }
      await appendAudit({
        featureKey: 'open-budget',
        action: 'open-budget.period.replaced',
        actor: { kind: 'authenticated', ...mutation.actor },
        requestId: mutation.requestId,
        target: { type: 'open-budget-period', id: nextPeriod.id },
        details: {
          year: nextPeriod.year,
          quarter: nextPeriod.quarter,
          previousRevision: existing?.revision ?? null,
          revision: nextPeriod.revision,
          classifierCount: result.classifierCount,
          entryCount: result.entryCount,
          valueCount: result.valueCount,
        },
        occurredAt: mutation.occurredAt,
      })
      const nextPeriods = new Map(periods)
      nextPeriods.set(nextPeriod.id, nextPeriod)
      periods = nextPeriods
      classifiers = nextClassifiers
      return { kind: 'saved', value: clone(result) }
    },

    async deleteLocalPeriod(input, mutation) {
      const period = periods.get(input.id)
      if (!period) {
        return { kind: 'not-found' }
      }
      if (period.revision !== input.expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      const nextClassifiers = new Map<string, OpenBudgetClassifier>()
      for (const classifier of classifiers.values()) {
        nextClassifiers.set(classifier.id, {
          ...clone(classifier),
          entries: classifier.entries.map((entry) => ({
            ...entry,
            values: entry.values.filter(
              (value) =>
                value.period.year !== period.year ||
                value.period.quarter !== period.quarter,
            ),
          })),
        })
      }
      await appendAudit({
        featureKey: 'open-budget',
        action: 'open-budget.period.deleted',
        actor: { kind: 'authenticated', ...mutation.actor },
        requestId: mutation.requestId,
        target: { type: 'open-budget-period', id: period.id },
        details: {
          year: period.year,
          quarter: period.quarter,
          revision: period.revision,
        },
        occurredAt: mutation.occurredAt,
      })
      const nextPeriods = new Map(periods)
      nextPeriods.delete(period.id)
      periods = nextPeriods
      classifiers = nextClassifiers
      return { kind: 'saved', value: { deleted: true } }
    },

    async upsertOfficialProjection(projection) {
      officialProjections.set(projection.budgetId, clone(projection))
    },

    exportSeed() {
      return {
        municipalityId: seed.municipalityId,
        settings: clone(settings),
        attachments: clone(attachments),
        periods: clone([...periods.values()].sort(comparePeriods)),
        classifiers: clone(sortClassifiers([...classifiers.values()])),
        officialProjections: clone([...officialProjections.values()]),
        auditEvents: clone(auditEvents),
      }
    },

    listAuditEvents() {
      return clone(auditEvents)
    },
  }
}
