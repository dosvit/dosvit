import {
  servicesExternalUrlSchema,
  servicesSlugSchema,
} from '@dosvit/contracts/services'

import type { ServicesIssue } from './services-model'

type SourceIdentity = {
  readonly entityType: string
  readonly legacyId: string
}

export class ServicesPlanIssues {
  readonly values: ServicesIssue[] = []

  add(
    identity: SourceIdentity,
    issue: Omit<ServicesIssue, 'entityType' | 'legacyId'>,
  ): void {
    this.values.push({ ...issue, ...identity })
  }
}

export const uniqueLegacyIndex = <Record extends { readonly id: string }>(
  entityType: string,
  records: readonly Record[],
  issues: ServicesPlanIssues,
): ReadonlyMap<string, Record> => {
  const index = new Map<string, Record>()
  for (const record of records) {
    if (index.has(record.id)) {
      issues.add(
        { entityType, legacyId: record.id },
        {
          severity: 'blocker',
          code: 'duplicate-source-identity',
          path: 'id',
          message: `Legacy ${entityType} identity is duplicated`,
        },
      )
      continue
    }
    index.set(record.id, record)
  }
  return index
}

export const exactUkrainianTranslation = <
  Translation extends { readonly lang: string },
>(
  identity: SourceIdentity,
  translations: readonly Translation[],
  issues: ServicesPlanIssues,
): Translation | null => {
  const ukrainian = translations.filter(({ lang }) => lang === 'uk')
  const unmapped = translations.filter(({ lang }) => lang !== 'uk')
  if (ukrainian.length === 1 && unmapped.length === 0) {
    return ukrainian[0] ?? null
  }
  issues.add(identity, {
    severity: 'blocker',
    code: 'invalid-ukrainian-translation',
    path: 'translations',
    message: 'Exactly one uk translation and no unreviewed locale are required',
  })
  return ukrainian[0] ?? null
}

export const targetText = (
  identity: SourceIdentity,
  path: string,
  raw: string,
  maximum: number,
  issues: ServicesPlanIssues,
): string => {
  const value = raw.trim()
  if (value.length === 0 || value.length > maximum || value !== raw) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path,
      message: `${path} must already be nonblank, trimmed, and at most ${maximum} characters`,
    })
  }
  return value
}

export const targetNullableText = (
  identity: SourceIdentity,
  path: string,
  raw: string | null,
  maximum: number,
  issues: ServicesPlanIssues,
): string | null => {
  if (raw === null) {
    return null
  }
  return targetText(identity, path, raw, maximum, issues)
}

export const targetSlug = (
  identity: SourceIdentity,
  path: string,
  raw: string | null,
  issues: ServicesPlanIssues,
): string | null => {
  if (raw === null) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'missing-route-identity',
      path,
      message: `${path} is absent and cannot be fabricated`,
    })
    return null
  }
  const result = servicesSlugSchema.safeParse(raw)
  if (!result.success || result.data !== raw) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path,
      message: `${path} is not an already-normalized target slug`,
    })
    return raw.trim().toLowerCase()
  }
  return result.data
}

export const targetExternalUrl = (
  identity: SourceIdentity,
  path: string,
  raw: string | null,
  required: boolean,
  issues: ServicesPlanIssues,
): string | null => {
  if (raw === null) {
    if (required) {
      issues.add(identity, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path,
        message: `${path} is required and cannot be fabricated`,
      })
    }
    return null
  }
  const result = servicesExternalUrlSchema.safeParse(raw)
  if (!result.success || result.data !== raw) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path,
      message: `${path} is not an allowed canonical HTTP(S) URL`,
    })
    return raw.trim()
  }
  return result.data
}

export const targetSort = (
  identity: SourceIdentity,
  path: string,
  raw: number | null,
  issues: ServicesPlanIssues,
): number => {
  if (raw === null) {
    issues.add(identity, {
      severity: 'warning',
      code: 'nullable-sort-normalized',
      path,
      message: 'Legacy null sort is mapped to the documented stable default 0',
    })
    return 0
  }
  if (raw < 0 || raw > 1_000_000) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path,
      message: `${path} is outside the target range 0..1000000`,
    })
  }
  return raw
}

export const targetIcon = (
  identity: SourceIdentity,
  raw: string | null,
  issues: ServicesPlanIssues,
): number | null => {
  if (raw === null) {
    return null
  }
  if (!/^(?:[1-9]|1[0-5])$/u.test(raw)) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path: 'icon',
      message: 'Legacy icon must be an exact key from 1 through 15',
    })
    return null
  }
  return Number(raw)
}

export const orderedRelationIds = (
  identity: SourceIdentity,
  path: string,
  ids: readonly string[],
  issues: ServicesPlanIssues,
): readonly string[] => {
  if (new Set(ids).size !== ids.length) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-relation',
      path,
      message: `${path} contains a duplicate relation`,
    })
  }
  if (ids.length > 0) {
    issues.add(identity, {
      severity: 'warning',
      code: 'relation-order-fallback',
      path,
      message:
        'Legacy relation has no semantic position; export order is the reviewed createdAt/ID fallback',
    })
  }
  return [...new Set(ids)]
}

export const canonicalFallbackRelationIds = <
  Record extends { readonly createdAt: string },
>(
  identity: SourceIdentity,
  path: string,
  ids: readonly string[],
  records: ReadonlyMap<string, Record>,
  issues: ServicesPlanIssues,
): readonly string[] => {
  const canonical = [...ids].sort((left, right) => {
    const leftRecord = records.get(left)
    const rightRecord = records.get(right)
    return (
      (leftRecord?.createdAt ?? '').localeCompare(
        rightRecord?.createdAt ?? '',
      ) || left.localeCompare(right)
    )
  })
  if (JSON.stringify(canonical) !== JSON.stringify(ids)) {
    issues.add(identity, {
      severity: 'blocker',
      code: 'invalid-relation',
      path,
      message:
        'Exported relation order does not match the reviewed createdAt/source-ID fallback',
    })
  }
  return canonical
}

export const addDuplicateSlugIssues = (
  kind: 'Section' | 'Service',
  rows: readonly { readonly id: string; readonly slug: string | null }[],
  issues: ServicesPlanIssues,
): void => {
  const owners = new Map<string, string>()
  for (const row of rows) {
    if (row.slug === null) {
      continue
    }
    const prior = owners.get(row.slug)
    if (!prior) {
      owners.set(row.slug, row.id)
      continue
    }
    for (const legacyId of [prior, row.id]) {
      issues.add(
        { entityType: kind, legacyId },
        {
          severity: 'blocker',
          code: 'duplicate-target-slug',
          path: 'slug',
          message: `Target slug ${row.slug} is shared by multiple legacy ${kind} rows`,
        },
      )
    }
  }
}
