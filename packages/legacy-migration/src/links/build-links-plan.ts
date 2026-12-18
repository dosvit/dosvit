import {
  linksColorTokenSchema,
  linksLabelSchema,
  linksUrlSchema,
} from '@dosvit/contracts/links'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type { LinksIssue, LinksPlan, LinksPlanRecord } from './links-model'
import type { LinksSourceExport } from './links-source'

type TargetIdFor = (identity: LegacyRecordIdentity) => string
type LegacyLink = LinksSourceExport['records']['links'][number]
type LegacyTranslation = LinksSourceExport['records']['translations'][number]

const uniqueIndex = <Record extends { readonly id: string }>(
  entityType: 'Link' | 'LinkTranslation',
  records: readonly Record[],
  issues: LinksIssue[],
): ReadonlyMap<string, Record> => {
  const index = new Map<string, Record>()
  for (const record of records) {
    if (index.has(record.id)) {
      issues.push({
        severity: 'blocker',
        code: 'duplicate-source-identity',
        entityType,
        legacyId: record.id,
        path: 'id',
        message: `${entityType} source identity is duplicated`,
      })
      continue
    }
    index.set(record.id, record)
  }
  return index
}

const relationIndex = (
  source: LinksSourceExport,
  links: ReadonlyMap<string, LegacyLink>,
  translations: ReadonlyMap<string, LegacyTranslation>,
  issues: LinksIssue[],
): ReadonlyMap<string, readonly string[]> => {
  const translationIdsByLink = new Map<string, string[]>()
  const parentIdsByTranslation = new Map<string, Set<string>>()
  const seenEdges = new Set<string>()

  for (const relation of source.records.relations) {
    const edgeId = `${relation.linkId}\u001f${relation.translationId}`
    if (seenEdges.has(edgeId)) {
      issues.push({
        severity: 'blocker',
        code: 'duplicate-relation',
        entityType: 'LinkTranslations',
        legacyId: edgeId,
        path: 'records.relations',
        message: 'Link-to-translation relation is duplicated',
      })
      continue
    }
    seenEdges.add(edgeId)

    if (
      !links.has(relation.linkId) ||
      !translations.has(relation.translationId)
    ) {
      issues.push({
        severity: 'blocker',
        code: 'invalid-relation',
        entityType: 'LinkTranslations',
        legacyId: edgeId,
        path: 'records.relations',
        message: 'Link-to-translation relation references a missing row',
      })
      continue
    }

    const linkedTranslations = translationIdsByLink.get(relation.linkId) ?? []
    linkedTranslations.push(relation.translationId)
    translationIdsByLink.set(relation.linkId, linkedTranslations)

    const parents =
      parentIdsByTranslation.get(relation.translationId) ?? new Set()
    parents.add(relation.linkId)
    parentIdsByTranslation.set(relation.translationId, parents)
  }

  for (const translation of source.records.translations) {
    const parents = parentIdsByTranslation.get(translation.id)
    if (!parents || parents.size === 0) {
      issues.push({
        severity: 'blocker',
        code: 'orphan-translation',
        entityType: 'LinkTranslation',
        legacyId: translation.id,
        path: 'records.relations',
        message: 'LinkTranslation has no owning Link relation',
      })
      continue
    }
    if (parents.size > 1) {
      issues.push({
        severity: 'blocker',
        code: 'translation-multiple-parents',
        entityType: 'LinkTranslation',
        legacyId: translation.id,
        path: 'records.relations',
        message: 'LinkTranslation belongs to more than one Link',
      })
    }
  }

  return translationIdsByLink
}

const buildLinkRecord = (
  link: LegacyLink,
  translations: readonly LegacyTranslation[],
  issues: LinksIssue[],
): LinksPlanRecord | null => {
  const identity = { entityType: 'external-link', legacyId: link.id }
  const ukrainian = translations.filter(({ lang }) => lang === 'uk')
  for (const translation of translations.filter(({ lang }) => lang !== 'uk')) {
    issues.push({
      severity: 'warning',
      code: 'unselected-locale',
      entityType: 'LinkTranslation',
      legacyId: translation.id,
      path: 'lang',
      message: `Locale ${translation.lang} is retained as migration evidence only`,
    })
  }
  if (ukrainian.length !== 1) {
    issues.push({
      severity: 'blocker',
      code: 'missing-ukrainian-translation',
      entityType: 'Link',
      legacyId: link.id,
      path: 'translations.lang',
      message: `Expected exactly one Ukrainian translation, found ${ukrainian.length}`,
    })
  }

  const selected = ukrainian.length === 1 ? ukrainian[0] : undefined
  let targetLabel: string | null = null
  if (selected) {
    const label = linksLabelSchema.safeParse(selected.label)
    if (!label.success) {
      issues.push({
        severity: 'blocker',
        code: 'invalid-target-label',
        entityType: 'LinkTranslation',
        legacyId: selected.id,
        path: 'label',
        message:
          'Selected Ukrainian label does not satisfy the target contract',
      })
    } else {
      targetLabel = label.data
      if (label.data !== selected.label) {
        issues.push({
          severity: 'warning',
          code: 'normalized-label',
          entityType: 'LinkTranslation',
          legacyId: selected.id,
          path: 'label',
          message: 'Outer whitespace was removed from the Ukrainian label',
        })
      }
    }
  }

  const url = linksUrlSchema.safeParse(link.url)
  if (!url.success) {
    issues.push({
      severity: 'blocker',
      code: 'invalid-target-url',
      entityType: 'Link',
      legacyId: link.id,
      path: 'url',
      message: 'Link URL does not satisfy the target absolute HTTP(S) policy',
    })
  }

  const color = linksColorTokenSchema.safeParse(link.color)
  if (!color.success) {
    issues.push({
      severity: 'blocker',
      code: 'invalid-color-token',
      entityType: 'Link',
      legacyId: link.id,
      path: 'color',
      message: 'Link color is not one of the reviewed DOSVIT theme tokens',
    })
  }

  if (targetLabel === null || !url.success || !color.success) {
    return null
  }

  return {
    identity,
    value: {
      kind: 'external-link',
      label: targetLabel,
      url: url.data,
      colorToken: color.data,
      isActive: link.status === 'ACTIVE',
      createdAt: new Date(link.createdAt).toISOString(),
      updatedAt: new Date(link.updatedAt).toISOString(),
    },
  }
}

export const buildLinksPlan = (
  source: LinksSourceExport,
  targetIdFor: TargetIdFor,
): LinksPlan => {
  const issues: LinksIssue[] = source.manifest.abandonedPrefixedTables.map(
    (table) => ({
      severity: 'blocker',
      code: 'abandoned-migration-residue',
      entityType: 'Link',
      legacyId: table,
      path: 'manifest.abandonedPrefixedTables',
      message:
        'Experimental v3 tables require a reviewed authoritative-source decision',
    }),
  )
  const links = uniqueIndex('Link', source.records.links, issues)
  const translations = uniqueIndex(
    'LinkTranslation',
    source.records.translations,
    issues,
  )
  const translationIdsByLink = relationIndex(
    source,
    links,
    translations,
    issues,
  )

  const records = [...links.values()]
    .map((link) => {
      const linkedTranslations = (translationIdsByLink.get(link.id) ?? [])
        .map((id) => translations.get(id))
        .filter(
          (translation): translation is LegacyTranslation =>
            translation !== undefined,
        )
      return buildLinkRecord(link, linkedTranslations, issues)
    })
    .filter((record): record is LinksPlanRecord => record !== null)
    .sort(
      (left, right) =>
        left.value.createdAt.localeCompare(right.value.createdAt) ||
        targetIdFor(left.identity).localeCompare(targetIdFor(right.identity)),
    )

  return {
    sourceVersion: source.manifest.sourceVersion,
    featureEnabled: source.manifest.featureAssignment === 'active',
    records,
    issues,
    counts: {
      links: source.records.links.length,
      active: source.records.links.filter(({ status }) => status === 'ACTIVE')
        .length,
      inactive: source.records.links.filter(
        ({ status }) => status === 'INACTIVE',
      ).length,
      translations: source.records.translations.length,
      relations: source.records.relations.length,
      selectedUkrainianTranslations: records.length,
    },
    routes: source.manifest.featureAssignment === 'active' ? ['/links'] : [],
    sourceInventoryChecksum: checksumJson({
      version: source.manifest.sourceVersion,
      schemaFingerprint: source.manifest.schemaFingerprint,
      sourceCounts: source.manifest.sourceCounts,
      recordsChecksum: source.manifest.recordsChecksum,
      abandonedPrefixedTables: source.manifest.abandonedPrefixedTables,
    } as unknown as JsonValue),
  }
}
