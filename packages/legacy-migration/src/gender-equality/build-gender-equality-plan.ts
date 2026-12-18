import {
  genderEqualitySectionKeySchema,
  genderEqualitySectionKeys,
} from '@dosvit/contracts/gender-equality'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import type {
  GenderEqualityTagResolution,
  GenderEqualityTransformDecisions,
} from './gender-equality-decisions'
import type {
  GenderEqualityIssue,
  GenderEqualityPlan,
  GenderEqualityPlanRecord,
  GenderEqualityReferenceRequirement,
} from './gender-equality-model'
import { convertGenderEqualityBody } from './gender-equality-rich-text'
import type { VerifiedGenderEqualitySourceExport } from './gender-equality-source'

type Source = VerifiedGenderEqualitySourceExport['source']
type SourceSettings = Source['records']['settings'][number]

const issueSort = (
  left: GenderEqualityIssue,
  right: GenderEqualityIssue,
): number =>
  `${left.entityType}:${left.legacyId}:${left.path}:${left.code}`.localeCompare(
    `${right.entityType}:${right.legacyId}:${right.path}:${right.code}`,
  )

const duplicateIds = (
  values: readonly { readonly id: string }[],
  entityType: 'Article' | 'Settings',
  issues: GenderEqualityIssue[],
): void => {
  const seen = new Set<string>()
  for (const value of values) {
    if (seen.has(value.id)) {
      issues.push({
        severity: 'blocker',
        code: 'duplicate-source-identity',
        entityType,
        legacyId: value.id,
        path: 'id',
        message: `Legacy Gender Equality ${entityType} identity is duplicated`,
      })
    }
    seen.add(value.id)
  }
}

const validateTimestamp = (
  value: {
    readonly id: string
    readonly createdAt: string
    readonly updatedAt: string
  },
  entityType: 'Article' | 'Settings',
  issues: GenderEqualityIssue[],
): void => {
  if (Date.parse(value.updatedAt) >= Date.parse(value.createdAt)) return
  issues.push({
    severity: 'blocker',
    code: 'invalid-timestamp-order',
    entityType,
    legacyId: value.id,
    path: 'updatedAt',
    message: `Legacy Gender Equality ${entityType} timestamps are not monotonic`,
  })
}

const mapTag = (input: {
  readonly settings: SourceSettings | null
  readonly field: 'newsTagId' | 'documentsTagId'
  readonly resolution: GenderEqualityTagResolution | null
  readonly issues: GenderEqualityIssue[]
  readonly references: GenderEqualityReferenceRequirement[]
}): string | null => {
  const sourceId = input.settings?.[input.field] ?? null
  const entityId = input.settings?.id ?? '__default__'
  if (sourceId === null) {
    if (input.resolution !== null) {
      input.issues.push({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Settings',
        legacyId: entityId,
        path: input.field,
        message: 'Tag decision exists for an empty legacy setting',
      })
    }
    return null
  }
  if (input.resolution === null) {
    input.issues.push({
      severity: 'blocker',
      code: 'missing-decision',
      entityType: 'Settings',
      legacyId: entityId,
      path: input.field,
      message: 'Legacy Gender Equality tag requires a reviewed target decision',
    })
    return null
  }
  if (input.resolution.expectedLegacyTagId !== sourceId) {
    input.issues.push({
      severity: 'blocker',
      code: 'decision-conflict',
      entityType: 'Settings',
      legacyId: entityId,
      path: input.field,
      message: 'Reviewed tag decision does not match the legacy tag identity',
    })
    return null
  }
  if (input.resolution.resolution === 'cleared') return null
  input.references.push({
    kind: input.field === 'newsTagId' ? 'news-tag' : 'documents-tag',
    targetId: input.resolution.targetTagId,
  })
  return input.resolution.targetTagId
}

const selectSettings = (input: {
  readonly source: Source
  readonly decisions: GenderEqualityTransformDecisions
  readonly issues: GenderEqualityIssue[]
}): SourceSettings | null => {
  const settings = input.source.records.settings
  const byId = new Map(settings.map((row) => [row.id, row]))
  const selectedId = input.decisions.settings.selectedSourceId
  const discarded = new Set(input.decisions.settings.discardedSourceIds)
  if (settings.length > 1) {
    input.issues.push({
      severity: 'warning',
      code: 'multiple-settings-rows',
      entityType: 'Settings',
      legacyId: selectedId ?? 'none',
      path: 'records.settings',
      message: 'Multiple legacy Settings rows require the reviewed partition',
    })
  }
  if (settings.length === 0) {
    if (selectedId !== null || discarded.size > 0) {
      input.issues.push({
        severity: 'blocker',
        code: 'decision-conflict',
        entityType: 'Settings',
        legacyId: selectedId ?? 'none',
        path: 'settings',
        message: 'Settings decisions reference an empty source table',
      })
    }
    return null
  }
  const selected = selectedId ? byId.get(selectedId) : undefined
  if (!selected) {
    input.issues.push({
      severity: 'blocker',
      code: 'missing-decision',
      entityType: 'Settings',
      legacyId: selectedId ?? 'none',
      path: 'selectedSourceId',
      message: 'A legacy Settings winner must be selected explicitly',
    })
  }
  const expectedDiscarded = settings
    .filter(({ id }) => id !== selectedId)
    .map(({ id }) => id)
    .sort()
  if (
    checksumJson(expectedDiscarded as unknown as JsonValue) !==
      checksumJson([...discarded].sort() as unknown as JsonValue) ||
    (selectedId !== null && discarded.has(selectedId))
  ) {
    input.issues.push({
      severity: 'blocker',
      code: 'decision-conflict',
      entityType: 'Settings',
      legacyId: selectedId ?? 'none',
      path: 'discardedSourceIds',
      message: 'Settings selection does not partition every source row exactly',
    })
  }
  return selected ?? null
}

export const buildGenderEqualityPlan = (
  source: Source,
  decisions: GenderEqualityTransformDecisions,
): GenderEqualityPlan => {
  const issues: GenderEqualityIssue[] = []
  const references: GenderEqualityReferenceRequirement[] = []
  duplicateIds(source.records.articles, 'Article', issues)
  duplicateIds(source.records.settings, 'Settings', issues)
  for (const article of source.records.articles) {
    validateTimestamp(article, 'Article', issues)
  }
  for (const settings of source.records.settings) {
    validateTimestamp(settings, 'Settings', issues)
  }
  for (const table of source.manifest.unexpectedBusinessTables) {
    issues.push({
      severity: 'blocker',
      code: 'unexpected-business-table',
      entityType: 'SourceSchema',
      legacyId: table,
      path: 'unexpectedBusinessTables',
      message: 'Unexpected Gender Equality business table requires review',
    })
  }
  for (const artifact of [
    ...source.manifest.abandonedPrefixedTables,
    ...source.manifest.abandonedV1Artifacts,
  ]) {
    issues.push({
      severity: 'blocker',
      code: 'abandoned-migration-residue',
      entityType: 'SourceSchema',
      legacyId: artifact,
      path: 'abandonedV1Artifacts',
      message:
        'Abandoned Gender Equality v1 residue requires a recovery adapter',
    })
  }

  const articlesByType = new Map<
    string,
    Source['records']['articles'][number]
  >()
  let unknownArticles = 0
  for (const article of source.records.articles) {
    const key = genderEqualitySectionKeySchema.safeParse(article.type)
    if (!key.success) {
      unknownArticles += 1
      issues.push({
        severity: 'blocker',
        code: 'unknown-section-type',
        entityType: 'Article',
        legacyId: article.id,
        path: 'type',
        message: 'Legacy Article type is outside the fixed target vocabulary',
      })
      continue
    }
    if (articlesByType.has(key.data)) {
      issues.push({
        severity: 'blocker',
        code: 'duplicate-section-type',
        entityType: 'Article',
        legacyId: article.id,
        path: 'type',
        message: 'Legacy Article type is duplicated',
      })
      continue
    }
    articlesByType.set(key.data, article)
  }

  const replacements = new Map(
    decisions.richTextReplacements.map((decision) => [
      decision.articleId,
      decision,
    ]),
  )
  const usedReplacements = new Set<string>()
  const records: GenderEqualityPlanRecord[] = genderEqualitySectionKeys.map(
    (key) => {
      const article = articlesByType.get(key) ?? null
      const replacement = article ? replacements.get(article.id) : undefined
      if (replacement) usedReplacements.add(replacement.articleId)
      const legacyId = article?.id ?? `__default__:${key}`
      const converted = convertGenderEqualityBody({
        articleId: legacyId,
        sourceBody: article?.body ?? null,
        ...(replacement ? { replacement } : {}),
        addIssue: (issue) =>
          issues.push({
            ...issue,
            entityType: 'Article',
            legacyId,
          }),
      })
      return {
        identity: { entityType: 'gender-equality-section', legacyId },
        value: {
          kind: 'gender-equality-section',
          key,
          legacyArticleId: article?.id ?? null,
          body: converted.body as unknown as JsonValue,
          bodyHtml: converted.bodyHtml,
          isPublished: article?.status === 'ACTIVE',
          revision: 1,
          createdAt: article?.createdAt ?? source.manifest.capturedAt,
          updatedAt: article?.updatedAt ?? source.manifest.capturedAt,
        },
      }
    },
  )
  for (const replacement of decisions.richTextReplacements) {
    if (usedReplacements.has(replacement.articleId)) continue
    issues.push({
      severity: 'blocker',
      code: 'unused-decision',
      entityType: 'Article',
      legacyId: replacement.articleId,
      path: 'richTextReplacements',
      message: 'Reviewed rich-text replacement has no mapped source Article',
    })
  }

  const selectedSettings = selectSettings({ source, decisions, issues })
  const newsTagId = mapTag({
    settings: selectedSettings,
    field: 'newsTagId',
    resolution: decisions.settings.newsTag,
    issues,
    references,
  })
  const documentsTagId = mapTag({
    settings: selectedSettings,
    field: 'documentsTagId',
    resolution: decisions.settings.documentsTag,
    issues,
    references,
  })
  records.push({
    identity: {
      entityType: 'gender-equality-settings',
      legacyId: selectedSettings?.id ?? '__default__',
    },
    value: {
      kind: 'gender-equality-settings',
      legacySettingsId: selectedSettings?.id ?? null,
      newsTagId,
      documentsTagId,
      revision: 1,
      createdAt: selectedSettings?.createdAt ?? source.manifest.capturedAt,
      updatedAt: selectedSettings?.updatedAt ?? source.manifest.capturedAt,
    },
  })

  const publishedSectionKeys = records.flatMap((record) =>
    record.value.kind === 'gender-equality-section' && record.value.isPublished
      ? [record.value.key]
      : [],
  )
  const coreAssignment = {
    ...source.manifest.coreAssignment,
    sourceVersion: source.manifest.sourceVersion,
    sourceCommit: source.manifest.sourceCommit,
  }
  return {
    sourceVersion: source.manifest.sourceVersion,
    sourceCommit: source.manifest.sourceCommit,
    coreAssignment,
    featureEnabled: source.manifest.featureAssignment === 'active',
    records,
    references: [...references].sort((left, right) =>
      `${left.kind}:${left.targetId}`.localeCompare(
        `${right.kind}:${right.targetId}`,
      ),
    ),
    issues: issues.sort(issueSort),
    counts: {
      sourceArticles: source.records.articles.length,
      mappedArticles: articlesByType.size,
      defaultedSections: genderEqualitySectionKeys.length - articlesByType.size,
      unknownArticles,
      sourceSettings: source.records.settings.length,
      selectedSettings: selectedSettings ? 1 : 0,
      discardedSettings:
        source.records.settings.length - (selectedSettings ? 1 : 0),
      publishedSections: publishedSectionKeys.length,
      targetRecords: 11,
    },
    publishedSectionKeys,
    publicRoutes:
      source.manifest.featureAssignment === 'active'
        ? ['/gender-equality']
        : [],
    sourceInventoryChecksum: checksumJson({
      sourceVersion: source.manifest.sourceVersion,
      sourceCommit: source.manifest.sourceCommit,
      coreAssignment: source.manifest.coreAssignment,
      schemaFingerprint: source.manifest.schemaFingerprint,
      physicalDatabaseFingerprint: source.manifest.physicalDatabaseFingerprint,
      physicalTableFingerprints: source.manifest.physicalTableFingerprints,
      businessTableNames: source.manifest.businessTableNames,
      unexpectedBusinessTables: source.manifest.unexpectedBusinessTables,
      abandonedPrefixedTables: source.manifest.abandonedPrefixedTables,
      abandonedV1Artifacts: source.manifest.abandonedV1Artifacts,
      sourceCounts: source.manifest.sourceCounts,
      recordsChecksum: source.manifest.recordsChecksum,
    } as unknown as JsonValue),
  }
}
