import type { LegacyRecordIdentity } from '../migration-model'
import type { PlatformLegacyRedirectPlan } from '../platform-legacy-redirects'
import type { VerifiedAppealsTransformDecisions } from './appeals-decisions'
import type {
  AppealsContentEvidence,
  AppealsImportedStatus,
  AppealsPlanRecord,
} from './appeals-model'
import type { AppealsDictionaryPlan } from './appeals-plan-dictionaries'
import type { AppealsFilesPlanner } from './appeals-plan-files'
import {
  type AppealsIssues,
  appealsIdentity,
  exactAppealsText,
} from './appeals-plan-issues'
import type { AppealsReferenceResolver } from './appeals-plan-references'
import { convertAppealsRichText } from './appeals-rich-text'
import type { VerifiedAppealsSourceExport } from './appeals-source'

type TargetIdFor = (identity: LegacyRecordIdentity) => string

const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const typeByLegacy = {
  PROPOSAL: 'proposal',
  COMPLIANT: 'complaint',
  APPLICATION: 'application',
} as const

const increment = (counts: Map<string, number>, key: string): void => {
  counts.set(key, (counts.get(key) ?? 0) + 1)
}

const statusPlaceholder: AppealsImportedStatus = {
  id: '00000000-0000-4000-8000-000000000000',
  code: 'unresolved',
  label: 'Unresolved legacy status',
  color: '#000000',
  behavior: 'legacy-other',
  isPublic: false,
  isInitial: false,
  isTerminal: false,
  isActive: false,
  position: 0,
  revision: 0,
  createdAt: '1970-01-01T00:00:00.000Z',
  updatedAt: '1970-01-01T00:00:00.000Z',
}

export type AppealsRecordsPlan = {
  readonly appealRecords: readonly AppealsPlanRecord[]
  readonly eventRecords: readonly AppealsPlanRecord[]
  readonly contentEvidence: readonly AppealsContentEvidence[]
  readonly dimensionCounts: Readonly<Record<string, number>>
  readonly publicRoutes: readonly string[]
  readonly legacyRedirects: readonly PlatformLegacyRedirectPlan[]
}

export const buildAppealsRecords = (input: {
  readonly source: VerifiedAppealsSourceExport['source']
  readonly decisions: VerifiedAppealsTransformDecisions
  readonly targetIdFor: TargetIdFor
  readonly dictionaries: AppealsDictionaryPlan
  readonly references: AppealsReferenceResolver
  readonly files: AppealsFilesPlanner
  readonly issues: AppealsIssues
}): AppealsRecordsPlan => {
  const appealRecords: AppealsPlanRecord[] = []
  const eventRecords: AppealsPlanRecord[] = []
  const contentEvidence: AppealsContentEvidence[] = []
  const legacyRedirects: PlatformLegacyRedirectPlan[] = []
  const dimensions = new Map<string, number>()
  const publicRoutes =
    input.source.manifest.featureAssignment === 'active'
      ? new Set([
          '/appeals',
          '/appeals/list',
          '/appeals/rules',
          '/appeals/submit',
          '/appeals/terms',
        ])
      : new Set<string>()
  const usedHistoryIds = new Set<string>()
  const seenNumbers = new Set<string>()

  for (const appeal of [...input.source.records.appeals].sort(
    (left, right) =>
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
  )) {
    const identity = appealsIdentity('appeal', appeal.id)
    if (Date.parse(appeal.updatedAt) < Date.parse(appeal.createdAt)) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'updatedAt',
        message: 'Legacy Appeal timestamps do not fit target order',
      })
    }
    const number = exactAppealsText(appeal.no, {
      identity,
      path: 'no',
      maximum: 100,
      issues: input.issues,
    })
    if (seenNumbers.has(number)) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'duplicate-number',
        path: 'no',
        message: 'Legacy Appeal number is not unique',
      })
    }
    seenNumbers.add(number)
    if (appeal.type === null) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'type',
        message: 'Legacy Appeal type requires an explicit source value',
      })
    }
    if (appeal.public === null) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'public',
        message: 'Legacy Appeal privacy requires an explicit source value',
      })
    }
    const targetType = appeal.type ? typeByLegacy[appeal.type] : 'proposal'
    const targetSource = appeal.source === 'CLIENT' ? 'citizen' : 'admin'
    const targetPublic = appeal.public ?? false
    const topicTarget = appeal.topicId
      ? input.dictionaries.topicTargets.get(appeal.topicId)
      : undefined
    const currentStatus = appeal.statusId
      ? input.dictionaries.statuses.get(appeal.statusId)
      : undefined
    if (!topicTarget) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'relation-conflict',
        path: 'topicId',
        message: 'Legacy Appeal Topic relation does not resolve',
      })
    }
    if (!currentStatus) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'relation-conflict',
        path: 'statusId',
        message: 'Legacy Appeal current Status relation does not resolve',
      })
    }
    const body = convertAppealsRichText(
      appeal.body,
      identity,
      'body',
      input.issues,
    )
    if (
      !body.text ||
      new TextEncoder().encode(body.html).byteLength > 1_000_000
    ) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-rich-text',
        path: 'body',
        message: 'Legacy Appeal body does not fit target content constraints',
      })
    }
    const response =
      appeal.responseBody === null
        ? null
        : convertAppealsRichText(
            appeal.responseBody,
            identity,
            'responseBody',
            input.issues,
          )
    if (
      response &&
      new TextEncoder().encode(response.html).byteLength > 1_000_000
    ) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-rich-text',
        path: 'responseBody',
        message:
          'Legacy Appeal response does not fit target content constraints',
      })
    }
    const author = input.references.authorFor(appeal)
    const submittedBy = input.references.submitterFor(appeal, author)
    const address = input.references.addressFor(appeal)
    const responsible = input.references.responsibleFor(appeal)
    const appealIdentity = targetIdentity('appeal', appeal.id)
    const appealTargetId = input.targetIdFor(appealIdentity)
    legacyRedirects.push({
      id: input.targetIdFor({
        entityType: 'platform-legacy-redirect',
        legacyId: `Appeal:${appeal.id}`,
      }),
      municipalityId: input.source.manifest.municipalityId,
      featureKey: 'appeals',
      fromPath: `/appeals/list/${encodeURIComponent(appeal.id)}`,
      toPath: `/appeals/list/${appealTargetId}`,
      createdAt: appeal.createdAt,
      updatedAt: appeal.updatedAt,
    })

    const histories = input.source.records.histories
      .filter(({ appealId }) => appealId === appeal.id)
      .sort(
        (left, right) =>
          left.createdAt.localeCompare(right.createdAt) ||
          left.id.localeCompare(right.id),
      )
    if (histories.length === 0 || histories.length > 1_000) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'history-current-mismatch',
        path: 'history',
        message: 'Legacy Appeal History count does not fit the target',
      })
    }
    let previous: AppealsImportedStatus | null = null
    let finalLegacyStatusId: string | null = null
    for (const [position, history] of histories.entries()) {
      usedHistoryIds.add(history.id)
      const toStatus = history.statusId
        ? input.dictionaries.statuses.get(history.statusId)
        : undefined
      if (!toStatus) {
        input.issues.add(appealsIdentity('history', history.id), {
          severity: 'blocker',
          code: 'history-current-mismatch',
          path: 'statusId',
          message: 'Legacy Appeal History Status relation does not resolve',
        })
      }
      if (
        Date.parse(history.updatedAt) < Date.parse(history.createdAt) ||
        Date.parse(history.createdAt) < Date.parse(appeal.createdAt) ||
        Date.parse(history.createdAt) > Date.parse(appeal.updatedAt)
      ) {
        input.issues.add(appealsIdentity('history', history.id), {
          severity: 'warning',
          code: 'history-anomaly',
          path: 'createdAt',
          message: 'Legacy Appeal History timestamp order is anomalous',
        })
      }
      if (position === 0 && toStatus && !toStatus.isInitial) {
        input.issues.add(appealsIdentity('history', history.id), {
          severity: 'warning',
          code: 'history-anomaly',
          path: 'statusId',
          message: 'Legacy Appeal starts in a non-initial reviewed Status',
        })
      }
      if (previous && toStatus && previous.id === toStatus.id) {
        input.issues.add(appealsIdentity('history', history.id), {
          severity: 'warning',
          code: 'history-anomaly',
          path: 'statusId',
          message: 'Legacy Appeal History repeats a consecutive Status',
        })
      }
      if (previous && toStatus) {
        const edge = `${histories[position - 1]?.statusId ?? ''}\u001f${history.statusId ?? ''}`
        const requirement = input.dictionaries.transitionRequirements.get(edge)
        if (requirement?.requiresResponse && response === null) {
          input.issues.add(appealsIdentity('history', history.id), {
            severity: 'blocker',
            code: 'invalid-target-value',
            path: 'responseBody',
            message:
              'Reviewed historical Status edge requires an Appeal response',
          })
        }
        if (requirement?.requiresResponsible && responsible === null) {
          input.issues.add(appealsIdentity('history', history.id), {
            severity: 'blocker',
            code: 'invalid-target-value',
            path: 'responsible',
            message: 'Reviewed historical Status edge requires responsibility',
          })
        }
      }
      input.issues.add(appealsIdentity('history', history.id), {
        severity: 'warning',
        code: 'history-actor-unavailable',
        path: 'actor',
        message: 'Legacy Appeal History has no persisted acting user',
      })
      input.issues.add(appealsIdentity('history', history.id), {
        severity: 'warning',
        code: 'history-status-snapshot-unavailable',
        path: 'statusSnapshot',
        message: 'Legacy History uses the reviewed cutover Status snapshot',
      })
      const resolvedStatus = toStatus ?? statusPlaceholder
      eventRecords.push({
        identity: targetIdentity('appeal-status-event', history.id),
        value: {
          kind: 'status-event',
          appealId: appealTargetId,
          position,
          fromStatus: previous,
          toStatus: resolvedStatus,
          actor: {
            actorId: input.decisions.unknownHistoryActor.targetActorId,
            displayName: exactAppealsText(
              input.decisions.unknownHistoryActor.displayName,
              {
                identity: appealsIdentity('reviewed-decision', 'history-actor'),
                path: 'unknownHistoryActor.displayName',
                maximum: 300,
                issues: input.issues,
              },
            ),
            email: null,
            phone: null,
          },
          reason: null,
          imported: true,
          createdAt: history.createdAt,
        },
      })
      previous = resolvedStatus
      finalLegacyStatusId = history.statusId
    }
    if (finalLegacyStatusId !== appeal.statusId) {
      input.issues.add(identity, {
        severity: 'blocker',
        code: 'history-current-mismatch',
        path: 'statusId',
        message:
          'Final legacy History Status disagrees with current Appeal Status',
      })
    }

    appealRecords.push({
      identity: appealIdentity,
      value: {
        kind: 'appeal',
        number,
        source: targetSource,
        type: targetType,
        isPublic: targetPublic,
        topicId: topicTarget ?? '00000000-0000-4000-8000-000000000000',
        statusId: currentStatus?.id ?? statusPlaceholder.id,
        author,
        submittedBy,
        body: body.content,
        bodyHtml: body.html,
        bodyText: body.text || 'Invalid legacy body',
        response: response?.content ?? null,
        responseHtml: response?.html ?? null,
        responseText: response?.text ?? null,
        address,
        responsible,
        revision: 0,
        createdAt: appeal.createdAt,
        updatedAt: appeal.updatedAt,
      },
    })
    input.files.planFor(appeal, appealTargetId)
    contentEvidence.push({
      appealLegacyId: appeal.id,
      rawType: appeal.type,
      bodySourceSha256: body.sourceSha256,
      bodyTargetSha256: body.targetSha256,
      responseSourceSha256: response?.sourceSha256 ?? null,
      responseTargetSha256: response?.targetSha256 ?? null,
    })
    const sourcePrivacy =
      appeal.public === null ? 'null' : appeal.public ? 'public' : 'private'
    increment(dimensions, `source.appeal.source.${appeal.source}`)
    increment(dimensions, `source.appeal.type.${appeal.type ?? 'null'}`)
    increment(dimensions, `source.appeal.status.${appeal.statusId ?? 'null'}`)
    increment(dimensions, `source.appeal.topic.${appeal.topicId ?? 'null'}`)
    increment(dimensions, `source.appeal.privacy.${sourcePrivacy}`)
    increment(dimensions, `target.appeal.source.${targetSource}`)
    increment(dimensions, `target.appeal.type.${targetType}`)
    increment(
      dimensions,
      `target.appeal.status.${currentStatus?.id ?? statusPlaceholder.id}`,
    )
    increment(
      dimensions,
      `target.appeal.topic.${topicTarget ?? '00000000-0000-4000-8000-000000000000'}`,
    )
    increment(
      dimensions,
      `target.appeal.privacy.${targetPublic ? 'public' : 'private'}`,
    )
    if (
      input.source.manifest.featureAssignment === 'active' &&
      targetPublic &&
      currentStatus?.isPublic
    ) {
      publicRoutes.add(`/appeals/list/${appealTargetId}`)
    }
  }

  for (const history of input.source.records.histories) {
    if (!history.appealId || !usedHistoryIds.has(history.id)) {
      input.issues.add(appealsIdentity('history', history.id), {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'appealId',
        message: 'Legacy Appeal History is not connected to a valid Appeal',
      })
    }
  }
  return {
    appealRecords,
    eventRecords,
    contentEvidence,
    dimensionCounts: Object.fromEntries(
      [...dimensions].sort(([left], [right]) => left.localeCompare(right)),
    ),
    publicRoutes: [...publicRoutes].sort(),
    legacyRedirects,
  }
}
