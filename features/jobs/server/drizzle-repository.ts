import { communityStructureUnits } from '@dosvit/community-structure/server/schema'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type { JobCategory, JobTerritorialUnit } from '@dosvit/contracts/jobs'
import { enterprises } from '@dosvit/enterprises-registry/server/schema'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryJobsRepository } from './in-memory-repository'
import type {
  JobApplicationRecord,
  JobFileLinkRecord,
  JobMemberProfile,
  JobOutboxIntent,
  JobReminderRecord,
  JobsRepositorySeed,
  JobVacancyRecord,
} from './model'
import type {
  InMemoryJobsRepository,
  JobsAuditWriter,
  JobsRepository,
  JobsResult,
} from './repository'
import {
  jobApplicationResumeFiles,
  jobApplications,
  jobCategories,
  jobOutboxIntents,
  jobReminders,
  jobSettings,
  jobVacancies,
  jobVacancyCompetitionResults,
  jobVacancyRequirements,
} from './schema'

export type DrizzleJobsRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  /** Identity/profile data is an upstream request snapshot, not Jobs data. */
  readonly memberProfiles?: readonly JobMemberProfile[]
  /** Platform-owned projection resolved for the selected municipality DB. */
  readonly territorialUnits: readonly JobTerritorialUnit[]
  /**
   * Signature verification evidence is owned by the upload pipeline and is
   * deliberately not inferred from a Stored Object's ready state.
   */
  readonly isPdfSignatureVerified: (objectId: string) => boolean
  readonly createAuditWriter: (transaction: Transaction) => JobsAuditWriter
  readonly objectDownloadUrl: (
    objectId: string,
    objectKey: string,
    expiresAt: Date,
  ) => string
  readonly generateId?: () => string
}

type SettingsRow = typeof jobSettings.$inferSelect
type CategoryRow = typeof jobCategories.$inferSelect
type VacancyRow = typeof jobVacancies.$inferSelect
type RequirementRow = typeof jobVacancyRequirements.$inferSelect
type CompetitionResultRow = typeof jobVacancyCompetitionResults.$inferSelect
type ApplicationRow = typeof jobApplications.$inferSelect
type ResumeFileRow = typeof jobApplicationResumeFiles.$inferSelect
type OutboxRow = typeof jobOutboxIntents.$inferSelect
type ReminderRow = typeof jobReminders.$inferSelect
type StoredObjectRow = typeof storedObjects.$inferSelect

const retryablePostgresCodes = new Set(['23505', '40001', '40P01'])

const postgresErrorCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null
  }
  return typeof error.code === 'string' ? error.code : null
}

const missingReference = (owner: string, reference: string): never => {
  throw new Error(`Jobs ${owner} references missing ${reference}.`)
}

const groupRows = <Row, Key extends string>(
  rows: readonly Row[],
  key: (row: Row) => Key,
): ReadonlyMap<Key, readonly Row[]> => {
  const grouped = new Map<Key, Row[]>()
  for (const row of rows) {
    const rowKey = key(row)
    const values = grouped.get(rowKey) ?? []
    values.push(row)
    grouped.set(rowKey, values)
  }
  return grouped
}

const settingsFromRow = (row: SettingsRow): JobsRepositorySeed['settings'] => ({
  addressMode: row.addressMode,
  addressFields: structuredClone(row.addressFields),
  requireBirthDate: row.requireBirthDate,
  requirePhone: row.requirePhone,
  requireEmail: row.requireEmail,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const categoryFromRow = (row: CategoryRow): JobCategory => ({
  id: row.id,
  name: row.name,
  color: row.color,
  isActive: row.isActive,
  revision: row.revision,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const organizationFromColumns = (
  owner: string,
  kind: VacancyRow['ownerKind'] | null,
  communityUnitId: string | null,
  enterpriseId: string | null,
): JobVacancyRecord['contact'] => {
  if (kind === null) {
    if (communityUnitId !== null || enterpriseId !== null) {
      return missingReference(owner, 'empty organization reference')
    }
    return null
  }
  if (kind === 'community-structure-unit' && communityUnitId !== null) {
    return { kind, id: communityUnitId }
  }
  if (kind === 'enterprise' && enterpriseId !== null) {
    return { kind, id: enterpriseId }
  }
  return missingReference(owner, 'complete organization reference')
}

const fileFromRow = (
  row: CompetitionResultRow | ResumeFileRow,
): JobFileLinkRecord => ({
  relationId: row.id,
  objectId: row.objectId,
  originalName: row.originalName,
  mediaType: 'application/pdf',
  byteSize: row.byteSize,
})

const vacancyFromRows = (
  row: VacancyRow,
  requirements: readonly RequirementRow[],
  results: readonly CompetitionResultRow[],
): JobVacancyRecord => {
  const owner = organizationFromColumns(
    row.id,
    row.ownerKind,
    row.ownerCommunityUnitId,
    row.ownerEnterpriseId,
  )
  if (!owner) {
    return missingReference(row.id, 'owner organization')
  }
  if (results.length > 1) {
    return missingReference(row.id, 'at most one competition result')
  }
  const requirementRows = (kind: RequirementRow['kind']) =>
    requirements
      .filter((requirement) => requirement.kind === kind)
      .map((requirement) => ({
        id: requirement.id,
        text: requirement.text,
        position: requirement.position,
      }))

  return {
    id: row.id,
    legacyId: row.legacyId,
    title: row.title,
    state: row.state,
    categoryId: row.categoryId,
    owner,
    contact: organizationFromColumns(
      row.id,
      row.contactKind,
      row.contactCommunityUnitId,
      row.contactEnterpriseId,
    ),
    territorialUnitId: row.territorialUnitId,
    education: row.education,
    experience: structuredClone(row.experience),
    experienceHtml: row.experienceHtml,
    experienceText: row.experienceText,
    languageProficiency: row.languageProficiency,
    appointmentType: row.appointmentType,
    appointmentNote: row.appointmentNote,
    legislationKnowledge: structuredClone(row.legislationKnowledge),
    legislationKnowledgeHtml: row.legislationKnowledgeHtml,
    legislationKnowledgeText: row.legislationKnowledgeText,
    additionalRequirements: requirementRows('additional-requirement'),
    responsibilities: requirementRows('responsibility'),
    employmentType: row.employmentType,
    civilServiceCategory: row.civilServiceCategory,
    salaryAmount: row.salaryAmount.toString(),
    salaryNote: row.salaryNote,
    requiredDocuments: requirementRows('required-document'),
    applicationsCloseAt: row.applicationsCloseAt?.toISOString() ?? null,
    competitionAt: row.competitionAt?.toISOString() ?? null,
    competitionAddress: structuredClone(row.competitionAddress),
    competitionResult: results[0] ? fileFromRow(results[0]) : null,
    revision: row.revision,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

const applicationFromRows = (
  row: ApplicationRow,
  files: readonly ResumeFileRow[],
): JobApplicationRecord => {
  if (files.length > 1) {
    return missingReference(row.id, 'at most one resume file')
  }
  let resume: JobApplicationRecord['resume']
  if (row.resumeKind === 'file') {
    const file = files[0]
    if (!file) {
      return missingReference(row.id, 'resume file')
    }
    resume = { kind: 'file', file: fileFromRow(file) }
  } else {
    if (
      files.length !== 0 ||
      row.resumeDocument === null ||
      row.resumeHtml === null ||
      row.resumeText === null
    ) {
      return missingReference(row.id, 'complete text resume')
    }
    resume = {
      kind: 'text',
      document: structuredClone(row.resumeDocument),
      html: row.resumeHtml,
      text: row.resumeText,
    }
  }

  return {
    id: row.id,
    legacyId: row.legacyId,
    vacancyId: row.vacancyId,
    applicant: structuredClone(row.applicantSnapshot),
    submittedByActorId: row.submittedByActorId,
    source: row.source,
    status: row.status,
    resume,
    accompanyingText: row.accompanyingText,
    internalNotes: structuredClone(row.internalNotes),
    internalNotesHtml: row.internalNotesHtml,
    anonymizedAt: row.anonymizedAt?.toISOString() ?? null,
    revision: row.revision,
    submittedAt: row.submittedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

const outboxFromRow = (row: OutboxRow): JobOutboxIntent => ({
  id: row.id,
  kind: row.kind,
  aggregateId: row.aggregateId,
  idempotencyKey: row.idempotencyKey,
  templateKey: row.templateKey,
  availableAt: row.availableAt.toISOString(),
  createdAt: row.createdAt.toISOString(),
})

const reminderFromRow = (row: ReminderRow): JobReminderRecord => ({
  id: row.id,
  vacancyId: row.vacancyId,
  policyVersion: row.policyVersion,
  idempotencyKey: row.idempotencyKey,
  state: row.state,
  dueAt: row.dueAt.toISOString(),
  deliveredAt: row.deliveredAt?.toISOString() ?? null,
})

const unitReferenceFromRow = (row: {
  readonly id: string
  readonly slug: string
  readonly kind: 'person' | 'department'
  readonly title: string | null
  readonly familyName: string | null
  readonly givenName: string | null
  readonly patronymic: string | null
  readonly position: string | null
}): CommunityStructureUnitReference => {
  const label =
    row.kind === 'department'
      ? row.title
      : [row.familyName, row.givenName, row.patronymic]
          .filter((part): part is string => part !== null)
          .join(' ')
  if (!label) {
    throw new Error(`Community Structure unit ${row.id} has no display label.`)
  }
  return {
    id: row.id,
    slug: row.slug,
    kind: row.kind,
    label,
    position: row.kind === 'person' ? row.position : null,
  }
}

const ownerColumns = (owner: JobVacancyRecord['owner']) => ({
  ownerKind: owner.kind,
  ownerCommunityUnitId:
    owner.kind === 'community-structure-unit' ? owner.id : null,
  ownerEnterpriseId: owner.kind === 'enterprise' ? owner.id : null,
})

const contactColumns = (contact: JobVacancyRecord['contact']) => ({
  contactKind: contact?.kind ?? null,
  contactCommunityUnitId:
    contact?.kind === 'community-structure-unit' ? contact.id : null,
  contactEnterpriseId: contact?.kind === 'enterprise' ? contact.id : null,
})

const vacancyValues = (vacancy: JobVacancyRecord) => ({
  id: vacancy.id,
  legacyId: vacancy.legacyId,
  title: vacancy.title,
  state: vacancy.state,
  categoryId: vacancy.categoryId,
  ...ownerColumns(vacancy.owner),
  ...contactColumns(vacancy.contact),
  territorialUnitId: vacancy.territorialUnitId,
  education: vacancy.education,
  experience: structuredClone(vacancy.experience),
  experienceHtml: vacancy.experienceHtml,
  experienceText: vacancy.experienceText,
  languageProficiency: vacancy.languageProficiency,
  appointmentType: vacancy.appointmentType,
  appointmentNote: vacancy.appointmentNote,
  legislationKnowledge: structuredClone(vacancy.legislationKnowledge),
  legislationKnowledgeHtml: vacancy.legislationKnowledgeHtml,
  legislationKnowledgeText: vacancy.legislationKnowledgeText,
  employmentType: vacancy.employmentType,
  civilServiceCategory: vacancy.civilServiceCategory,
  salaryAmount: BigInt(vacancy.salaryAmount),
  salaryNote: vacancy.salaryNote,
  applicationsCloseAt: vacancy.applicationsCloseAt
    ? new Date(vacancy.applicationsCloseAt)
    : null,
  competitionAt: vacancy.competitionAt ? new Date(vacancy.competitionAt) : null,
  competitionAddress: structuredClone(vacancy.competitionAddress),
  revision: vacancy.revision,
  archivedAt: vacancy.archivedAt ? new Date(vacancy.archivedAt) : null,
  createdAt: new Date(vacancy.createdAt),
  updatedAt: new Date(vacancy.updatedAt),
})

const applicationValues = (application: JobApplicationRecord) => ({
  id: application.id,
  legacyId: application.legacyId,
  vacancyId: application.vacancyId,
  applicantActorId: application.applicant.actorId,
  applicantSnapshot: structuredClone(application.applicant),
  submittedByActorId: application.submittedByActorId,
  source: application.source,
  status: application.status,
  resumeKind: application.resume.kind,
  resumeDocument:
    application.resume.kind === 'text'
      ? structuredClone(application.resume.document)
      : null,
  resumeHtml:
    application.resume.kind === 'text' ? application.resume.html : null,
  resumeText:
    application.resume.kind === 'text' ? application.resume.text : null,
  accompanyingText: application.accompanyingText,
  internalNotes: structuredClone(application.internalNotes),
  internalNotesHtml: application.internalNotesHtml,
  anonymizedAt: application.anonymizedAt
    ? new Date(application.anonymizedAt)
    : null,
  revision: application.revision,
  submittedAt: new Date(application.submittedAt),
  updatedAt: new Date(application.updatedAt),
})

const outboxValues = (intent: JobOutboxIntent) => ({
  id: intent.id,
  kind: intent.kind,
  aggregateId: intent.aggregateId,
  idempotencyKey: intent.idempotencyKey,
  templateKey: intent.templateKey,
  availableAt: new Date(intent.availableAt),
  createdAt: new Date(intent.createdAt),
})

const reminderValues = (reminder: JobReminderRecord) => ({
  id: reminder.id,
  vacancyId: reminder.vacancyId,
  policyVersion: reminder.policyVersion,
  idempotencyKey: reminder.idempotencyKey,
  state: reminder.state,
  dueAt: new Date(reminder.dueAt),
  deliveredAt: reminder.deliveredAt ? new Date(reminder.deliveredAt) : null,
})

export const createDrizzleJobsRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzleJobsRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): JobsRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const aggregateOptions = {
    objectDownloadUrl: (
      object: JobsRepositorySeed['storedObjects'][number],
      expiresAt: Date,
    ) => options.objectDownloadUrl(object.id, object.objectKey, expiresAt),
    ...(options.generateId ? { generateId: options.generateId } : {}),
  }

  const loadSeed = async (executor: Executor): Promise<JobsRepositorySeed> => {
    // node-postgres transactions own one client, so reads stay sequential.
    const settingsRows = await executor
      .select()
      .from(jobSettings)
      .orderBy(asc(jobSettings.singleton))
    const categoryRows = await executor
      .select()
      .from(jobCategories)
      .orderBy(asc(jobCategories.name), asc(jobCategories.id))
    const vacancyRows = await executor
      .select()
      .from(jobVacancies)
      .orderBy(asc(jobVacancies.id))
    const requirementRows = await executor
      .select()
      .from(jobVacancyRequirements)
      .orderBy(
        asc(jobVacancyRequirements.vacancyId),
        asc(jobVacancyRequirements.kind),
        asc(jobVacancyRequirements.position),
        asc(jobVacancyRequirements.id),
      )
    const resultRows = await executor
      .select()
      .from(jobVacancyCompetitionResults)
      .orderBy(asc(jobVacancyCompetitionResults.vacancyId))
    const applicationRows = await executor
      .select()
      .from(jobApplications)
      .orderBy(asc(jobApplications.id))
    const resumeFileRows = await executor
      .select()
      .from(jobApplicationResumeFiles)
      .orderBy(asc(jobApplicationResumeFiles.applicationId))
    const outboxRows = await executor
      .select()
      .from(jobOutboxIntents)
      .orderBy(asc(jobOutboxIntents.createdAt), asc(jobOutboxIntents.id))
    const reminderRows = await executor
      .select()
      .from(jobReminders)
      .orderBy(asc(jobReminders.dueAt), asc(jobReminders.id))
    const objectRows = await executor
      .select()
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.municipalityId, options.municipalityId),
          eq(storedObjects.ownerFeature, 'jobs'),
        ),
      )
      .orderBy(asc(storedObjects.id))
    const unitRows = await executor
      .select({
        id: communityStructureUnits.id,
        slug: communityStructureUnits.slug,
        kind: communityStructureUnits.kind,
        title: communityStructureUnits.title,
        familyName: communityStructureUnits.familyName,
        givenName: communityStructureUnits.givenName,
        patronymic: communityStructureUnits.patronymic,
        position: communityStructureUnits.position,
      })
      .from(communityStructureUnits)
      .orderBy(asc(communityStructureUnits.id))
    const enterpriseRows = await executor
      .select({
        id: enterprises.id,
        slug: enterprises.slug,
        title: enterprises.title,
        status: enterprises.status,
      })
      .from(enterprises)
      .orderBy(asc(enterprises.id))

    const settings = settingsRows[0]
    if (!settings || settingsRows.length !== 1) {
      throw new Error('Jobs requires exactly one settings row.')
    }
    const requirementsByVacancy = groupRows(
      requirementRows,
      (row) => row.vacancyId,
    )
    const resultsByVacancy = groupRows(resultRows, (row) => row.vacancyId)
    const filesByApplication = groupRows(
      resumeFileRows,
      (row) => row.applicationId,
    )
    const ownedObjectIds = new Set(objectRows.map((row) => row.id))
    for (const link of [...resultRows, ...resumeFileRows]) {
      if (!ownedObjectIds.has(link.objectId)) {
        missingReference(link.id, `Jobs-owned Stored Object ${link.objectId}`)
      }
    }
    const territorialIds = new Set(options.territorialUnits.map(({ id }) => id))
    for (const vacancy of vacancyRows) {
      if (
        vacancy.territorialUnitId !== null &&
        !territorialIds.has(vacancy.territorialUnitId)
      ) {
        missingReference(
          vacancy.id,
          `territorial unit projection ${vacancy.territorialUnitId}`,
        )
      }
    }

    return {
      municipalityId: options.municipalityId,
      settings: settingsFromRow(settings),
      categories: categoryRows.map(categoryFromRow),
      vacancies: vacancyRows.map((row) =>
        vacancyFromRows(
          row,
          requirementsByVacancy.get(row.id) ?? [],
          resultsByVacancy.get(row.id) ?? [],
        ),
      ),
      applications: applicationRows.map((row) =>
        applicationFromRows(row, filesByApplication.get(row.id) ?? []),
      ),
      members: (options.memberProfiles ?? []).map((member) =>
        structuredClone(member),
      ),
      storedObjects: objectRows.map((row: StoredObjectRow) => ({
        id: row.id,
        municipalityId: row.municipalityId,
        ownerFeature: row.ownerFeature,
        objectKey: row.objectKey,
        originalName: row.originalName,
        mediaType: row.mediaType,
        byteSize: row.sizeBytes,
        sha256: row.sha256,
        state: row.state,
        hasPdfSignature: options.isPdfSignatureVerified(row.id),
      })),
      communityStructureUnits: unitRows.map(unitReferenceFromRow),
      enterprises: enterpriseRows.map(
        (row): EnterpriseReference => ({
          id: row.id,
          slug: row.slug,
          title: row.title,
          status: row.status,
          publicPath: `/enterprises-registry/${row.slug}`,
        }),
      ),
      territorialUnits: options.territorialUnits.map((unit) =>
        structuredClone(unit),
      ),
      auditEvents: [],
      outboxIntents: outboxRows.map(outboxFromRow),
      reminders: reminderRows.map(reminderFromRow),
    }
  }

  const createAggregate = (seed: JobsRepositorySeed) =>
    createInMemoryJobsRepository(seed, aggregateOptions)

  const readRepository = async (): Promise<InMemoryJobsRepository> =>
    createAggregate(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<{
    readonly before: JobsRepositorySeed
    readonly repository: InMemoryJobsRepository
  }> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:jobs-write'))`,
    )
    // Convert a wait on the advisory lock with an old snapshot into a
    // retryable serialization conflict before evaluating domain decisions.
    await transaction
      .update(jobSettings)
      .set({ revision: sql`${jobSettings.revision}` })
      .where(eq(jobSettings.singleton, true))
    const before = await loadSeed(transaction)
    return { before, repository: createAggregate(before) }
  }

  const serializableWrite = async <Result>(
    operation: (transaction: Transaction) => Promise<Result>,
  ): Promise<Result> => {
    const maximumAttempts = 3
    for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
      try {
        return await database.transaction(operation, {
          isolationLevel: 'serializable',
        })
      } catch (error) {
        const code = postgresErrorCode(error)
        if (
          attempt === maximumAttempts ||
          code === null ||
          !retryablePostgresCodes.has(code)
        ) {
          throw error
        }
      }
    }
    throw new Error('Jobs transaction retry loop exited unexpectedly.')
  }

  const appendAudit = async (
    transaction: Transaction,
    repository: InMemoryJobsRepository,
  ): Promise<void> => {
    const events = repository.listAuditEvents()
    const event = events[0]
    if (!event || events.length !== 1) {
      throw new Error(
        'A successful Jobs mutation must emit exactly one audit event.',
      )
    }
    await options.createAuditWriter(transaction).append(event)
  }

  const assertRetained = <Row extends { readonly id: string }>(
    owner: string,
    before: readonly Row[],
    after: readonly Row[],
  ): void => {
    const afterIds = new Set(after.map(({ id }) => id))
    for (const row of before) {
      if (!afterIds.has(row.id)) {
        throw new Error(`Jobs mutation cannot delete ${owner} ${row.id}.`)
      }
    }
  }

  const appendedRows = <Row extends { readonly id: string }>(
    owner: string,
    before: readonly Row[],
    after: readonly Row[],
  ): readonly Row[] => {
    const beforeById = new Map(before.map((row) => [row.id, row]))
    for (const row of before) {
      const current = after.find(({ id }) => id === row.id)
      if (!current || JSON.stringify(current) !== JSON.stringify(row)) {
        throw new Error(`Jobs ${owner} ${row.id} is append-only.`)
      }
    }
    return after.filter(({ id }) => !beforeById.has(id))
  }

  const persistSettings = async (
    transaction: Transaction,
    snapshot: JobsRepositorySeed,
  ): Promise<void> => {
    const settings = snapshot.settings
    await transaction
      .update(jobSettings)
      .set({
        addressMode: settings.addressMode,
        addressFields: structuredClone(settings.addressFields),
        requireBirthDate: settings.requireBirthDate,
        requirePhone: settings.requirePhone,
        requireEmail: settings.requireEmail,
        revision: settings.revision,
        updatedAt: new Date(settings.updatedAt),
      })
      .where(eq(jobSettings.singleton, true))
  }

  const persistCategory = async (
    transaction: Transaction,
    category: JobCategory,
    exists: boolean,
  ): Promise<void> => {
    const values = {
      id: category.id,
      name: category.name,
      color: category.color,
      isActive: category.isActive,
      revision: category.revision,
      createdAt: new Date(category.createdAt),
      updatedAt: new Date(category.updatedAt),
    }
    if (!exists) {
      await transaction.insert(jobCategories).values(values)
      return
    }
    await transaction
      .update(jobCategories)
      .set({
        name: values.name,
        color: values.color,
        isActive: values.isActive,
        revision: values.revision,
        updatedAt: values.updatedAt,
      })
      .where(eq(jobCategories.id, category.id))
  }

  const insertVacancyRelations = async (
    transaction: Transaction,
    vacancy: JobVacancyRecord,
  ): Promise<void> => {
    const requirements = [
      ...vacancy.additionalRequirements.map((row) => ({
        ...row,
        vacancyId: vacancy.id,
        kind: 'additional-requirement' as const,
      })),
      ...vacancy.responsibilities.map((row) => ({
        ...row,
        vacancyId: vacancy.id,
        kind: 'responsibility' as const,
      })),
      ...vacancy.requiredDocuments.map((row) => ({
        ...row,
        vacancyId: vacancy.id,
        kind: 'required-document' as const,
      })),
    ]
    if (requirements.length > 0) {
      await transaction.insert(jobVacancyRequirements).values(requirements)
    }
    if (vacancy.competitionResult) {
      await transaction.insert(jobVacancyCompetitionResults).values({
        id: vacancy.competitionResult.relationId,
        vacancyId: vacancy.id,
        objectId: vacancy.competitionResult.objectId,
        originalName: vacancy.competitionResult.originalName,
        mediaType: vacancy.competitionResult.mediaType,
        byteSize: vacancy.competitionResult.byteSize,
      })
    }
  }

  const persistVacancy = async (
    transaction: Transaction,
    vacancy: JobVacancyRecord,
    exists: boolean,
  ): Promise<void> => {
    const values = vacancyValues(vacancy)
    if (!exists) {
      await transaction.insert(jobVacancies).values(values)
      await insertVacancyRelations(transaction, vacancy)
      return
    }
    await transaction
      .update(jobVacancies)
      .set({
        title: values.title,
        state: values.state,
        categoryId: values.categoryId,
        ownerKind: values.ownerKind,
        ownerCommunityUnitId: values.ownerCommunityUnitId,
        ownerEnterpriseId: values.ownerEnterpriseId,
        contactKind: values.contactKind,
        contactCommunityUnitId: values.contactCommunityUnitId,
        contactEnterpriseId: values.contactEnterpriseId,
        territorialUnitId: values.territorialUnitId,
        education: values.education,
        experience: values.experience,
        experienceHtml: values.experienceHtml,
        experienceText: values.experienceText,
        languageProficiency: values.languageProficiency,
        appointmentType: values.appointmentType,
        appointmentNote: values.appointmentNote,
        legislationKnowledge: values.legislationKnowledge,
        legislationKnowledgeHtml: values.legislationKnowledgeHtml,
        legislationKnowledgeText: values.legislationKnowledgeText,
        employmentType: values.employmentType,
        civilServiceCategory: values.civilServiceCategory,
        salaryAmount: values.salaryAmount,
        salaryNote: values.salaryNote,
        applicationsCloseAt: values.applicationsCloseAt,
        competitionAt: values.competitionAt,
        competitionAddress: values.competitionAddress,
        revision: values.revision,
        archivedAt: values.archivedAt,
        updatedAt: values.updatedAt,
      })
      .where(eq(jobVacancies.id, vacancy.id))
    await transaction
      .delete(jobVacancyRequirements)
      .where(eq(jobVacancyRequirements.vacancyId, vacancy.id))
    await transaction
      .delete(jobVacancyCompetitionResults)
      .where(eq(jobVacancyCompetitionResults.vacancyId, vacancy.id))
    await insertVacancyRelations(transaction, vacancy)
  }

  const persistApplication = async (
    transaction: Transaction,
    application: JobApplicationRecord,
    exists: boolean,
  ): Promise<void> => {
    const values = applicationValues(application)
    if (!exists) {
      await transaction.insert(jobApplications).values(values)
      if (application.resume.kind === 'file') {
        await transaction.insert(jobApplicationResumeFiles).values({
          id: application.resume.file.relationId,
          applicationId: application.id,
          objectId: application.resume.file.objectId,
          originalName: application.resume.file.originalName,
          mediaType: application.resume.file.mediaType,
          byteSize: application.resume.file.byteSize,
        })
      }
      return
    }
    await transaction
      .update(jobApplications)
      .set({
        status: values.status,
        accompanyingText: values.accompanyingText,
        internalNotes: values.internalNotes,
        internalNotesHtml: values.internalNotesHtml,
        anonymizedAt: values.anonymizedAt,
        revision: values.revision,
        updatedAt: values.updatedAt,
      })
      .where(eq(jobApplications.id, application.id))
  }

  const persistChanges = async (
    transaction: Transaction,
    before: JobsRepositorySeed,
    after: JobsRepositorySeed,
  ): Promise<void> => {
    assertRetained('category', before.categories, after.categories)
    assertRetained('vacancy', before.vacancies, after.vacancies)
    assertRetained('application', before.applications, after.applications)

    if (before.settings.revision !== after.settings.revision) {
      await persistSettings(transaction, after)
    }

    const categoryRevisions = new Map(
      before.categories.map((category) => [category.id, category.revision]),
    )
    for (const category of after.categories) {
      const previousRevision = categoryRevisions.get(category.id)
      if (previousRevision !== category.revision) {
        await persistCategory(
          transaction,
          category,
          previousRevision !== undefined,
        )
      }
    }

    const vacancyRevisions = new Map(
      before.vacancies.map((vacancy) => [vacancy.id, vacancy.revision]),
    )
    for (const vacancy of after.vacancies) {
      const previousRevision = vacancyRevisions.get(vacancy.id)
      if (previousRevision !== vacancy.revision) {
        await persistVacancy(
          transaction,
          vacancy,
          previousRevision !== undefined,
        )
      }
    }

    const applicationRevisions = new Map(
      before.applications.map((application) => [
        application.id,
        application.revision,
      ]),
    )
    for (const application of after.applications) {
      const previousRevision = applicationRevisions.get(application.id)
      if (previousRevision !== application.revision) {
        await persistApplication(
          transaction,
          application,
          previousRevision !== undefined,
        )
      }
    }

    const newOutbox = appendedRows(
      'outbox intent',
      before.outboxIntents ?? [],
      after.outboxIntents ?? [],
    )
    if (newOutbox.length > 0) {
      await transaction
        .insert(jobOutboxIntents)
        .values(newOutbox.map(outboxValues))
    }
    const newReminders = appendedRows(
      'reminder',
      before.reminders ?? [],
      after.reminders ?? [],
    )
    if (newReminders.length > 0) {
      await transaction
        .insert(jobReminders)
        .values(newReminders.map(reminderValues))
    }
  }

  const mutate = async <Value>(
    operation: (
      repository: InMemoryJobsRepository,
    ) => Promise<JobsResult<Value>>,
  ): Promise<JobsResult<Value>> =>
    serializableWrite(async (transaction) => {
      const { before, repository } = await lockedRepository(transaction)
      const result = await operation(repository)
      if (result.kind !== 'ok') return result
      await appendAudit(transaction, repository)
      await persistChanges(transaction, before, repository.snapshot())
      return result
    })

  return {
    municipalityId: options.municipalityId,
    async listPublicVacancies(input, now) {
      return (await readRepository()).listPublicVacancies(input, now)
    },
    async findPublicVacancy(id, actorId, now) {
      return (await readRepository()).findPublicVacancy(id, actorId, now)
    },
    async publicFacets(now) {
      return (await readRepository()).publicFacets(now)
    },
    async listMine(actorId, input, now) {
      return (await readRepository()).listMine(actorId, input, now)
    },
    async findMine(actorId, id, now) {
      return (await readRepository()).findMine(actorId, id, now)
    },
    async createMine(input, mutation) {
      return mutate((repository) => repository.createMine(input, mutation))
    },
    async createForMember(memberProfileId, initialStatus, input, mutation) {
      return mutate((repository) =>
        repository.createForMember(
          memberProfileId,
          initialStatus,
          input,
          mutation,
        ),
      )
    },
    async downloadCompetitionResult(relationId, now) {
      return (await readRepository()).downloadCompetitionResult(relationId, now)
    },
    async downloadOwnResume(actorId, relationId, now) {
      return (await readRepository()).downloadOwnResume(
        actorId,
        relationId,
        now,
      )
    },
    async adminReferences() {
      return (await readRepository()).adminReferences()
    },
    async getSettings() {
      return (await readRepository()).getSettings()
    },
    async updateSettings(expectedRevision, input, mutation) {
      return mutate((repository) =>
        repository.updateSettings(expectedRevision, input, mutation),
      )
    },
    async listAdminVacancies(input, now) {
      return (await readRepository()).listAdminVacancies(input, now)
    },
    async findAdminVacancy(id, now) {
      return (await readRepository()).findAdminVacancy(id, now)
    },
    async createVacancy(input, mutation) {
      return mutate((repository) => repository.createVacancy(input, mutation))
    },
    async updateVacancy(input, mutation) {
      return mutate((repository) => repository.updateVacancy(input, mutation))
    },
    async transitionVacancy(id, expectedRevision, command, mutation) {
      return mutate((repository) =>
        repository.transitionVacancy(id, expectedRevision, command, mutation),
      )
    },
    async listAdminApplications(input, now) {
      return (await readRepository()).listAdminApplications(input, now)
    },
    async findAdminApplication(id, now) {
      return (await readRepository()).findAdminApplication(id, now)
    },
    async updateApplicationStatus(id, expectedRevision, status, mutation) {
      return mutate((repository) =>
        repository.updateApplicationStatus(
          id,
          expectedRevision,
          status,
          mutation,
        ),
      )
    },
    async updateApplicationNotes(
      id,
      expectedRevision,
      internalNotes,
      internalNotesHtml,
      mutation,
    ) {
      return mutate((repository) =>
        repository.updateApplicationNotes(
          id,
          expectedRevision,
          internalNotes,
          internalNotesHtml,
          mutation,
        ),
      )
    },
    async downloadApplicationResume(relationId, now) {
      return (await readRepository()).downloadApplicationResume(relationId, now)
    },
    async listCategories(includeInactive) {
      return (await readRepository()).listCategories(includeInactive)
    },
    async createCategory(input, mutation) {
      return mutate((repository) => repository.createCategory(input, mutation))
    },
    async updateCategory(input, mutation) {
      return mutate((repository) => repository.updateCategory(input, mutation))
    },
    async setCategoryActive(id, expectedRevision, active, mutation) {
      return mutate((repository) =>
        repository.setCategoryActive(id, expectedRevision, active, mutation),
      )
    },
    async statistics(now) {
      return (await readRepository()).statistics(now)
    },
    async scheduleDueReminders(now) {
      return serializableWrite(async (transaction) => {
        const { before, repository } = await lockedRepository(transaction)
        const scheduled = await repository.scheduleDueReminders(now)
        if (scheduled === 0) return 0
        if (repository.listAuditEvents().length !== 0) {
          throw new Error(
            'Jobs reminder scheduling must not emit audit events.',
          )
        }
        const after = repository.snapshot()
        const newOutbox = appendedRows(
          'outbox intent',
          before.outboxIntents ?? [],
          after.outboxIntents ?? [],
        )
        const newReminders = appendedRows(
          'reminder',
          before.reminders ?? [],
          after.reminders ?? [],
        )
        if (
          newOutbox.length !== scheduled ||
          newReminders.length !== scheduled
        ) {
          throw new Error(
            'Each Jobs reminder must append exactly one outbox intent.',
          )
        }
        await transaction
          .insert(jobReminders)
          .values(newReminders.map(reminderValues))
        await transaction
          .insert(jobOutboxIntents)
          .values(newOutbox.map(outboxValues))
        return scheduled
      })
    },
  }
}
