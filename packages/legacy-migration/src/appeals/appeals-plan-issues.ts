import { AppealsImportError } from './appeals-error'
import type { AppealsIssue } from './appeals-model'

export type AppealsSourceIdentity = {
  readonly entityType: string
  readonly legacyId: string
}

export const appealsIdentity = (
  entityType: string,
  legacyId: string,
): AppealsSourceIdentity => ({ entityType, legacyId })

export class AppealsIssues {
  readonly values: AppealsIssue[] = []

  add(
    identity: AppealsSourceIdentity,
    issue: Omit<AppealsIssue, 'entityType' | 'legacyId'>,
  ): void {
    this.values.push({ ...identity, ...issue })
  }
}

export const exactAppealsText = (
  value: string | null,
  options: {
    readonly identity: AppealsSourceIdentity
    readonly path: string
    readonly maximum: number
    readonly issues: AppealsIssues
  },
): string => {
  if (
    value === null ||
    value.length === 0 ||
    value.length > options.maximum ||
    value.trim() !== value
  ) {
    options.issues.add(options.identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: options.path,
      message: 'Required legacy text does not fit the Appeals target',
    })
    return 'Invalid legacy value'
  }
  return value
}

export const addAppealsDuplicateIdentityIssues = (
  groups: readonly {
    readonly entityType: string
    readonly values: readonly { readonly id: string }[]
  }[],
  issues: AppealsIssues,
): void => {
  for (const group of groups) {
    const seen = new Set<string>()
    for (const value of group.values) {
      if (seen.has(value.id)) {
        issues.add(appealsIdentity(group.entityType, value.id), {
          severity: 'blocker',
          code: 'duplicate-source-identity',
          path: 'id',
          message: 'Appeals source identity appears more than once',
        })
      }
      seen.add(value.id)
    }
  }
}

export const appealsDecisionMap = <Value>(
  values: readonly Value[],
  keyFor: (value: Value) => string,
  label: string,
): ReadonlyMap<string, Value> => {
  const result = new Map<string, Value>()
  for (const value of values) {
    const key = keyFor(value)
    if (result.has(key)) {
      throw new AppealsImportError(
        'APPEALS_DECISION_DUPLICATE',
        `Appeals reviewed decisions contain a duplicate ${label}`,
      )
    }
    result.set(key, value)
  }
  return result
}
