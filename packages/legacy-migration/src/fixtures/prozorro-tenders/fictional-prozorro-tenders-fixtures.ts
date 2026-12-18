import { checksumJson } from '../../canonical-json'
import type { JsonValue } from '../../migration-model'
import {
  type ProzorroTendersTransformDecisions,
  parseProzorroTendersTransformDecisionsJson,
} from '../../prozorro-tenders/prozorro-tenders-decisions'
import {
  createProzorroTendersManifest,
  type ProzorroTendersManifestInput,
} from '../../prozorro-tenders/prozorro-tenders-migration'
import {
  canonicalProzorroTendersPhysicalTableFingerprints,
  checksumProzorroTendersSourceRecords,
  expectedProzorroTendersSourceCounts,
  type ProzorroTendersPhysicalTable,
  type ProzorroTendersSourceExport,
  type ProzorroTendersSourceRecords,
  parseProzorroTendersSourceExportJson,
  prozorroTendersDatamodelBlobFingerprints,
  prozorroTendersDatamodelTreeFingerprint,
  prozorroTendersSchemaFingerprint,
  prozorroTendersSchemaInventory,
  prozorroTendersServingTableNames,
} from '../../prozorro-tenders/prozorro-tenders-source'
import {
  prozorroTendersServingCommits,
  type SupportedProzorroTendersSourceVersion,
} from '../../prozorro-tenders/prozorro-tenders-version'

const capturedAt = '2026-01-15T12:00:00.000Z'
const createdAt = '2025-01-10T09:00:00.000Z'
const updatedAt = '2025-12-20T10:00:00.000Z'

const compareNames = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0

const indexColumns = (names: readonly string[]) =>
  names.map((name, index) => ({
    name,
    position: index + 1,
    prefixLength: null,
    descending: false,
  }))

const databaseType = (name: string, prismaType: string): string => {
  if (prismaType === 'DateTime') return 'datetime(3)'
  if (prismaType === 'Float') return 'double'
  if (prismaType === 'Int') return 'int'
  if (prismaType === 'Boolean') return 'tinyint(1)'
  if (name === 'description' || name === 'description_en') return 'longtext'
  return 'varchar(191)'
}

const textual = (prismaType: string): boolean =>
  prismaType === 'ID' || prismaType === 'String'

const createPhysicalTables = (): Readonly<
  Record<'Settings' | 'TenderEntry' | 'Updater', ProzorroTendersPhysicalTable>
> => {
  const tables = Object.entries(prozorroTendersSchemaInventory.tables).map(
    ([name, table]) => {
      const indexes: ProzorroTendersPhysicalTable['indexes'][number][] = [
        {
          name: 'PRIMARY',
          kind: 'primary',
          columns: indexColumns(['id']),
        },
      ]
      for (const identity of table.columns.filter(
        ({ identity }) => identity === 'unique',
      )) {
        indexes.push({
          name: `${name}_${identity.name}_key`,
          kind: 'unique',
          columns: indexColumns([identity.name]),
        })
      }
      return [
        name,
        {
          engine: 'InnoDB',
          collation: 'utf8mb4_unicode_ci',
          columns: table.columns.map((source, index) => ({
            name: source.name,
            ordinalPosition: index + 1,
            databaseType: databaseType(source.name, source.prismaType),
            nullable: source.nullable,
            defaultExpression: null,
            extra: null,
            collation: textual(source.prismaType) ? 'utf8mb4_unicode_ci' : null,
          })),
          indexes: indexes.sort((left, right) =>
            compareNames(left.name, right.name),
          ),
          foreignKeys: [],
        } satisfies ProzorroTendersPhysicalTable,
      ] as const
    },
  )
  return Object.fromEntries(tables) as unknown as Readonly<
    Record<'Settings' | 'TenderEntry' | 'Updater', ProzorroTendersPhysicalTable>
  >
}

const tender = (input: {
  readonly id: string
  readonly sourceId: string
  readonly tenderId: string
  readonly title: string
  readonly ownerId: string
  readonly ownerType: string
  readonly edrpou: string
  readonly status: string
  readonly valueAmount: string | null
  readonly valueCurrency: string | null
  readonly sparse?: boolean
}): ProzorroTendersSourceRecords['tenders'][number] => ({
  id: input.id,
  owner_id: input.ownerId,
  owner_type: input.ownerType,
  procuringEntityEDR: input.edrpou,
  prozorroId: input.sourceId,
  tenderID: input.tenderId,
  procurementMethod: input.sparse ? 'limited' : 'open',
  procurementMethodType: input.sparse ? 'reporting' : 'aboveThresholdUA',
  status: input.status,
  tenderPeriodStartDate: input.sparse ? null : '2025-12-11T09:00:00.000Z',
  tenderPeriodEndDate: input.sparse ? null : '2025-12-20T09:00:00.000Z',
  numberOfBids: input.sparse ? null : 3,
  description: input.sparse
    ? null
    : 'Повністю вигадана закупівля для міграційного тесту.',
  title: input.title,
  minimalStepCurrency: input.valueCurrency,
  minimalStepAmount: input.valueAmount === null ? null : '1000.25',
  minimalStepValueAddedTaxIncluded: input.valueAmount === null ? null : true,
  valueCurrency: input.valueCurrency,
  valueAmount: input.valueAmount,
  valueValueAddedTaxIncluded: input.valueAmount === null ? null : true,
  submissionMethod: input.sparse ? null : 'electronicAuction',
  enquiryPeriodStartDate: input.sparse ? null : '2025-12-01T09:00:00.000Z',
  enquiryPeriodEndDate: input.sparse ? null : '2025-12-10T09:00:00.000Z',
  owner: `Вигаданий замовник ${input.edrpou}`,
  dateModified: '2025-12-20T10:00:00.000Z',
  awardCriteria: input.sparse ? null : 'lowestCost',
  complaintPeriodStartDate: null,
  complaintPeriodEndDate: null,
  next_check: null,
  maxAwardsCount: null,
  title_en: null,
  agreementDuration: null,
  description_en: null,
  date: input.sparse ? null : '2025-12-01T09:00:00.000Z',
  minimalStepPercentage: null,
  cause: null,
  causeDescription: null,
  mainProcurementCategory: 'goods',
  guaranteeCurrency: null,
  guaranteeAmount: null,
  awardPeriodStartDate: null,
  awardPeriodEndDate: null,
  auctionUrl: null,
  auctionPeriodStartDate: null,
  auctionPeriodEndDate: null,
  dialogueID: null,
  NBUdiscountRate: null,
  yearlyPaymentsPercentageRange: null,
  minValueCurrency: null,
  minValueAmount: null,
  minValueValueAddedTaxIncluded: null,
  fundingKind: null,
  noticePublicationDate: null,
  createdAt,
  updatedAt,
})

const createRecords = (suffix: string): ProzorroTendersSourceRecords => ({
  settings: [
    {
      id: `settings-${suffix}`,
      documentsTag: `documents-tag-${suffix}`,
      createdAt,
      updatedAt,
    },
  ],
  tenders: [
    tender({
      id: `tender-${suffix}-1`,
      sourceId: `source-${suffix}-1`,
      tenderId: `UA-TEST-${suffix}-1`,
      title: 'Тестова закупівля освітлення',
      ownerId: `cc-owner-${suffix}`,
      ownerType: 'CcStructureUnit',
      edrpou: `00000${suffix}`,
      status: 'active.tendering',
      valueAmount: '125000.50',
      valueCurrency: 'UAH',
    }),
    tender({
      id: `tender-${suffix}-2`,
      sourceId: `source-${suffix}-2`,
      tenderId: `UA-TEST-${suffix}-2`,
      title: 'Завершена тестова закупівля меблів',
      ownerId: `enterprise-owner-${suffix}`,
      ownerType: 'EnterprisesRegistryEnterprise',
      edrpou: `10000${suffix}`,
      status: 'complete',
      valueAmount: '250000.25',
      valueCurrency: 'UAH',
    }),
    tender({
      id: `tender-${suffix}-3`,
      sourceId: `source-${suffix}-3`,
      tenderId: `UA-TEST-${suffix}-3`,
      title: 'Архівна тестова закупівля без проєкції власника',
      ownerId: `unresolved-owner-${suffix}`,
      ownerType: 'CcStructureUnit',
      edrpou: `20000${suffix}`,
      status: 'cancelled',
      valueAmount: null,
      valueCurrency: null,
      sparse: true,
    }),
  ],
  updaters: [
    {
      id: `updater-${suffix}`,
      lastUpdate: '2025-12-19T10:00:00.000Z',
      createdAt,
      updatedAt,
    },
  ],
})

const configuration = (version: SupportedProzorroTendersSourceVersion) =>
  version === '1.0.3-beta.2'
    ? {
        municipalityId: '00000000-0000-4000-8000-000000000701',
        municipalityKey: 'fictional-prozorro-beta2',
        suffix: '701',
        sourceDatabase: 'fictional_prozorro_beta2',
        featureAssignment: 'active' as const,
        coreAssignment: {
          assignmentId: 9701,
          applicationVersionId: 1159 as const,
          applicationRegistrationId:
            '533e180e-e552-45cd-8123-060d63aa6407' as const,
          slug: 'prozorro-tenders' as const,
          status: 'active' as const,
          favorite: true,
          migrateFromAssignmentId: 9601,
          createdAt,
          updatedAt,
        },
      }
    : {
        municipalityId: '00000000-0000-4000-8000-000000000702',
        municipalityKey: 'fictional-prozorro-beta3',
        suffix: '702',
        sourceDatabase: 'fictional_prozorro_beta3',
        featureAssignment: 'inactive' as const,
        coreAssignment: {
          assignmentId: 9702,
          applicationVersionId: 1209 as const,
          applicationRegistrationId:
            '15c0db04-39ff-47ad-bc47-74b425a39fa6' as const,
          slug: 'prozorro-tenders' as const,
          status: 'inactive' as const,
          favorite: false,
          migrateFromAssignmentId: null,
          createdAt,
          updatedAt,
        },
      }

export const createFictionalProzorroTendersFixture = (
  version: SupportedProzorroTendersSourceVersion,
) => {
  const selected = configuration(version)
  const records = createRecords(selected.suffix)
  const physicalTables = createPhysicalTables()
  const physicalTableFingerprints =
    canonicalProzorroTendersPhysicalTableFingerprints(physicalTables) as {
      readonly Settings: string
      readonly TenderEntry: string
      readonly Updater: string
    }
  const physicalDatabaseFingerprint = checksumJson(
    prozorroTendersServingTableNames.map((table) => ({
      table,
      fingerprint: physicalTableFingerprints[table],
    })) as unknown as JsonValue,
  )
  const exportObject: ProzorroTendersSourceExport = {
    manifest: {
      format: 'dosvit-prozorro-tenders-export/v1',
      snapshotKind: 'full',
      municipalityId: selected.municipalityId,
      featureAssignment: selected.featureAssignment,
      coreAssignment: selected.coreAssignment,
      sourceDatabase: selected.sourceDatabase,
      sourceVersion: version,
      sourceCommit: prozorroTendersServingCommits[version],
      capturedAt,
      sourceTimezone: 'Europe/Kyiv',
      datamodelTreeFingerprint: prozorroTendersDatamodelTreeFingerprint,
      datamodelBlobFingerprints: prozorroTendersDatamodelBlobFingerprints,
      schemaFingerprint: prozorroTendersSchemaFingerprint,
      physicalDatabaseFingerprint,
      physicalTableFingerprints,
      physicalTables,
      businessTableNames: [...prozorroTendersServingTableNames],
      unexpectedBusinessTables: [],
      abandonedPrefixedTables: [],
      sourceCounts: expectedProzorroTendersSourceCounts(records),
      recordsChecksum: checksumProzorroTendersSourceRecords(records),
    },
    schemaInventory:
      prozorroTendersSchemaInventory as unknown as ProzorroTendersSourceExport['schemaInventory'],
    records,
  }
  const rawExport = JSON.stringify(exportObject)
  const source = parseProzorroTendersSourceExportJson(rawExport)
  const communityOwnerId = `71000000-0000-4000-8000-000000000${selected.suffix.slice(-3)}`
  const enterpriseOwnerId = `72000000-0000-4000-8000-000000000${selected.suffix.slice(-3)}`
  const decisionsObject: ProzorroTendersTransformDecisions = {
    format: 'dosvit-prozorro-tenders-decisions/v1',
    municipalityId: selected.municipalityId,
    sourceDatabase: selected.sourceDatabase,
    sourceVersion: version,
    sourceExportChecksum: source.rawChecksum,
    physicalDatabaseFingerprint,
    review: {
      reviewId: `fictional-prozorro-review-${selected.suffix}`,
      changeTicket: `FICTIONAL-PROZORRO-${selected.suffix}`,
      reviewedAt: capturedAt,
    },
    settings: {
      selectedSourceId: `settings-${selected.suffix}`,
      discardedSourceIds: [],
      documentsTag: {
        resolution: 'mapped',
        expectedLegacyTagId: `documents-tag-${selected.suffix}`,
        targetTagId: `61000000-0000-4000-8000-000000000${selected.suffix.slice(-3)}`,
        reasonCode: 'fictional-documents-tag-map',
      },
    },
    ownerMappings: [
      {
        legacyOwnerType: 'CcStructureUnit',
        legacyOwnerId: `cc-owner-${selected.suffix}`,
        expectedEdrpou: `00000${selected.suffix}`,
        resolution: 'mapped',
        targetKind: 'community-structure',
        targetOwnerId: communityOwnerId,
        targetTitle: 'Вигаданий відділ закупівель',
        targetPublicPath: `/cc-structure/unit/fictional-procurement-${selected.suffix}`,
        reasonCode: 'fictional-community-owner-map',
      },
      {
        legacyOwnerType: 'EnterprisesRegistryEnterprise',
        legacyOwnerId: `enterprise-owner-${selected.suffix}`,
        expectedEdrpou: `10000${selected.suffix}`,
        resolution: 'mapped',
        targetKind: 'enterprise',
        targetOwnerId: enterpriseOwnerId,
        targetTitle: 'Вигадане комунальне підприємство',
        targetPublicPath: `/enterprises-registry/fictional-enterprise-${selected.suffix}`,
        reasonCode: 'fictional-enterprise-owner-map',
      },
      {
        legacyOwnerType: 'CcStructureUnit',
        legacyOwnerId: `unresolved-owner-${selected.suffix}`,
        expectedEdrpou: `20000${selected.suffix}`,
        resolution: 'edrpou-only',
        reasonCode: 'fictional-reviewed-missing-owner-projection',
      },
    ],
    externalUrlPolicy: {
      template: 'https://prozorro.example.test/tender/{tenderId}',
      evidenceId: 'fictional-url-policy-evidence',
      verifiedAt: capturedAt,
    },
  }
  const rawDecisions = JSON.stringify(decisionsObject)
  const decisions = parseProzorroTendersTransformDecisionsJson(rawDecisions)
  const manifestInput: ProzorroTendersManifestInput = {
    municipalityId: selected.municipalityId,
    municipalityKey: selected.municipalityKey,
    sourceDatabase: selected.sourceDatabase,
    sourceVersion: version,
    exportChecksum: source.rawChecksum,
    batchSize: 2,
  }
  return {
    rawExport,
    rawDecisions,
    source,
    decisions,
    manifest: createProzorroTendersManifest(manifestInput),
    ids: {
      municipality: selected.municipalityId,
      documentsTag: decisionsObject.settings.documentsTag?.targetTagId,
      communityOwner: communityOwnerId,
      enterpriseOwner: enterpriseOwnerId,
    },
  }
}
