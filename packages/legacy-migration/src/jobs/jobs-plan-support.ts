import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import { JobsImportError } from './jobs-error'
import type { JobsIssue } from './jobs-model'

export type JobsSourceIdentity = {
  readonly entityType: string
  readonly legacyId: string
}

export const sourceIdentity = (
  entityType: string,
  legacyId: string,
): JobsSourceIdentity => ({ entityType, legacyId })

export const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

export class JobsIssues {
  readonly values: JobsIssue[] = []

  add(
    identity: JobsSourceIdentity,
    issue: Omit<JobsIssue, 'entityType' | 'legacyId'>,
  ): void {
    this.values.push({ ...identity, ...issue })
  }
}

export const uniqueDecisionMap = <Value>(
  values: readonly Value[],
  keyFor: (value: Value) => string,
  label: string,
): ReadonlyMap<string, Value> => {
  const result = new Map<string, Value>()
  for (const value of values) {
    const key = keyFor(value)
    if (result.has(key)) {
      throw new JobsImportError(
        'JOBS_DECISION_DUPLICATE',
        `Jobs reviewed decisions contain a duplicate ${label}`,
      )
    }
    result.set(key, value)
  }
  return result
}

export const sourceMap = <Value>(
  values: readonly Value[],
  idFor: (value: Value) => string,
  entityType: string,
  issues: JobsIssues,
): ReadonlyMap<string, Value> => {
  const result = new Map<string, Value>()
  for (const value of values) {
    const id = idFor(value)
    if (result.has(id)) {
      issues.add(sourceIdentity(entityType, id), {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'id',
        message: 'Legacy Jobs identity appears more than once',
      })
    } else {
      result.set(id, value)
    }
  }
  return result
}

export const sameJson = (left: unknown, right: unknown): boolean =>
  checksumJson(left as JsonValue) === checksumJson(right as JsonValue)

export const safeIssueSort = (left: JobsIssue, right: JobsIssue): number =>
  [left.entityType, left.legacyId, left.code, left.path]
    .join('\u001f')
    .localeCompare(
      [right.entityType, right.legacyId, right.code, right.path].join('\u001f'),
    )

export const exactOptionalText = (
  value: string | null,
  options: {
    readonly identity: JobsSourceIdentity
    readonly path: string
    readonly maximum: number
    readonly issues: JobsIssues
  },
): string | null => {
  if (value === null) return null
  if (
    value.length === 0 ||
    value.length > options.maximum ||
    value.trim() !== value
  ) {
    options.issues.add(options.identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: options.path,
      message: 'Legacy Jobs text does not fit the target exactly',
    })
    return null
  }
  return value
}

export const exactRequiredText = (
  value: string,
  options: {
    readonly identity: JobsSourceIdentity
    readonly path: string
    readonly maximum: number
    readonly issues: JobsIssues
  },
): string => {
  const exact = exactOptionalText(value, options)
  return exact ?? 'Invalid legacy value'
}

export const validateTimestampOrder = (
  value: { readonly createdAt: string; readonly updatedAt: string },
  identity: JobsSourceIdentity,
  issues: JobsIssues,
): void => {
  if (Date.parse(value.updatedAt) < Date.parse(value.createdAt)) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-timestamp-order',
      path: 'updatedAt',
      message: 'Legacy Jobs timestamps are not monotonic',
    })
  }
}

export type JobsSourceEdge = { readonly a: string; readonly b: string }

export const oneRelatedId = (options: {
  readonly edges: readonly JobsSourceEdge[]
  readonly match: 'a' | 'b'
  readonly id: string
  readonly other: 'a' | 'b'
  readonly required: boolean
  readonly identity: JobsSourceIdentity
  readonly path: string
  readonly issues: JobsIssues
}): string | null => {
  const matches = options.edges.filter(
    (edge) => edge[options.match] === options.id,
  )
  if (matches.length > 1) {
    options.issues.add(options.identity, {
      severity: 'blocker',
      code: 'relation-conflict',
      path: options.path,
      message: 'Legacy Jobs relation has multiple values for a singular field',
    })
  }
  const related = matches[0]?.[options.other] ?? null
  if (options.required && related === null) {
    options.issues.add(options.identity, {
      severity: 'blocker',
      code: 'orphan-source-row',
      path: options.path,
      message: 'Required legacy Jobs relation is missing',
    })
  }
  return related
}

export const validateRelationEndpoints = (options: {
  readonly relationName: string
  readonly edges: readonly JobsSourceEdge[]
  readonly aIds: ReadonlySet<string>
  readonly bIds: ReadonlySet<string>
  readonly issues: JobsIssues
}): void => {
  const seen = new Set<string>()
  for (const edge of options.edges) {
    const key = `${edge.a}\u001f${edge.b}`
    const identity = sourceIdentity(options.relationName, key)
    if (seen.has(key)) {
      options.issues.add(identity, {
        severity: 'blocker',
        code: 'relation-conflict',
        path: 'edge',
        message: 'Legacy Jobs relation contains a duplicate edge',
      })
    }
    seen.add(key)
    if (!options.aIds.has(edge.a) || !options.bIds.has(edge.b)) {
      options.issues.add(identity, {
        severity: 'blocker',
        code: 'orphan-source-row',
        path: 'edge',
        message: 'Legacy Jobs relation points to a missing source row',
      })
    }
  }
}
