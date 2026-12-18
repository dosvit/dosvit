import type { LegacyRecordIdentity } from '../migration-model'
import type { VerifiedAppealsTransformDecisions } from './appeals-decisions'
import type { AppealsImportedStatus, AppealsPlanRecord } from './appeals-model'
import {
  type AppealsIssues,
  appealsDecisionMap,
  appealsIdentity,
  exactAppealsText,
} from './appeals-plan-issues'
import type { VerifiedAppealsSourceExport } from './appeals-source'

type SourceRecords = VerifiedAppealsSourceExport['source']['records']
type TargetIdFor = (identity: LegacyRecordIdentity) => string

const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const byCreatedAtAndId = <Value extends { createdAt: string; id: string }>(
  left: Value,
  right: Value,
): number =>
  left.createdAt.localeCompare(right.createdAt) ||
  left.id.localeCompare(right.id)

const validTimestampOrder = (
  value: { readonly createdAt: string; readonly updatedAt: string },
  identity: ReturnType<typeof appealsIdentity>,
  issues: AppealsIssues,
): void => {
  if (Date.parse(value.updatedAt) < Date.parse(value.createdAt)) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'updatedAt',
      message: 'Legacy timestamps do not fit the Appeals target order',
    })
  }
}

const translatedLabel = (input: {
  readonly ownerId: string
  readonly ownerType: 'topic' | 'status'
  readonly translations: readonly {
    readonly id: string
    readonly lang: string
    readonly label: string
  }[]
  readonly issues: AppealsIssues
}): string => {
  const candidates = input.translations.filter(({ lang }) => lang === 'uk')
  const identity = appealsIdentity(input.ownerType, input.ownerId)
  if (candidates.length !== 1) {
    input.issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-ukrainian-translation',
      path: 'translations.label',
      message: 'Expected exactly one Ukrainian Appeals translation',
    })
    return 'Invalid legacy translation'
  }
  return exactAppealsText(candidates[0]?.label ?? null, {
    identity,
    path: 'translations.label',
    maximum: 200,
    issues: input.issues,
  })
}

const assertExactDecisionCoverage = <Value>(input: {
  readonly sourceIds: readonly string[]
  readonly decisions: ReadonlyMap<string, Value>
  readonly kind: 'topic' | 'status'
  readonly issues: AppealsIssues
}): void => {
  const sourceIds = new Set(input.sourceIds)
  for (const sourceId of sourceIds) {
    if (!input.decisions.has(sourceId)) {
      input.issues.add(appealsIdentity(input.kind, sourceId), {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'reviewedMapping',
        message: 'Appeals dictionary row lacks a reviewed target mapping',
      })
    }
  }
  for (const decisionId of input.decisions.keys()) {
    if (!sourceIds.has(decisionId)) {
      input.issues.add(appealsIdentity('reviewed-decision', decisionId), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: `${input.kind}Mappings`,
        message: 'Appeals dictionary decision does not match a source row',
      })
    }
  }
}

const addTranslationOrphanIssues = (
  records: SourceRecords,
  issues: AppealsIssues,
): void => {
  const topicIds = new Set(records.topics.map(({ id }) => id))
  for (const translation of records.topicTranslations) {
    if (!translation.topicId || !topicIds.has(translation.topicId)) {
      issues.add(appealsIdentity('topic-translation', translation.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'topicId',
        message: 'Appeals Topic translation has no valid owner',
      })
    }
  }
  const statusIds = new Set(records.statuses.map(({ id }) => id))
  for (const translation of records.statusTranslations) {
    if (!translation.statusId || !statusIds.has(translation.statusId)) {
      issues.add(appealsIdentity('status-translation', translation.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'statusId',
        message: 'Appeals Status translation has no valid owner',
      })
    }
  }
}

export type AppealsDictionaryPlan = {
  readonly records: readonly AppealsPlanRecord[]
  readonly topicTargets: ReadonlyMap<string, string>
  readonly statuses: ReadonlyMap<string, AppealsImportedStatus>
  readonly transitionRequirements: ReadonlyMap<
    string,
    {
      readonly requiresResponse: boolean
      readonly requiresResponsible: boolean
    }
  >
}

export const buildAppealsDictionaries = (input: {
  readonly records: SourceRecords
  readonly decisions: VerifiedAppealsTransformDecisions
  readonly targetIdFor: TargetIdFor
  readonly issues: AppealsIssues
}): AppealsDictionaryPlan => {
  addTranslationOrphanIssues(input.records, input.issues)
  const topicDecisions = appealsDecisionMap(
    input.decisions.topicMappings,
    ({ topicId }) => topicId,
    'topic mapping',
  )
  const statusDecisions = appealsDecisionMap(
    input.decisions.statusMappings,
    ({ statusId }) => statusId,
    'status mapping',
  )
  assertExactDecisionCoverage({
    sourceIds: input.records.topics.map(({ id }) => id),
    decisions: topicDecisions,
    kind: 'topic',
    issues: input.issues,
  })
  assertExactDecisionCoverage({
    sourceIds: input.records.statuses.map(({ id }) => id),
    decisions: statusDecisions,
    kind: 'status',
    issues: input.issues,
  })

  const topicTargets = new Map<string, string>()
  const statuses = new Map<string, AppealsImportedStatus>()
  const records: AppealsPlanRecord[] = []
  const topicCodes = new Set<string>()
  for (const [position, topic] of [...input.records.topics]
    .sort(byCreatedAtAndId)
    .entries()) {
    const decision = topicDecisions.get(topic.id)
    if (!decision) continue
    const identity = appealsIdentity('topic', topic.id)
    validTimestampOrder(topic, identity, input.issues)
    if (topicCodes.has(decision.code)) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'reviewedMapping.code',
        message: 'Appeals Topic target code is not unique',
      })
    }
    topicCodes.add(decision.code)
    if (topic.color !== null && !/^#[0-9a-f]{6}$/u.test(topic.color)) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'color',
        message: 'Legacy Topic color does not fit the Appeals target',
      })
    }
    const targetIdentityValue = targetIdentity('appeal-topic', topic.id)
    topicTargets.set(topic.id, input.targetIdFor(targetIdentityValue))
    records.push({
      identity: targetIdentityValue,
      value: {
        kind: 'topic',
        code: decision.code,
        label: translatedLabel({
          ownerId: topic.id,
          ownerType: 'topic',
          translations: input.records.topicTranslations.filter(
            ({ topicId }) => topicId === topic.id,
          ),
          issues: input.issues,
        }),
        color: topic.color,
        isActive: decision.isActive,
        position,
        revision: 0,
        createdAt: topic.createdAt,
        updatedAt: topic.updatedAt,
      },
    })
  }

  const statusCodes = new Set<string>()
  let activeInitialCount = 0
  for (const [position, status] of [...input.records.statuses]
    .sort(byCreatedAtAndId)
    .entries()) {
    const decision = statusDecisions.get(status.id)
    if (!decision) continue
    const identity = appealsIdentity('status', status.id)
    validTimestampOrder(status, identity, input.issues)
    if (statusCodes.has(decision.code)) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'reviewedMapping.code',
        message: 'Appeals Status target code is not unique',
      })
    }
    statusCodes.add(decision.code)
    if (!/^#[0-9a-f]{6}$/u.test(status.color)) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'color',
        message: 'Legacy Status color does not fit the Appeals target',
      })
    }
    if (decision.isInitial && decision.isActive) activeInitialCount += 1
    if (
      decision.isInitial &&
      (!decision.isActive ||
        decision.isTerminal ||
        decision.behavior === 'legacy-other')
    ) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'reviewedMapping.isInitial',
        message: 'Reviewed Appeals initial Status violates target invariants',
      })
    }
    const targetIdentityValue = targetIdentity('appeal-status', status.id)
    const imported: AppealsImportedStatus = {
      id: input.targetIdFor(targetIdentityValue),
      code: decision.code,
      label: translatedLabel({
        ownerId: status.id,
        ownerType: 'status',
        translations: input.records.statusTranslations.filter(
          ({ statusId }) => statusId === status.id,
        ),
        issues: input.issues,
      }),
      color: status.color,
      behavior: decision.behavior,
      isPublic: decision.isPublic,
      isInitial: decision.isInitial,
      isTerminal: decision.isTerminal,
      isActive: decision.isActive,
      position,
      revision: 0,
      createdAt: status.createdAt,
      updatedAt: status.updatedAt,
    }
    statuses.set(status.id, imported)
    const { id: _id, ...value } = imported
    records.push({
      identity: targetIdentityValue,
      value: { kind: 'status', ...value },
    })
  }
  if (activeInitialCount !== 1) {
    input.issues.add(appealsIdentity('status', 'active-initial'), {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'reviewedMapping.isInitial',
      message: 'Appeals requires exactly one active initial Status',
    })
  }

  const transitionRequirements = new Map<
    string,
    {
      readonly requiresResponse: boolean
      readonly requiresResponsible: boolean
    }
  >()
  const transitionDecisions = appealsDecisionMap(
    input.decisions.transitions,
    ({ fromStatusId, toStatusId }) => `${fromStatusId}\u001f${toStatusId}`,
    'transition edge',
  )
  for (const [edge, transition] of transitionDecisions) {
    const fromStatus = statuses.get(transition.fromStatusId)
    const toStatus = statuses.get(transition.toStatusId)
    if (
      !fromStatus ||
      !toStatus ||
      transition.fromStatusId === transition.toStatusId
    ) {
      input.issues.add(appealsIdentity('reviewed-transition', edge), {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'transitions',
        message: 'Reviewed Appeals transition has an invalid Status edge',
      })
      continue
    }
    transitionRequirements.set(edge, {
      requiresResponse: transition.requiresResponse,
      requiresResponsible: transition.requiresResponsible,
    })
    records.push({
      identity: targetIdentity('appeal-transition', edge),
      value: {
        kind: 'transition',
        fromStatusId: fromStatus.id,
        toStatusId: toStatus.id,
        requiresResponse: transition.requiresResponse,
        requiresResponsible: transition.requiresResponsible,
        isActive: transition.isActive,
        revision: 0,
      },
    })
  }
  return { records, topicTargets, statuses, transitionRequirements }
}
