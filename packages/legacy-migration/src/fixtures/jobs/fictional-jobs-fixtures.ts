import { createHash } from 'node:crypto'

import { checksumJson } from '../../canonical-json'
import {
  type JobsTransformDecisions,
  parseJobsTransformDecisionsJson,
} from '../../jobs/jobs-decisions'
import {
  createJobsManifest,
  type JobsManifestInput,
} from '../../jobs/jobs-migration'
import type { JobsObjectTransfer } from '../../jobs/jobs-object-transfer'
import {
  jobsDatamodelBlobFingerprints,
  jobsDatamodelTreeFingerprint,
  jobsServingSchemaFingerprint,
  jobsServingSchemaInventory,
  jobsServingTableNames,
} from '../../jobs/jobs-schema-inventory'
import {
  canonicalJobsPhysicalTableFingerprints,
  checksumJobsSourceObjects,
  checksumJobsSourceRecords,
  expectedJobsSourceCounts,
  parseJobsSourceExportJson,
} from '../../jobs/jobs-source'
import type { JobsSourceRecords } from '../../jobs/jobs-source-record-schema'
import type { JobsPhysicalTable } from '../../jobs/jobs-source-schema'
import {
  type JobsSourceVersion,
  selectJobsSourceAdapter,
} from '../../jobs/jobs-version'
import type { JsonValue } from '../../migration-model'

const capturedAt = '2026-01-15T12:00:00.000Z'
const createdAt = '2025-01-10T09:00:00.000Z'
const updatedAt = '2025-03-10T09:00:00.000Z'

const compareNames = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0

const textualJobsColumn = (name: string): boolean =>
  ![
    'age',
    'birth',
    'createdAt',
    'email',
    'lat',
    'lon',
    'phone',
    'position',
    'resumeCount',
    'salary',
    'size',
    'updatedAt',
  ].includes(name)

const fictionalDatabaseType = (name: string): string => {
  if (name === 'createdAt' || name === 'updatedAt') return 'datetime(3)'
  if (name === 'lat' || name === 'lon') return 'double'
  if (name === 'birth' || name === 'phone' || name === 'email')
    return 'tinyint(1)'
  if (
    name === 'age' ||
    name === 'position' ||
    name === 'resumeCount' ||
    name === 'salary' ||
    name === 'size'
  )
    return 'int'
  if (
    name === 'comments' ||
    name === 'experience' ||
    name === 'legislationKnowledge' ||
    name === 'resumeText' ||
    name === 'value'
  )
    return 'longtext'
  return 'varchar(191)'
}

const indexColumns = (names: readonly string[]) =>
  names.map((name, index) => ({
    name,
    position: index + 1,
    prefixLength: null,
    descending: false,
  }))

const createFictionalJobsPhysicalTables = (): Readonly<
  Record<string, JobsPhysicalTable>
> => {
  const nullableByTable =
    jobsServingSchemaInventory.nullableColumns as Readonly<
      Partial<Record<string, readonly string[]>>
    >
  const uniqueIndexes =
    jobsServingSchemaInventory.uniqueIndexes as readonly (readonly string[])[]
  const relationOrientation =
    jobsServingSchemaInventory.relationOrientation as Readonly<
      Record<string, string>
    >
  return Object.fromEntries(
    Object.entries(jobsServingSchemaInventory.tables).map(
      ([tableName, columnNames]) => {
        const nullable = new Set(nullableByTable[tableName] ?? [])
        const indexes: JobsPhysicalTable['indexes'][number][] = []
        const foreignKeys: JobsPhysicalTable['foreignKeys'][number][] = []
        const tableUniqueIndexes = uniqueIndexes.filter(
          ([candidateTable]) => candidateTable === tableName,
        )
        for (const [, columnName] of tableUniqueIndexes) {
          if (!columnName) continue
          const primary = columnName === 'id'
          indexes.push({
            name: primary ? 'PRIMARY' : `${tableName}_${columnName}_key`,
            kind: primary ? 'primary' : 'unique',
            columns: indexColumns([columnName]),
          })
        }
        if (tableName.startsWith('Vacancy_')) {
          indexes.push(
            {
              name: `${tableName}_nodeId_idx`,
              kind: 'ordinary',
              columns: indexColumns(['nodeId']),
            },
            {
              name: `${tableName}_nodeId_position_key`,
              kind: 'unique',
              columns: indexColumns(['nodeId', 'position']),
            },
          )
          foreignKeys.push({
            name: `${tableName}_nodeId_fkey`,
            columns: ['nodeId'],
            referencedTable: 'Vacancy',
            referencedColumns: ['id'],
            updateRule: 'CASCADE',
            deleteRule: 'CASCADE',
          })
        }
        if (tableName.startsWith('_')) {
          indexes.push(
            {
              name: `${tableName}_AB_key`,
              kind: 'unique',
              columns: indexColumns(['A', 'B']),
            },
            {
              name: `${tableName}_B_idx`,
              kind: 'ordinary',
              columns: indexColumns(['B']),
            },
          )
          for (const columnName of ['A', 'B'] as const) {
            const target = relationOrientation[`${tableName}.${columnName}`]
            if (!target)
              throw new Error('Missing fictional relation orientation')
            const separator = target.lastIndexOf('.')
            foreignKeys.push({
              name: `${tableName}_${columnName}_fkey`,
              columns: [columnName],
              referencedTable: target.slice(0, separator),
              referencedColumns: [target.slice(separator + 1)],
              updateRule: 'CASCADE',
              deleteRule: 'CASCADE',
            })
          }
        }
        return [
          tableName,
          {
            engine: 'InnoDB',
            collation: 'utf8mb4_unicode_ci',
            columns: columnNames.map((name, index) => ({
              name,
              ordinalPosition: index + 1,
              databaseType: fictionalDatabaseType(name),
              nullable: nullable.has(name),
              defaultExpression: null,
              extra: null,
              collation: textualJobsColumn(name) ? 'utf8mb4_unicode_ci' : null,
            })),
            indexes: indexes.sort((left, right) =>
              compareNames(left.name, right.name),
            ),
            foreignKeys: foreignKeys.sort((left, right) =>
              compareNames(left.name, right.name),
            ),
          } satisfies JobsPhysicalTable,
        ] as const
      },
    ),
  )
}

const sha256Text = (value: string): string =>
  createHash('sha256').update(value).digest('hex')

const pdfBytes = (token: string): Uint8Array =>
  new TextEncoder().encode(`%PDF-1.4\n% Fictional Jobs fixture ${token}\n%%EOF`)

const checksumBytes = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const emptyRecords = (): JobsSourceRecords => ({
  categories: [],
  categoryTranslations: [],
  vacancies: [],
  addresses: [],
  resumes: [],
  users: [],
  settings: [],
  restrictions: [],
  addressRequirements: [],
  userDataRestrictions: [],
  territorialUnits: [],
  attachments: [],
  files: [],
  scalarLists: {
    additionalRequirements: [],
    jobResponsibilities: [],
    documents: [],
  },
  relations: {
    categoryTranslations: [],
    vacancyCategories: [],
    attachmentFiles: [],
    resumeUsers: [],
    resumeVacancies: [],
    resumeAttachments: [],
    restrictionsSettings: [],
    restrictionsAddressRequirements: [],
    restrictionsUserData: [],
    vacancyAddresses: [],
    vacancyCompetitionResults: [],
    vacancyTerritorialUnits: [],
  },
})

const addCategory = (
  records: JobsSourceRecords,
  token: string,
  name: string,
): void => {
  const categoryId = `category-${token}`
  const translationId = `category-translation-${token}`
  records.categories.push({
    id: categoryId,
    color: '#2468a2',
    createdAt,
    updatedAt,
  })
  records.categoryTranslations.push({
    id: translationId,
    lang: 'uk',
    name,
    createdAt,
    updatedAt,
  })
  records.relations.categoryTranslations.push({
    a: categoryId,
    b: translationId,
  })
}

const addSettings = (records: JobsSourceRecords, token: string): void => {
  records.settings.push({ id: `settings-${token}`, createdAt, updatedAt })
  records.restrictions.push({
    id: `restrictions-${token}`,
    createdAt,
    updatedAt,
  })
  records.addressRequirements.push({
    id: `address-requirements-${token}`,
    appliesTo: 'NONE',
    lat: true,
    lon: true,
    postcode: true,
    country: true,
    countryCode: true,
    city: true,
    state: true,
    district: false,
    street: false,
    building: false,
    apartment: false,
    createdAt,
    updatedAt,
  })
  records.userDataRestrictions.push({
    id: `user-data-${token}`,
    birth: false,
    phone: false,
    email: false,
    createdAt,
    updatedAt,
  })
  records.relations.restrictionsSettings.push({
    a: `restrictions-${token}`,
    b: `settings-${token}`,
  })
  records.relations.restrictionsAddressRequirements.push({
    a: `restrictions-${token}`,
    b: `address-requirements-${token}`,
  })
  records.relations.restrictionsUserData.push({
    a: `restrictions-${token}`,
    b: `user-data-${token}`,
  })
}

const addVacancy = (
  records: JobsSourceRecords,
  input: {
    readonly id: string
    readonly categoryToken: string
    readonly status: 'ACTIVE' | 'ARCHIVE' | 'INACTIVE'
    readonly ownerId: string
    readonly ownerType: 'CcStructureUnit' | 'EnterprisesRegistryEnterprise'
    readonly contactId?: string | undefined
    readonly contactType?:
      | 'CcStructureUnit'
      | 'EnterprisesRegistryEnterprise'
      | undefined
    readonly jobCategory: 'A' | 'B' | 'C' | 'OTHER' | null
    readonly resumeCount: number
  },
): void => {
  records.vacancies.push({
    id: input.id,
    title: `Вигадана вакансія ${input.id}`,
    status: input.status,
    education: 'Вигадана профільна освіта',
    experience: '<p>Досвід із синтетичними даними.</p>',
    languageProficiency: 'Українська',
    expirationType: 'URGENT',
    expirationNote: 'Тестовий строк',
    legislationKnowledge: '<p>Знання тестових положень.</p>',
    employmentType: 'FULL_EMPLOYMENT',
    jobCategory: input.jobCategory,
    salary: 25_000,
    salaryNote: 'Умовна сума',
    documentsDeadline: '2025-04-01T09:00:00.000Z',
    competitionDateTime: '2025-04-02T09:00:00.000Z',
    unitId: input.ownerId,
    unitType: input.ownerType,
    contactId: input.contactId ?? null,
    contactType: input.contactType ?? null,
    settlementTemp: null,
    resumeCount: input.resumeCount,
    createdAt,
    updatedAt,
  })
  records.relations.vacancyCategories.push({
    a: `category-${input.categoryToken}`,
    b: input.id,
  })
  records.scalarLists.additionalRequirements.push({
    vacancyId: input.id,
    position: 0,
    value: 'Уважність до синтетичних даних',
  })
  records.scalarLists.jobResponsibilities.push({
    vacancyId: input.id,
    position: 0,
    value: 'Підтримувати ізоляцію тестової громади',
  })
  records.scalarLists.documents.push({
    vacancyId: input.id,
    position: 0,
    value: 'Вигадана заява',
  })
}

const addPdf = (
  records: JobsSourceRecords,
  bytesBySourceKey: Map<string, Uint8Array>,
  token: string,
): { readonly attachmentId: string; readonly fileId: string } => {
  const attachmentId = `attachment-${token}`
  const fileId = `file-${token}`
  const objectKey = `fictional/jobs/${token}.pdf`
  const bytes = pdfBytes(token)
  bytesBySourceKey.set(objectKey, bytes)
  records.attachments.push({
    id: attachmentId,
    title: `Вигаданий PDF ${token}`,
    createdAt,
    updatedAt,
  })
  records.files.push({
    id: fileId,
    path: objectKey,
    filename: `${token}.pdf`,
    mimetype: 'application/pdf',
    encoding: '7bit',
    legacySize: bytes.byteLength,
    sourceObject: {
      storageArea: 'fictional-jobs-private',
      objectKey,
      byteSize: bytes.byteLength,
      sha256: checksumBytes(bytes),
    },
    createdAt,
    updatedAt,
  })
  records.relations.attachmentFiles.push({ a: attachmentId, b: fileId })
  return { attachmentId, fileId }
}

const profileAddress = (token: string) => ({
  displayLabel: `вул. Макетна, 7 · ${token}`,
  country: 'Україна',
  countryCode: 'UA',
  region: 'Неіснуюча тестова область',
  district: null,
  locality: 'Неіснуюче місто',
  street: 'вулиця Макетна',
  building: '7',
  apartment: null,
  postcode: '00000',
  latitude: 49.001,
  longitude: 31.001,
})

const baseDecisions = (input: {
  readonly municipalityId: string
  readonly sourceDatabase: string
  readonly sourceVersion: JobsSourceVersion
  readonly sourceExportChecksum: string
  readonly physicalDatabaseFingerprint: string
  readonly token: string
  readonly hasSettings: boolean
}): JobsTransformDecisions => ({
  format: 'dosvit-jobs-decisions/v1' as const,
  municipalityId: input.municipalityId,
  sourceDatabase: input.sourceDatabase,
  sourceVersion: input.sourceVersion,
  sourceExportChecksum: input.sourceExportChecksum,
  physicalDatabaseFingerprint: input.physicalDatabaseFingerprint,
  review: {
    reviewId: `fictional-${input.token}-review-v1`,
    reviewedAt: capturedAt,
    reviewedByRole: 'fixture-reviewer',
    changeTicket: `fictional-${input.token}-migration`,
  },
  personalDataPolicy: {
    policyId: `fictional-${input.token}-privacy-v1`,
    dataClass: 'fictional' as const,
    controllerCode: `fictional-${input.token}-controller`,
    lawfulBasisCode: 'fictional-test-data',
    retainedApplicantFields: [
      'display-name',
      'birth-date',
      'age-at-submission',
      'email',
      'phone',
      'registration-address',
      'living-address',
    ],
    retentionRuleCode: 'fictional-retain-for-tests',
    subjectRightsProcedureCode: 'fictional-no-data-subject',
    orphanIdentityPolicyCode: 'fictional-reviewed-only',
    adminAccessLogPolicyCode: 'fictional-audit-required',
    notificationContentPolicyCode: 'fictional-no-pii-notification',
    malwarePolicyCode: 'fictional-pdf-signature-and-scan',
  },
  settings: input.hasSettings
    ? {
        sourceSettingsId: `settings-${input.token}`,
        mode: 'map-source' as const,
        target: {
          addressMode: 'none' as const,
          addressFields: {
            latitude: true,
            longitude: true,
            postcode: true,
            country: true,
            countryCode: true,
            locality: true,
            region: true,
            district: false,
            street: false,
            building: false,
            apartment: false,
          },
          requireBirthDate: false,
          requirePhone: false,
          requireEmail: false,
        },
        reasonCode: 'exact-source-settings',
      }
    : {
        sourceSettingsId: null,
        mode: 'reviewed-defaults' as const,
        target: {
          addressMode: 'none' as const,
          addressFields: {
            latitude: false,
            longitude: false,
            postcode: false,
            country: false,
            countryCode: false,
            locality: false,
            region: false,
            district: false,
            street: false,
            building: false,
            apartment: false,
          },
          requireBirthDate: false,
          requirePhone: false,
          requireEmail: false,
        },
        reasonCode: 'source-settings-absent',
      },
  organizationReferences: [],
  territorialReferences: [],
  competitionAddressLabels: [],
  applicantMappings: [],
  adminSubmitters: [],
  resumeRepresentations: [],
  archivedVacancies: [],
  civilServiceCategoryFallbacks: [],
  duplicateApplications: [],
  richTextReplacements: [],
})

type FixtureScenario = 'rich' | 'sparse' | 'disabled'

const configurations = {
  rich: {
    municipalityId: '00000000-0000-4000-8000-000000000001',
    municipalityKey: 'test-hromada',
    sourceDatabase: 'fictional_jobs_hromada',
    sourceVersion: '0.1.1-beta.12',
    token: 'hromada',
    featureAssignment: 'active',
  },
  sparse: {
    municipalityId: '00000000-0000-4000-8000-000000000101',
    municipalityKey: 'veselka',
    sourceDatabase: 'fictional_jobs_veselka',
    sourceVersion: '0.1.1-beta.13',
    token: 'veselka',
    featureAssignment: 'active',
  },
  disabled: {
    municipalityId: '00000000-0000-4000-8000-000000000201',
    municipalityKey: 'obrii',
    sourceDatabase: 'fictional_jobs_obrii',
    sourceVersion: '0.1.1-beta.14',
    token: 'obrii',
    featureAssignment: 'inactive',
  },
} as const satisfies Readonly<
  Record<
    FixtureScenario,
    {
      readonly municipalityId: string
      readonly municipalityKey: string
      readonly sourceDatabase: string
      readonly sourceVersion: JobsSourceVersion
      readonly token: string
      readonly featureAssignment: 'active' | 'inactive'
    }
  >
>

export const createFictionalJobsMigrationFixture = (
  scenario: FixtureScenario,
) => {
  const configuration = configurations[scenario]
  const records = emptyRecords()
  const bytesBySourceKey = new Map<string, Uint8Array>()
  addCategory(records, configuration.token, 'Вигадане муніципальне управління')
  if (scenario !== 'sparse') addSettings(records, configuration.token)

  const primaryVacancyId = `vacancy-${configuration.token}-primary`
  addVacancy(records, {
    id: primaryVacancyId,
    categoryToken: configuration.token,
    status: 'ACTIVE',
    ownerId: `legacy-unit-${configuration.token}`,
    ownerType: 'CcStructureUnit',
    ...(scenario === 'rich'
      ? {
          contactId: `legacy-enterprise-${configuration.token}`,
          contactType: 'EnterprisesRegistryEnterprise' as const,
        }
      : {}),
    jobCategory: 'OTHER',
    resumeCount: scenario === 'sparse' ? 0 : 1,
  })

  const targetUnitId =
    scenario === 'rich'
      ? '21000000-0000-4000-8000-000000000003'
      : scenario === 'sparse'
        ? '22000000-0000-4000-8000-000000000003'
        : '23000000-0000-4000-8000-000000000003'
  const targetEnterpriseId =
    scenario === 'rich'
      ? '30000000-0000-4000-8000-000000000011'
      : '30000000-0000-4000-8000-000000000211'

  if (scenario === 'rich') {
    records.addresses.push({
      id: 'address-hromada',
      lat: 49.001,
      lon: 31.001,
      postcode: '00000',
      country: 'Україна',
      countryCode: 'UA',
      city: 'Неіснуюче місто',
      state: 'Неіснуюча тестова область',
      district: null,
      street: 'площа Конкурсна',
      building: '1',
      apartment: null,
      createdAt,
      updatedAt,
    })
    records.relations.vacancyAddresses.push({
      a: 'address-hromada',
      b: primaryVacancyId,
    })
    records.territorialUnits.push({
      entityId: 'territorial-entity-hromada',
      externalId: 'territorial-external-hromada',
      createdAt,
      updatedAt,
    })
    records.relations.vacancyTerritorialUnits.push({
      a: 'territorial-entity-hromada',
      b: primaryVacancyId,
    })
    const resultPdf = addPdf(records, bytesBySourceKey, 'hromada-result')
    records.relations.vacancyCompetitionResults.push({
      a: resultPdf.attachmentId,
      b: primaryVacancyId,
    })

    addVacancy(records, {
      id: 'vacancy-hromada-archived',
      categoryToken: 'hromada',
      status: 'ARCHIVE',
      ownerId: 'legacy-enterprise-hromada',
      ownerType: 'EnterprisesRegistryEnterprise',
      jobCategory: null,
      resumeCount: 1,
    })
    const resumes = [
      {
        id: 'resume-hromada-text',
        vacancyId: primaryVacancyId,
        actorId: '41000000-0000-4000-8000-000000000001',
        userEntityId: 'user-entity-hromada-1',
        externalId: 'user-external-hromada-1',
        source: 'CLIENT' as const,
        status: 'NEW' as const,
        fullName: 'Вигаданий кандидат Один',
        age: 31,
        text: '<p>Синтетичне текстове резюме.</p>',
      },
      {
        id: 'resume-hromada-file',
        vacancyId: 'vacancy-hromada-archived',
        actorId: '41000000-0000-4000-8000-000000000002',
        userEntityId: 'user-entity-hromada-2',
        externalId: 'user-external-hromada-2',
        source: 'ADMIN' as const,
        status: 'PARTICIPATION' as const,
        fullName: 'Вигаданий кандидат Два',
        age: 42,
        text: '',
      },
    ]
    for (const resume of resumes) {
      records.users.push({
        entityId: resume.userEntityId,
        externalId: resume.externalId,
        createdAt,
        updatedAt,
      })
      records.resumes.push({
        id: resume.id,
        userTemp: null,
        source: resume.source,
        status: resume.status,
        resumeText: resume.text,
        accompanyingText: 'Повністю вигаданий супровідний текст.',
        comments: '<p>Внутрішня тестова нотатка.</p>',
        fullName: resume.fullName,
        age: resume.age,
        createdAt,
        updatedAt,
      })
      records.relations.resumeUsers.push({
        a: resume.id,
        b: resume.userEntityId,
      })
      records.relations.resumeVacancies.push({
        a: resume.id,
        b: resume.vacancyId,
      })
    }
    const resumePdf = addPdf(records, bytesBySourceKey, 'hromada-resume')
    records.relations.resumeAttachments.push({
      a: resumePdf.attachmentId,
      b: 'resume-hromada-file',
    })
  }

  if (scenario === 'disabled') {
    const resultPdf = addPdf(records, bytesBySourceKey, 'obrii-result')
    records.relations.vacancyCompetitionResults.push({
      a: resultPdf.attachmentId,
      b: primaryVacancyId,
    })
    records.users.push({
      entityId: 'user-entity-obrii',
      externalId: 'user-external-obrii',
      createdAt,
      updatedAt,
    })
    records.resumes.push({
      id: 'resume-obrii-text',
      userTemp: null,
      source: 'CLIENT',
      status: 'WINNER',
      resumeText: '<p>Синтетичне резюме вимкненої громади.</p>',
      accompanyingText: null,
      comments: null,
      fullName: 'Вигаданий кандидат Обріїв',
      age: 28,
      createdAt,
      updatedAt,
    })
    records.relations.resumeUsers.push({
      a: 'resume-obrii-text',
      b: 'user-entity-obrii',
    })
    records.relations.resumeVacancies.push({
      a: 'resume-obrii-text',
      b: primaryVacancyId,
    })
  }

  const selected = selectJobsSourceAdapter(configuration.sourceVersion)
  const physicalTables = createFictionalJobsPhysicalTables()
  const physicalTableFingerprints =
    canonicalJobsPhysicalTableFingerprints(physicalTables)
  const physicalDatabaseFingerprint = checksumJson(
    jobsServingTableNames.map((table) => ({
      table,
      fingerprint: physicalTableFingerprints[table],
    })) as JsonValue,
  )
  const sourceValue = {
    manifest: {
      format: 'dosvit-jobs-export/v1',
      snapshotKind: 'full',
      municipalityId: configuration.municipalityId,
      featureAssignment: configuration.featureAssignment,
      sourceDatabase: configuration.sourceDatabase,
      sourceVersion: configuration.sourceVersion,
      sourceCommit: selected.sourceCommit,
      capturedAt,
      sourceTimezone: 'Europe/Kyiv',
      datamodelTreeFingerprint: jobsDatamodelTreeFingerprint,
      datamodelBlobFingerprints: jobsDatamodelBlobFingerprints,
      schemaFingerprint: jobsServingSchemaFingerprint,
      physicalDatabaseFingerprint,
      physicalTableFingerprints,
      physicalTables,
      tableNames: jobsServingTableNames,
      abandonedPrefixedTables: [],
      abandonedV1Artifacts: [],
      auditSnapshotFormat: selected.auditSnapshotFormat,
      resumeSearchCountAvailable: selected.resumeSearchCountAvailable,
      rolloutHistory:
        scenario === 'rich'
          ? [{ moduleId: 1103, version: '0.1.1-beta.11', status: 'fallback' }]
          : [],
      sourceCounts: expectedJobsSourceCounts(records),
      recordsChecksum: checksumJobsSourceRecords(records),
      objectsChecksum: checksumJobsSourceObjects(records),
    },
    records,
  }
  const sourceRaw = JSON.stringify(sourceValue)
  const sourceExportChecksum = sha256Text(sourceRaw)
  const decisions = baseDecisions({
    ...configuration,
    sourceExportChecksum,
    physicalDatabaseFingerprint,
    hasSettings: scenario !== 'sparse',
  })
  decisions.organizationReferences.push({
    vacancyId: primaryVacancyId,
    role: 'owner',
    expectedLegacyId: `legacy-unit-${configuration.token}`,
    expectedLegacyType: 'CcStructureUnit',
    targetKind: 'community-structure-unit',
    targetId: targetUnitId,
    reasonCode: 'exact-community-structure-reference',
  })
  if (scenario === 'rich') {
    decisions.organizationReferences.push(
      {
        vacancyId: primaryVacancyId,
        role: 'contact',
        expectedLegacyId: 'legacy-enterprise-hromada',
        expectedLegacyType: 'EnterprisesRegistryEnterprise',
        targetKind: 'enterprise',
        targetId: targetEnterpriseId,
        reasonCode: 'exact-enterprise-reference',
      },
      {
        vacancyId: 'vacancy-hromada-archived',
        role: 'owner',
        expectedLegacyId: 'legacy-enterprise-hromada',
        expectedLegacyType: 'EnterprisesRegistryEnterprise',
        targetKind: 'enterprise',
        targetId: targetEnterpriseId,
        reasonCode: 'exact-enterprise-reference',
      },
    )
    decisions.territorialReferences.push({
      vacancyId: primaryVacancyId,
      expectedEntityId: 'territorial-entity-hromada',
      expectedExternalId: 'territorial-external-hromada',
      expectedSettlementTemp: null,
      targetId: '51000000-0000-4000-8000-000000000001',
      label: 'Неіснуючий територіальний підрозділ',
    })
    decisions.competitionAddressLabels.push({
      addressId: 'address-hromada',
      displayLabel: 'пл. Конкурсна, 1, Неіснуюче місто',
    })
    decisions.archivedVacancies.push({
      vacancyId: 'vacancy-hromada-archived',
      archivedAt: updatedAt,
      evidenceCode: 'reviewed-legacy-updated-at',
    })
    decisions.civilServiceCategoryFallbacks.push({
      vacancyId: 'vacancy-hromada-archived',
      target: 'other',
      reasonCode: 'reviewed-null-as-other',
    })
    const resumeInputs = [
      {
        resumeId: 'resume-hromada-text',
        userEntityId: 'user-entity-hromada-1',
        externalId: 'user-external-hromada-1',
        actorId: '41000000-0000-4000-8000-000000000001',
        fullName: 'Вигаданий кандидат Один',
        age: 31,
        text: '<p>Синтетичне текстове резюме.</p>',
        attachmentId: null,
        kind: 'text' as const,
      },
      {
        resumeId: 'resume-hromada-file',
        userEntityId: 'user-entity-hromada-2',
        externalId: 'user-external-hromada-2',
        actorId: '41000000-0000-4000-8000-000000000002',
        fullName: 'Вигаданий кандидат Два',
        age: 42,
        text: '',
        attachmentId: 'attachment-hromada-resume',
        kind: 'file' as const,
      },
    ]
    for (const [index, resume] of resumeInputs.entries()) {
      decisions.applicantMappings.push({
        resumeId: resume.resumeId,
        expectedUserEntityId: resume.userEntityId,
        expectedExternalUserId: resume.externalId,
        expectedUserTemp: null,
        expectedFullNameSha256: sha256Text(resume.fullName),
        expectedAge: resume.age,
        targetActorId: resume.actorId,
        snapshot: {
          actorId: resume.actorId,
          displayName: resume.fullName,
          birthDate: index === 0 ? '1994-01-10' : '1983-01-10',
          ageAtSubmission: resume.age,
          email: `fictional-${index + 1}@jobs.example.test`,
          phone: `+38000000000${index + 1}`,
          registrationAddress: profileAddress(`hromada-registration-${index}`),
          livingAddress: profileAddress(`hromada-living-${index}`),
        },
        resolution: 'mapped-user',
      })
      decisions.resumeRepresentations.push({
        resumeId: resume.resumeId,
        kind: resume.kind,
        expectedTextSha256: sha256Text(resume.text),
        expectedAttachmentId: resume.attachmentId,
      })
    }
    decisions.adminSubmitters.push({
      resumeId: 'resume-hromada-file',
      targetActorId: '41000000-0000-4000-8000-000000000099',
    })
  }
  if (scenario === 'disabled') {
    decisions.applicantMappings.push({
      resumeId: 'resume-obrii-text',
      expectedUserEntityId: 'user-entity-obrii',
      expectedExternalUserId: 'user-external-obrii',
      expectedUserTemp: null,
      expectedFullNameSha256: sha256Text('Вигаданий кандидат Обріїв'),
      expectedAge: 28,
      targetActorId: '43000000-0000-4000-8000-000000000001',
      snapshot: {
        actorId: '43000000-0000-4000-8000-000000000001',
        displayName: 'Вигаданий кандидат Обріїв',
        birthDate: '1997-01-10',
        ageAtSubmission: 28,
        email: null,
        phone: null,
        registrationAddress: null,
        livingAddress: null,
      },
      resolution: 'mapped-user',
    })
    decisions.resumeRepresentations.push({
      resumeId: 'resume-obrii-text',
      kind: 'text',
      expectedTextSha256: sha256Text(
        '<p>Синтетичне резюме вимкненої громади.</p>',
      ),
      expectedAttachmentId: null,
    })
  }

  const decisionsRaw = JSON.stringify(decisions)
  const manifestInput: JobsManifestInput = {
    municipalityId: configuration.municipalityId,
    municipalityKey: configuration.municipalityKey,
    sourceDatabase: configuration.sourceDatabase,
    sourceVersion: configuration.sourceVersion,
    exportChecksum: sourceExportChecksum,
    batchSize: 2,
  }
  return {
    scenario,
    sourceRaw,
    decisionsRaw,
    source: parseJobsSourceExportJson(sourceRaw),
    decisions: parseJobsTransformDecisionsJson(decisionsRaw),
    manifest: createJobsManifest(manifestInput),
    bytesBySourceKey,
  }
}

export type FictionalJobsMigrationFixture = ReturnType<
  typeof createFictionalJobsMigrationFixture
>

export const createFictionalJobsObjectTransfer = (
  fixture: FictionalJobsMigrationFixture,
  committedObjectIds: ReadonlySet<string> = new Set(),
): {
  readonly transfer: JobsObjectTransfer
  readonly targetBytes: Map<string, Uint8Array>
  readonly calls: { copies: number; removals: number }
} => {
  const targetBytes = new Map<string, Uint8Array>()
  const calls = { copies: 0, removals: 0 }
  return {
    targetBytes,
    calls,
    transfer: {
      reader: {
        read: async ({ objectKey }) => {
          const bytes = fixture.bytesBySourceKey.get(objectKey)
          return bytes ? new Uint8Array(bytes) : null
        },
      },
      copier: {
        inspect: async ({ objectId }) => {
          const bytes = targetBytes.get(objectId)
          return bytes
            ? { byteSize: bytes.byteLength, sha256: checksumBytes(bytes) }
            : null
        },
        hasCommittedMetadata: async (objectId) =>
          committedObjectIds.has(objectId),
        copy: async ({ objectId }, bytes) => {
          calls.copies += 1
          targetBytes.set(objectId, new Uint8Array(bytes))
        },
        remove: async ({ objectId }) => {
          calls.removals += 1
          targetBytes.delete(objectId)
        },
      },
    },
  }
}
