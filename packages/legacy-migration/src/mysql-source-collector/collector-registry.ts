import { parseAppealsSourceExportJson } from '../appeals/appeals-source'
import { parseBroadcastsSourceExportJson } from '../broadcasts/broadcasts-source'
import {
  budgetSimulatorSchemaFingerprint,
  budgetSimulatorSchemaInventory,
  checksumBudgetSimulatorSourceRecords,
  parseBudgetSimulatorSourceExportJson,
} from '../budget-simulator/budget-simulator-source'
import { parseCalendarSourceExportJson } from '../calendar/calendar-source'
import { parseCommunityStructureSourceExportJson } from '../community-structure/community-structure-source'
import { parseDocumentsSourceExportJson } from '../documents/documents-source'
import { parseEDataSpendingSourceExportJson } from '../e-data-spending/e-data-spending-source'
import { parseEconomicProfileSourceExportJson } from '../economic-profile/economic-profile-source'
import { parseEnterprisesRegistrySourceExportJson } from '../enterprises-registry/enterprises-registry-source'
import { parseGenderEqualitySourceExportJson } from '../gender-equality/gender-equality-source'
import { parseInvestmentProjectsSourceExportJson } from '../invest-projects/invest-projects-source'
import { parseJobsSourceExportJson } from '../jobs/jobs-source'
import { parseLandingSourceExportJson } from '../landing/landing-source'
import { parseLinksSourceExportJson } from '../links/links-source'
import {
  type RetainedFeatureMigrationKey,
  retainedFeatureMigrationKeys,
} from '../migration-catalog-schema'
import type { JsonValue } from '../migration-model'
import { retainedFeatureSourceVersions } from '../migration-source-versions'
import { parseNewsSourceExportJson } from '../news/news-source'
import { parseOpenBudgetSourceExportJson } from '../open-budget/open-budget-source'
import { parseParticipationBudgetSourceExportJson } from '../participation-budget/participation-budget-source'
import { parsePetitionsSourceExportJson } from '../petitions/petitions-source'
import { parseProzorroTendersSourceExportJson } from '../prozorro-tenders/prozorro-tenders-source'
import { parsePublicDiscussionsSourceExportJson } from '../public-discussions/public-discussions-source'
import { parseServicesSourceExportJson } from '../services/services-source'
import { parseStaticPagesSourceExportJson } from '../static-pages/static-pages-source'
import { parseSurveySourceExportJson } from '../survey/survey-source'
import { LegacySourceCollectorError } from './collector-error'
import type {
  CandidateBuildContext,
  CollectorVersionDescriptor,
  FeatureCollectorDescriptor,
  SourceCandidateParser,
} from './collector-model'
import { linksCollectorVersions } from './links-plan'
import { staticPagesCollectorVersions } from './static-pages-plan'

export const legacyApplicationNames = {
  appeals: 'appeals',
  broadcasts: 'broadcasts',
  'budget-simulator': 'budget-simulator',
  calendar: 'calendar',
  'community-structure': 'cc-structure',
  documents: 'documents',
  'e-data-spending': 'e-data-spending',
  'economic-profile': 'economic-profile',
  'enterprises-registry': 'enterprises-registry',
  'gender-equality': 'gender-equality',
  'invest-projects': 'invest-projects',
  jobs: 'jobs',
  landing: 'landing',
  links: 'links',
  news: 'news',
  'open-budget': 'open-budget',
  'participation-budget': 'pb-integration',
  petitions: 'petitions',
  'prozorro-tenders': 'prozorro-tenders',
  'public-discussions': 'public-discussions',
  services: 'services',
  'static-pages': 'static-pages',
  survey: 'survey',
} as const satisfies Readonly<Record<RetainedFeatureMigrationKey, string>>

const sourceEnvelopePath = {
  appeals: 'appeals/appeals-source.ts',
  broadcasts: 'broadcasts/broadcasts-source.ts',
  'budget-simulator': 'budget-simulator/budget-simulator-source.ts',
  calendar: 'calendar/calendar-source.ts',
  'community-structure': 'community-structure/community-structure-source.ts',
  documents: 'documents/documents-source.ts',
  'e-data-spending': 'e-data-spending/e-data-spending-source.ts',
  'economic-profile': 'economic-profile/economic-profile-source.ts',
  'enterprises-registry': 'enterprises-registry/enterprises-registry-source.ts',
  'gender-equality': 'gender-equality/gender-equality-source.ts',
  'invest-projects': 'invest-projects/invest-projects-source.ts',
  jobs: 'jobs/jobs-source.ts',
  landing: 'landing/landing-source.ts',
  links: 'links/links-source.ts',
  news: 'news/news-source.ts',
  'open-budget': 'open-budget/open-budget-source.ts',
  'participation-budget': 'participation-budget/participation-budget-source.ts',
  petitions: 'petitions/petitions-source.ts',
  'prozorro-tenders': 'prozorro-tenders/prozorro-tenders-source.ts',
  'public-discussions': 'public-discussions/public-discussions-source.ts',
  services: 'services/services-source.ts',
  'static-pages': 'static-pages/static-pages-source.ts',
  survey: 'survey/survey-source.ts',
} as const satisfies Readonly<Record<RetainedFeatureMigrationKey, string>>

const sourceParser = {
  appeals: parseAppealsSourceExportJson,
  broadcasts: parseBroadcastsSourceExportJson,
  'budget-simulator': parseBudgetSimulatorSourceExportJson,
  calendar: parseCalendarSourceExportJson,
  'community-structure': parseCommunityStructureSourceExportJson,
  documents: parseDocumentsSourceExportJson,
  'e-data-spending': parseEDataSpendingSourceExportJson,
  'economic-profile': parseEconomicProfileSourceExportJson,
  'enterprises-registry': parseEnterprisesRegistrySourceExportJson,
  'gender-equality': parseGenderEqualitySourceExportJson,
  'invest-projects': parseInvestmentProjectsSourceExportJson,
  jobs: parseJobsSourceExportJson,
  landing: parseLandingSourceExportJson,
  links: parseLinksSourceExportJson,
  news: parseNewsSourceExportJson,
  'open-budget': parseOpenBudgetSourceExportJson,
  'participation-budget': parseParticipationBudgetSourceExportJson,
  petitions: parsePetitionsSourceExportJson,
  'prozorro-tenders': parseProzorroTendersSourceExportJson,
  'public-discussions': parsePublicDiscussionsSourceExportJson,
  services: parseServicesSourceExportJson,
  'static-pages': parseStaticPagesSourceExportJson,
  survey: parseSurveySourceExportJson,
} as const satisfies Readonly<
  Record<RetainedFeatureMigrationKey, SourceCandidateParser>
>

const evidenceFor = (
  featureKey: RetainedFeatureMigrationKey,
  sourceVersion: string,
) => {
  const directory = legacyApplicationNames[featureKey]
  return {
    legacyRepository: `legacy/apps/${directory}`,
    legacyTag: sourceVersion,
    schemaDirectory: `legacy/apps/${directory}/database/mysql`,
    sourceEnvelope: `packages/legacy-migration/src/${sourceEnvelopePath[featureKey]}`,
  } as const
}

const catalogOnlyVersions = (
  featureKey: Exclude<RetainedFeatureMigrationKey, 'budget-simulator'>,
): readonly CollectorVersionDescriptor[] =>
  retainedFeatureSourceVersions[featureKey].map((sourceVersion) => ({
    sourceVersion,
    evidence: evidenceFor(featureKey, sourceVersion),
    plan: {
      mode: 'catalog-only',
      reason:
        'Checked-in Prisma SDL describes logical relations but does not prove production MySQL relation-table orientation or complete object coordinates.',
      evidenceRequired: [
        'reviewed information_schema catalog checksum',
        'reviewed physical table and column projection',
        'reviewed relation-table orientation where applicable',
        'reviewed object-storage coordinate projection where applicable',
      ],
    },
  }))

const requiredRows = (
  context: CandidateBuildContext,
  key: string,
): readonly Record<string, JsonValue>[] => {
  const rows = context.rows[key]
  if (!rows) {
    throw new LegacySourceCollectorError(
      'MYSQL_ASSEMBLER_ROWS_MISSING',
      `Checked-in assembler did not receive query ${key}`,
    )
  }
  return rows
}

const requiredRowString = (
  row: Record<string, JsonValue>,
  key: string,
): string => {
  const value = row[key]
  if (typeof value !== 'string') {
    throw new LegacySourceCollectorError(
      'MYSQL_ASSEMBLER_VALUE_INVALID',
      `Budget Simulator ${key} is not text`,
    )
  }
  return value
}

const buildBudgetSimulatorCandidate = (
  context: CandidateBuildContext,
): unknown => {
  const iframes = requiredRows(context, 'iframes')
  const records = {
    iframes: iframes.map((row) => ({
      id: requiredRowString(row, 'id'),
      slug: requiredRowString(row, 'slug'),
    })),
  }
  const abandonedPrefixedTables = context.review.tables
    .filter(({ disposition }) => disposition === 'abandoned')
    .map(({ tableName }) => tableName)
    .sort((left, right) => left.localeCompare(right))
  return {
    manifest: {
      format: 'dosvit-budget-simulator-export/v1',
      snapshotKind: 'full',
      municipalityId: context.municipalityId,
      featureAssignment: context.featureAssignment,
      sourceDatabase: context.sourceDatabase,
      sourceVersion: '0.0.2-beta.4',
      capturedAt: context.capturedAt,
      schemaFingerprint: budgetSimulatorSchemaFingerprint,
      businessTableNames: ['Iframe'],
      unexpectedBusinessTables: [],
      abandonedPrefixedTables,
      sourceCounts: { Iframe: records.iframes.length },
      recordsChecksum: checksumBudgetSimulatorSourceRecords(records),
    },
    schemaInventory: budgetSimulatorSchemaInventory,
    records,
  }
}

const budgetSimulatorVersion = {
  sourceVersion: '0.0.2-beta.4',
  evidence: evidenceFor('budget-simulator', '0.0.2-beta.4'),
  plan: {
    mode: 'candidate-export',
    assemblerId: 'budget-simulator-v1',
    assemblerRevision: 1,
    tables: [{ tableName: 'Iframe', columns: ['id', 'slug'] }],
    relations: [],
    objectInventory: 'none',
    queries: [
      {
        key: 'iframes',
        sql: 'SELECT `id`, `slug` FROM `Iframe` ORDER BY `id` LIMIT ?',
        parameters: [],
        maxRows: 1_000,
        resultKind: 'records',
      },
    ],
    buildCandidate: buildBudgetSimulatorCandidate,
  },
} as const satisfies CollectorVersionDescriptor

const descriptor = <Key extends RetainedFeatureMigrationKey>(
  featureKey: Key,
  versions: readonly CollectorVersionDescriptor[],
): FeatureCollectorDescriptor => ({
  featureKey,
  versions,
  parseCandidateJson: sourceParser[featureKey],
})

export const legacySourceCollectorRegistry = [
  descriptor('appeals', catalogOnlyVersions('appeals')),
  descriptor('broadcasts', catalogOnlyVersions('broadcasts')),
  descriptor('budget-simulator', [budgetSimulatorVersion]),
  descriptor('calendar', catalogOnlyVersions('calendar')),
  descriptor('community-structure', catalogOnlyVersions('community-structure')),
  descriptor('documents', catalogOnlyVersions('documents')),
  descriptor('e-data-spending', catalogOnlyVersions('e-data-spending')),
  descriptor('economic-profile', catalogOnlyVersions('economic-profile')),
  descriptor(
    'enterprises-registry',
    catalogOnlyVersions('enterprises-registry'),
  ),
  descriptor('gender-equality', catalogOnlyVersions('gender-equality')),
  descriptor('invest-projects', catalogOnlyVersions('invest-projects')),
  descriptor('jobs', catalogOnlyVersions('jobs')),
  descriptor('landing', catalogOnlyVersions('landing')),
  descriptor('links', linksCollectorVersions),
  descriptor('news', catalogOnlyVersions('news')),
  descriptor('open-budget', catalogOnlyVersions('open-budget')),
  descriptor(
    'participation-budget',
    catalogOnlyVersions('participation-budget'),
  ),
  descriptor('petitions', catalogOnlyVersions('petitions')),
  descriptor('prozorro-tenders', catalogOnlyVersions('prozorro-tenders')),
  descriptor('public-discussions', catalogOnlyVersions('public-discussions')),
  descriptor('services', catalogOnlyVersions('services')),
  descriptor('static-pages', staticPagesCollectorVersions),
  descriptor('survey', catalogOnlyVersions('survey')),
] as const satisfies readonly FeatureCollectorDescriptor[]

const registry = new Map(
  legacySourceCollectorRegistry.map((entry) => [entry.featureKey, entry]),
)

export const selectLegacySourceCollector = (
  featureKey: string,
  sourceVersion: string,
): {
  readonly feature: FeatureCollectorDescriptor
  readonly descriptor: CollectorVersionDescriptor
} => {
  const feature = registry.get(featureKey as RetainedFeatureMigrationKey)
  if (!feature || !retainedFeatureMigrationKeys.includes(feature.featureKey)) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_FEATURE_UNKNOWN',
      'Unknown retained feature collector key',
    )
  }
  const selected = feature.versions.find(
    (version) => version.sourceVersion === sourceVersion,
  )
  if (!selected) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_VERSION_UNKNOWN',
      `Feature ${feature.featureKey} has no exact collector for that source version`,
    )
  }
  return { feature, descriptor: selected }
}
