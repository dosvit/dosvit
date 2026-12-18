import { budgetSimulatorProviderPathSchema } from '@dosvit/contracts/budget-simulator'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import type {
  BudgetSimulatorIssue,
  BudgetSimulatorPlan,
} from './budget-simulator-model'
import type { BudgetSimulatorSourceExport } from './budget-simulator-source'

export const buildBudgetSimulatorPlan = (
  source: BudgetSimulatorSourceExport,
): BudgetSimulatorPlan => {
  const issues: BudgetSimulatorIssue[] = [
    ...source.manifest.unexpectedBusinessTables.map(
      (table): BudgetSimulatorIssue => ({
        severity: 'blocker',
        code: 'unexpected-business-table',
        entityType: 'SourceSchema',
        legacyId: table,
        path: 'manifest.unexpectedBusinessTables',
        message:
          'Unexpected business table requires a reviewed source decision',
      }),
    ),
    ...source.manifest.abandonedPrefixedTables.map(
      (table): BudgetSimulatorIssue => ({
        severity: 'blocker',
        code: 'abandoned-migration-residue',
        entityType: 'SourceSchema',
        legacyId: table,
        path: 'manifest.abandonedPrefixedTables',
        message:
          'Prefixed migration residue requires a reviewed source decision',
      }),
    ),
  ]

  const seenIds = new Set<string>()
  for (const row of source.records.iframes) {
    if (seenIds.has(row.id)) {
      issues.push({
        severity: 'blocker',
        code: 'duplicate-source-identity',
        entityType: 'Iframe',
        legacyId: row.id,
        path: 'id',
        message: 'Iframe source identity is duplicated',
      })
    }
    seenIds.add(row.id)
  }

  if (source.records.iframes.length > 1) {
    issues.push({
      severity: 'blocker',
      code: 'multiple-source-rows',
      entityType: 'Iframe',
      legacyId: 'multiple',
      path: 'records.iframes',
      message:
        'Legacy first-row selection has no ordering; more than one Iframe row cannot be selected automatically',
    })
  }

  const selected =
    source.records.iframes.length === 1 ? source.records.iframes[0] : undefined
  let providerPath: string | null = null
  if (!selected) {
    if (source.records.iframes.length === 0) {
      issues.push({
        severity: 'warning',
        code: 'source-has-no-settings-row',
        entityType: 'Iframe',
        legacyId: 'none',
        path: 'records.iframes',
        message:
          'No source row maps explicitly to unconfigured target settings',
      })
    }
  } else {
    const parsed = budgetSimulatorProviderPathSchema.safeParse(selected.slug)
    if (!parsed.success) {
      issues.push({
        severity: 'blocker',
        code: 'invalid-provider-path',
        entityType: 'Iframe',
        legacyId: selected.id,
        path: 'slug',
        message: 'Iframe slug is not one safe provider-owned path segment',
      })
    } else if (parsed.data !== selected.slug) {
      issues.push({
        severity: 'blocker',
        code: 'provider-path-normalization-required',
        entityType: 'Iframe',
        legacyId: selected.id,
        path: 'slug',
        message: 'Iframe slug would require silent trimming or normalization',
      })
    } else {
      providerPath = parsed.data
    }
  }

  const record = {
    identity: {
      entityType: 'budget-simulator-settings',
      legacyId: selected?.id ?? '__unconfigured__',
    },
    value: {
      kind: 'budget-simulator-settings' as const,
      legacyRowId: selected?.id ?? null,
      providerPath,
      revision: 1 as const,
      importedAt: new Date(source.manifest.capturedAt).toISOString(),
    },
  }

  return {
    sourceVersion: source.manifest.sourceVersion,
    featureEnabled: source.manifest.featureAssignment === 'active',
    records: [record],
    issues,
    counts: {
      sourceRows: source.records.iframes.length,
      selectedRows: selected ? 1 : 0,
      configuredRows: providerPath === null ? 0 : 1,
    },
    routes:
      source.manifest.featureAssignment === 'active'
        ? ['/budget-simulator']
        : [],
    sourceInventoryChecksum: checksumJson({
      version: source.manifest.sourceVersion,
      schemaFingerprint: source.manifest.schemaFingerprint,
      businessTableNames: source.manifest.businessTableNames,
      unexpectedBusinessTables: source.manifest.unexpectedBusinessTables,
      abandonedPrefixedTables: source.manifest.abandonedPrefixedTables,
      sourceCounts: source.manifest.sourceCounts,
      recordsChecksum: source.manifest.recordsChecksum,
    } as unknown as JsonValue),
  }
}
