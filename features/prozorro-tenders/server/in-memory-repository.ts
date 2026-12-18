import {
  type ProzorroImportRun,
  type ProzorroTenderAdmin,
  type ProzorroTenderFacets,
  type ProzorroTenderListInput,
  type ProzorroTenderOwner,
  type ProzorroTenderPublic,
  type ProzorroTenderStatistics,
  type ProzorroTenderStatisticsInput,
  prozorroTenderAdminSchema,
} from '@dosvit/contracts/prozorro-tenders'

import { addProzorroDecimals, compareProzorroDecimals } from './decimal'
import {
  cloneProzorroImportRun,
  cloneProzorroTender,
  type ProzorroSettingsAuditEvent,
} from './model'
import type {
  InMemoryProzorroTendersRepository,
  ProzorroImportBeginResult,
  ProzorroImportedTender,
  ProzorroSettingsAuditWriter,
  ProzorroTendersRepositorySeed,
} from './repository'
import { classifyProzorroTenderStatus } from './status-policy'

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

const ownerKey = (owner: ProzorroTenderOwner): string =>
  `${owner.kind}:${owner.id}`

const cloneOwner = (owner: ProzorroTenderOwner): ProzorroTenderOwner => ({
  ...owner,
})

const toPublic = (tender: ProzorroTenderAdmin): ProzorroTenderPublic => {
  const {
    sourcePayloadSha256: _sourcePayloadSha256,
    lastSeenImportRunId: _lastSeenImportRunId,
    lastSeenAt: _lastSeenAt,
    isCurrent: _isCurrent,
    ...publicTender
  } = cloneProzorroTender(tender)
  return publicTender
}

const latestSuccessfulImportAt = (
  runs: ReadonlyMap<string, ProzorroImportRun>,
): string | null =>
  [...runs.values()]
    .filter(
      (run): run is ProzorroImportRun & { readonly finishedAt: string } =>
        run.state === 'succeeded' && run.finishedAt !== null,
    )
    .sort(
      (left, right) =>
        new Date(right.finishedAt).getTime() -
        new Date(left.finishedAt).getTime(),
    )[0]?.finishedAt ?? null

const includesTimestamp = (
  value: string | null,
  from: string | undefined,
  to: string | undefined,
): boolean => {
  if (from === undefined && to === undefined) {
    return true
  }
  if (value === null) {
    return false
  }
  const timestamp = new Date(value).getTime()
  return (
    (from === undefined || timestamp >= new Date(from).getTime()) &&
    (to === undefined || timestamp <= new Date(to).getTime())
  )
}

const matchesDateFilters = (
  tender: ProzorroTenderAdmin,
  input: ProzorroTenderStatisticsInput,
): boolean =>
  includesTimestamp(
    tender.publishedAt,
    input.publishedFrom,
    input.publishedTo,
  ) &&
  includesTimestamp(
    tender.tenderPeriod.startAt,
    input.tenderStartsFrom,
    input.tenderStartsTo,
  ) &&
  includesTimestamp(
    tender.tenderPeriod.endAt,
    input.tenderEndsFrom,
    input.tenderEndsTo,
  )

const matchesList = (
  tender: ProzorroTenderAdmin,
  input: ProzorroTenderListInput,
): boolean => {
  if (!matchesDateFilters(tender, input)) {
    return false
  }
  const search = input.search?.toLocaleLowerCase('uk-UA')
  if (
    search &&
    ![
      tender.title,
      tender.tenderId,
      tender.procuringEntityEdrpou,
      tender.description ?? '',
    ]
      .join(' ')
      .toLocaleLowerCase('uk-UA')
      .includes(search)
  ) {
    return false
  }
  if (
    input.ownerIds.length > 0 &&
    !tender.owners.some((owner) => input.ownerIds.includes(owner.id))
  ) {
    return false
  }
  if (
    input.edrpous.length > 0 &&
    !input.edrpous.includes(tender.procuringEntityEdrpou)
  ) {
    return false
  }
  if (input.statuses.length > 0 && !input.statuses.includes(tender.status)) {
    return false
  }
  if (
    input.statusGroups.length > 0 &&
    !input.statusGroups.includes(tender.statusGroup)
  ) {
    return false
  }
  if (
    input.procurementMethodTypes.length > 0 &&
    !input.procurementMethodTypes.includes(tender.procurementMethodType)
  ) {
    return false
  }
  if (input.valueFrom !== undefined || input.valueTo !== undefined) {
    if (tender.value === null) {
      return false
    }
    if (
      input.valueFrom !== undefined &&
      compareProzorroDecimals(tender.value.amount, input.valueFrom) < 0
    ) {
      return false
    }
    if (
      input.valueTo !== undefined &&
      compareProzorroDecimals(tender.value.amount, input.valueTo) > 0
    ) {
      return false
    }
  }
  return true
}

const compareTenders = (
  sort: ProzorroTenderListInput['sort'],
  left: ProzorroTenderAdmin,
  right: ProzorroTenderAdmin,
): number => {
  let compared = 0
  switch (sort) {
    case 'source-modified-desc':
      compared =
        new Date(right.sourceModifiedAt).getTime() -
        new Date(left.sourceModifiedAt).getTime()
      break
    case 'published-desc':
      compared =
        (right.publishedAt ? new Date(right.publishedAt).getTime() : 0) -
        (left.publishedAt ? new Date(left.publishedAt).getTime() : 0)
      break
    case 'tender-start-asc':
      compared =
        (left.tenderPeriod.startAt
          ? new Date(left.tenderPeriod.startAt).getTime()
          : Number.MAX_SAFE_INTEGER) -
        (right.tenderPeriod.startAt
          ? new Date(right.tenderPeriod.startAt).getTime()
          : Number.MAX_SAFE_INTEGER)
      break
    case 'value-asc':
      compared =
        left.value === null
          ? right.value === null
            ? 0
            : 1
          : right.value === null
            ? -1
            : compareProzorroDecimals(left.value.amount, right.value.amount)
      break
    case 'value-desc':
      compared =
        left.value === null
          ? right.value === null
            ? 0
            : 1
          : right.value === null
            ? -1
            : compareProzorroDecimals(right.value.amount, left.value.amount)
      break
  }
  return compared || left.id.localeCompare(right.id)
}

const incrementRun = (
  runs: Map<string, ProzorroImportRun>,
  runId: string,
  increments: Partial<
    Pick<
      ProzorroImportRun,
      | 'discovered'
      | 'fetched'
      | 'created'
      | 'updated'
      | 'unchanged'
      | 'rejected'
      | 'retired'
    >
  >,
): ProzorroImportRun => {
  const run = runs.get(runId)
  if (run?.state !== 'running') {
    throw new Error(`Prozorro import run ${runId} is not running.`)
  }
  const updated = {
    ...run,
    discovered: run.discovered + (increments.discovered ?? 0),
    fetched: run.fetched + (increments.fetched ?? 0),
    created: run.created + (increments.created ?? 0),
    updated: run.updated + (increments.updated ?? 0),
    unchanged: run.unchanged + (increments.unchanged ?? 0),
    rejected: run.rejected + (increments.rejected ?? 0),
    retired: run.retired + (increments.retired ?? 0),
  }
  runs.set(runId, updated)
  return updated
}

export type InMemoryProzorroTendersRepositoryOptions = {
  readonly createId?: () => string
  readonly appendSettingsAuditEvent?: ProzorroSettingsAuditWriter['append']
}

export const createInMemoryProzorroTendersRepository = (
  seed: ProzorroTendersRepositorySeed,
  options: InMemoryProzorroTendersRepositoryOptions = {},
): InMemoryProzorroTendersRepository => {
  let settings = structuredClone(seed.settings)
  const tenders = new Map(
    seed.tenders.map((tender) => [
      tender.sourceId,
      cloneProzorroTender(tender),
    ]),
  )
  const runs = new Map(
    seed.importRuns.map((run) => [run.id, cloneProzorroImportRun(run)]),
  )
  const settingsAuditEvents = (seed.settingsAuditEvents ?? []).map((event) =>
    structuredClone(event),
  )
  const createId = options.createId ?? (() => crypto.randomUUID())

  const currentTenders = (): ProzorroTenderAdmin[] =>
    [...tenders.values()].filter(
      (tender) => tender.isCurrent && tender.owners.length > 0,
    )

  const lastImport = (): ProzorroImportRun | null =>
    [...runs.values()].sort(
      (left, right) =>
        new Date(right.startedAt).getTime() -
          new Date(left.startedAt).getTime() || right.id.localeCompare(left.id),
    )[0] ?? null

  return {
    municipalityId: seed.municipalityId,

    async listPublic(input) {
      const matching = currentTenders()
        .filter((tender) => matchesList(tender, input))
        .sort((left, right) => compareTenders(input.sort, left, right))
      const start = (input.page - 1) * input.pageSize
      return {
        items: matching.slice(start, start + input.pageSize).map(toPublic),
        page: input.page,
        pageSize: input.pageSize,
        total: matching.length,
        lastSuccessfulImportAt: latestSuccessfulImportAt(runs),
        relatedDocumentsTagId: settings.relatedDocumentsTagId,
      }
    },

    async publicFacets(): Promise<ProzorroTenderFacets> {
      const current = currentTenders()
      const ownerCounts = new Map<
        string,
        { owner: ProzorroTenderOwner; count: number }
      >()
      const statusCounts = new Map<string, number>()
      const typeCounts = new Map<string, number>()
      let valueMinimum: string | null = null
      let valueMaximum: string | null = null
      for (const tender of current) {
        for (const owner of tender.owners) {
          const key = ownerKey(owner)
          const existing = ownerCounts.get(key)
          ownerCounts.set(key, {
            owner: cloneOwner(owner),
            count: (existing?.count ?? 0) + 1,
          })
        }
        statusCounts.set(
          tender.status,
          (statusCounts.get(tender.status) ?? 0) + 1,
        )
        typeCounts.set(
          tender.procurementMethodType,
          (typeCounts.get(tender.procurementMethodType) ?? 0) + 1,
        )
        if (tender.value) {
          valueMinimum =
            valueMinimum === null ||
            compareProzorroDecimals(tender.value.amount, valueMinimum) < 0
              ? tender.value.amount
              : valueMinimum
          valueMaximum =
            valueMaximum === null ||
            compareProzorroDecimals(tender.value.amount, valueMaximum) > 0
              ? tender.value.amount
              : valueMaximum
        }
      }
      return {
        owners: [...ownerCounts.values()].sort((left, right) =>
          ukrainianCollator.compare(left.owner.title, right.owner.title),
        ),
        statuses: [...statusCounts.entries()]
          .map(([value, count]) => ({ value, label: value, count }))
          .sort((left, right) =>
            ukrainianCollator.compare(left.label, right.label),
          ),
        procurementMethodTypes: [...typeCounts.entries()]
          .map(([value, count]) => ({ value, label: value, count }))
          .sort((left, right) =>
            ukrainianCollator.compare(left.label, right.label),
          ),
        valueMinimum,
        valueMaximum,
      }
    },

    async publicStatistics(input): Promise<ProzorroTenderStatistics> {
      const current = currentTenders().filter((tender) =>
        matchesDateFilters(tender, input),
      )
      const groupCounts = new Map<string, number>()
      const groupValues = new Map<string, Map<string, string>>()
      const statusCounts = new Map<string, number>()
      const edrpou = new Map<string, { active: number; completed: number }>()
      for (const tender of current) {
        groupCounts.set(
          tender.statusGroup,
          (groupCounts.get(tender.statusGroup) ?? 0) + 1,
        )
        statusCounts.set(
          tender.status,
          (statusCounts.get(tender.status) ?? 0) + 1,
        )
        if (tender.value) {
          const values = groupValues.get(tender.statusGroup) ?? new Map()
          values.set(
            tender.value.currency,
            addProzorroDecimals(
              values.get(tender.value.currency) ?? '0',
              tender.value.amount,
            ),
          )
          groupValues.set(tender.statusGroup, values)
        }
        const counts = edrpou.get(tender.procuringEntityEdrpou) ?? {
          active: 0,
          completed: 0,
        }
        if (tender.statusGroup === 'active') {
          counts.active += 1
        }
        if (tender.statusGroup === 'completed') {
          counts.completed += 1
        }
        edrpou.set(tender.procuringEntityEdrpou, counts)
      }
      const groupOrder = [
        'active',
        'completed',
        'unsuccessful',
        'cancelled',
        'other',
      ] as const
      return {
        groups: groupOrder.map((group) => ({
          group,
          count: groupCounts.get(group) ?? 0,
          valueByCurrency: [...(groupValues.get(group) ?? new Map()).entries()]
            .map(([currency, amount]) => ({ currency, amount }))
            .sort((left, right) => left.currency.localeCompare(right.currency)),
        })),
        byStatus: [...statusCounts.entries()]
          .map(([status, count]) => ({ status, count }))
          .sort((left, right) =>
            ukrainianCollator.compare(left.status, right.status),
          ),
        byEdrpou: [...edrpou.entries()]
          .map(([code, counts]) => ({ edrpou: code, ...counts }))
          .sort((left, right) => left.edrpou.localeCompare(right.edrpou)),
        total: current.length,
        lastSuccessfulImportAt: latestSuccessfulImportAt(runs),
      }
    },

    async adminOverview() {
      const currentTenderCount = currentTenders().length
      const latestImport = lastImport()
      return {
        settings: structuredClone(settings),
        currentTenderCount,
        retainedTenderCount: tenders.size - currentTenderCount,
        lastImport: latestImport ? cloneProzorroImportRun(latestImport) : null,
      }
    },

    async updateSettings(expectedRevision, relatedDocumentsTagId, mutation) {
      if (settings.revision !== expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      const updated = {
        relatedDocumentsTagId,
        revision: settings.revision + 1,
      }
      const event: ProzorroSettingsAuditEvent = {
        featureKey: 'prozorro-tenders',
        action: 'prozorro-tenders.settings.updated',
        actor: { kind: 'authenticated', ...mutation.actor },
        requestId: mutation.requestId,
        target: { type: 'prozorro-tenders-settings', id: 'singleton' },
        details: {
          previousRevision: settings.revision,
          revision: updated.revision,
          previousRelatedDocumentsTagId: settings.relatedDocumentsTagId,
          relatedDocumentsTagId,
        },
        occurredAt: mutation.occurredAt,
      }
      await options.appendSettingsAuditEvent?.(event)
      settingsAuditEvents.push(structuredClone(event))
      settings = updated
      return { kind: 'saved', settings: structuredClone(settings) }
    },

    async beginImport(request): Promise<ProzorroImportBeginResult> {
      const byKey = [...runs.values()].find(
        (run) => run.idempotencyKey === request.idempotencyKey,
      )
      if (byKey) {
        return { kind: 'existing', run: cloneProzorroImportRun(byKey) }
      }
      const running = [...runs.values()].find((run) => run.state === 'running')
      if (running) {
        return { kind: 'already-running', run: cloneProzorroImportRun(running) }
      }
      const run: ProzorroImportRun = {
        id: request.id,
        idempotencyKey: request.idempotencyKey,
        state: 'running',
        startedAt: request.startedAt.toISOString(),
        finishedAt: null,
        discovered: 0,
        fetched: 0,
        created: 0,
        updated: 0,
        unchanged: 0,
        rejected: 0,
        retired: 0,
        failureCode: null,
      }
      runs.set(run.id, run)
      return { kind: 'started', run: cloneProzorroImportRun(run) }
    },

    async listCurrentSourceIds() {
      return [...tenders.values()]
        .filter((tender) => tender.isCurrent)
        .map((tender) => tender.sourceId)
        .sort((left, right) => left.localeCompare(right))
    },

    async noteDiscovered(runId, count) {
      incrementRun(runs, runId, { discovered: count })
    },

    async noteRejected(runId, count = 1, fetched = false) {
      incrementRun(runs, runId, {
        rejected: count,
        fetched: fetched ? count : 0,
      })
    },

    async retireImportedTender(sourceId, mutation) {
      const previous = tenders.get(sourceId)
      if (!previous) {
        incrementRun(runs, mutation.runId, { fetched: 1, rejected: 1 })
        return 'missing'
      }
      tenders.set(sourceId, {
        ...previous,
        owners: [],
        lastSeenImportRunId: mutation.runId,
        lastSeenAt: mutation.seenAt.toISOString(),
        isCurrent: false,
      })
      if (!previous.isCurrent) {
        incrementRun(runs, mutation.runId, { fetched: 1, unchanged: 1 })
        return 'unchanged'
      }
      incrementRun(runs, mutation.runId, { fetched: 1, retired: 1 })
      return 'retired'
    },

    async upsertImportedTender(imported: ProzorroImportedTender, mutation) {
      const previous = tenders.get(imported.tender.sourceId)
      const nextOwners = imported.owners
        .map(cloneOwner)
        .sort((left, right) => ownerKey(left).localeCompare(ownerKey(right)))
      if (
        previous &&
        new Date(imported.tender.sourceModifiedAt).getTime() <
          new Date(previous.sourceModifiedAt).getTime()
      ) {
        incrementRun(runs, mutation.runId, { fetched: 1, rejected: 1 })
        tenders.set(previous.sourceId, {
          ...previous,
          owners: nextOwners,
          lastSeenImportRunId: mutation.runId,
          lastSeenAt: mutation.seenAt.toISOString(),
          isCurrent: nextOwners.length > 0,
        })
        return 'rejected-stale'
      }
      const ownersChanged =
        JSON.stringify(previous?.owners.map(ownerKey).sort() ?? []) !==
        JSON.stringify(nextOwners.map(ownerKey))
      const unchanged =
        previous !== undefined &&
        new Date(previous.sourceModifiedAt).getTime() ===
          new Date(imported.tender.sourceModifiedAt).getTime() &&
        previous.sourcePayloadSha256 === imported.tender.sourcePayloadSha256 &&
        !ownersChanged
      if (unchanged) {
        tenders.set(previous.sourceId, {
          ...previous,
          owners: nextOwners,
          lastSeenImportRunId: mutation.runId,
          lastSeenAt: mutation.seenAt.toISOString(),
          isCurrent: nextOwners.length > 0,
        })
        incrementRun(runs, mutation.runId, { fetched: 1, unchanged: 1 })
        return 'unchanged'
      }
      const record = prozorroTenderAdminSchema.parse({
        id: previous?.id ?? createId(),
        sourceId: imported.tender.sourceId,
        tenderId: imported.tender.tenderId,
        title: imported.tender.title,
        description: imported.tender.description,
        procuringEntityEdrpou: imported.tender.procuringEntityEdrpou,
        owners: nextOwners,
        status: imported.tender.status,
        statusGroup: classifyProzorroTenderStatus(imported.tender.status),
        procurementMethod: imported.tender.procurementMethod,
        procurementMethodType: imported.tender.procurementMethodType,
        numberOfBids: imported.tender.numberOfBids,
        publishedAt: imported.tender.publishedAt,
        sourceModifiedAt: imported.tender.sourceModifiedAt,
        enquiryPeriod: imported.tender.enquiryPeriod,
        tenderPeriod: imported.tender.tenderPeriod,
        value: imported.tender.value,
        externalUrl: imported.tender.externalUrl,
        sourcePayloadSha256: imported.tender.sourcePayloadSha256,
        lastSeenImportRunId: mutation.runId,
        lastSeenAt: mutation.seenAt.toISOString(),
        isCurrent: nextOwners.length > 0,
      })
      tenders.set(record.sourceId, record)
      const outcome = previous === undefined ? 'created' : 'updated'
      incrementRun(runs, mutation.runId, { fetched: 1, [outcome]: 1 })
      return outcome
    },

    async completeImport(runId, activeOwners, finishedAt, mode = 'snapshot') {
      const activeKeys = new Set(activeOwners.map(ownerKey))
      let retired = 0
      for (const [sourceId, tender] of tenders) {
        const retainedOwners = tender.owners.filter((owner) =>
          activeKeys.has(ownerKey(owner)),
        )
        const seenInRun = tender.lastSeenImportRunId === runId
        const isCurrent =
          retainedOwners.length > 0 &&
          (mode === 'incremental' ? tender.isCurrent : seenInRun)
        if (tender.isCurrent && !isCurrent) {
          retired += 1
        }
        tenders.set(sourceId, {
          ...tender,
          owners: retainedOwners,
          isCurrent,
        })
      }
      const running = incrementRun(runs, runId, { retired })
      const completed: ProzorroImportRun = {
        ...running,
        state: 'succeeded',
        finishedAt: finishedAt.toISOString(),
        failureCode: null,
      }
      runs.set(runId, completed)
      return cloneProzorroImportRun(completed)
    },

    async failImport(runId, failureCode, finishedAt) {
      const run = runs.get(runId)
      if (run?.state !== 'running') {
        throw new Error(`Prozorro import run ${runId} is not running.`)
      }
      const failed: ProzorroImportRun = {
        ...run,
        state: 'failed',
        finishedAt: finishedAt.toISOString(),
        failureCode: failureCode.slice(0, 100),
      }
      runs.set(runId, failed)
      return cloneProzorroImportRun(failed)
    },

    listAllTenderRecords: () =>
      [...tenders.values()]
        .map(cloneProzorroTender)
        .sort((left, right) => left.sourceId.localeCompare(right.sourceId)),
    listImportRuns: () =>
      [...runs.values()]
        .map(cloneProzorroImportRun)
        .sort((left, right) => left.startedAt.localeCompare(right.startedAt)),
    listSettingsAuditEvents: () =>
      settingsAuditEvents.map((event) => structuredClone(event)),
  }
}
