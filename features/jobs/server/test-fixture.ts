import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type {
  JobAddress,
  JobApplicantSnapshot,
  JobApplicationStatus,
  JobCategory,
  JobTerritorialUnit,
} from '@dosvit/contracts/jobs'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { sanitizeRichText } from '@dosvit/rich-text'

import {
  ageOn,
  JOBS_REMINDER_POLICY_VERSION,
  jobsReminderIdempotencyKey,
} from './job-policy'
import type {
  JobApplicationRecord,
  JobFileLinkRecord,
  JobMemberProfile,
  JobProfileAddress,
  JobStoredObjectRecord,
  JobsTestFixture,
  JobVacancyRecord,
} from './model'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly featureEnabled: boolean
  readonly scenario: JobsTestFixture['scenario']
  readonly communityStructureUnitId: string
  readonly enterpriseId: string
}

const configurations = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '94000000',
    token: 'test-hromada',
    featureEnabled: true,
    scenario: 'rich',
    communityStructureUnitId: '21000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000011',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '95000000',
    token: 'veselka',
    featureEnabled: true,
    scenario: 'sparse',
    communityStructureUnitId: '22000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000111',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '96000000',
    token: 'obrii',
    featureEnabled: false,
    scenario: 'disabled-retained',
    communityStructureUnitId: '23000000-0000-4000-8000-000000000003',
    enterpriseId: '30000000-0000-4000-8000-000000000211',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

const fixtureId = (
  configuration: FixtureConfiguration,
  suffix: number,
): string =>
  `${configuration.prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const plusDays = (date: Date, days: number): string =>
  new Date(date.getTime() + days * 24 * 60 * 60 * 1_000).toISOString()

const document = (text: string): TiptapDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      ...(text ? { content: [{ type: 'text' as const, text }] } : {}),
    },
  ],
})

const rendered = (text: string) => sanitizeRichText(document(text))

const profileAddress = (token: string): JobProfileAddress => ({
  displayLabel: `вул. Макетна, 7, Неіснуюче місто · ${token}`,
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

const competitionAddress = (
  token: string,
  provider: JobAddress['provider'],
): JobAddress => ({
  ...profileAddress(token),
  displayLabel: `пл. Конкурсна, 1, Неіснуюче місто · ${token}`,
  provider,
  providerPlaceId: provider === 'photon' ? `photon-${token}-1` : null,
  street: 'площа Конкурсна',
  building: '1',
})

const member = (
  id: string,
  profileId: string,
  sequence: number,
  token: string,
): JobMemberProfile => ({
  profileId,
  actorId: id,
  displayName: `Вигаданий кандидат ${sequence}`,
  birthDate: `199${sequence}-0${Math.min(sequence, 9)}-10`,
  email: `candidate-${sequence}@jobs.example.test`,
  phone: `+38000000${String(sequence).padStart(3, '0')}`,
  registrationAddress: profileAddress(`${token}-registration-${sequence}`),
  livingAddress: profileAddress(`${token}-living-${sequence}`),
})

const applicantSnapshot = (
  profile: JobMemberProfile,
  submittedAt: string,
): JobApplicantSnapshot => {
  const { profileId: _profileId, ...snapshot } = structuredClone(profile)
  return {
    ...snapshot,
    ageAtSubmission: ageOn(profile.birthDate, new Date(submittedAt)),
  }
}

const storedObject = (
  municipalityId: string,
  id: string,
  originalName: string,
  byteSize: number,
  ownerFeature = 'jobs',
): JobStoredObjectRecord => ({
  id,
  municipalityId,
  ownerFeature,
  objectKey: `originals/${municipalityId}/${ownerFeature}/${id}.pdf`,
  originalName,
  mediaType: 'application/pdf',
  byteSize,
  sha256: id.replaceAll('-', '').padEnd(64, '0').slice(0, 64),
  state: 'ready',
  hasPdfSignature: true,
})

const fileLink = (
  relationId: string,
  object: JobStoredObjectRecord,
): JobFileLinkRecord => ({
  relationId,
  objectId: object.id,
  originalName: object.originalName,
  mediaType: 'application/pdf',
  byteSize: object.byteSize,
})

const category = (
  id: string,
  name: string,
  color: string,
  isActive: boolean,
  timestamp: string,
): JobCategory => ({
  id,
  name,
  color,
  isActive,
  revision: isActive ? 0 : 1,
  createdAt: timestamp,
  updatedAt: timestamp,
})

const vacancy = (input: {
  readonly id: string
  readonly legacyId: string
  readonly title: string
  readonly state: JobVacancyRecord['state']
  readonly categoryId: string
  readonly owner: JobVacancyRecord['owner']
  readonly contact: JobVacancyRecord['contact']
  readonly territorialUnitId: string
  readonly employmentType: JobVacancyRecord['employmentType']
  readonly salaryAmount: string
  readonly closeAt: string | null
  readonly competitionAt: string | null
  readonly address: JobAddress | null
  readonly result: JobFileLinkRecord | null
  readonly timestamp: string
  readonly nestedId: (offset: number) => string
}): JobVacancyRecord => {
  const experience = rendered(
    'Досвід із повністю вигаданими муніципальними сценаріями.',
  )
  const legislation = rendered(
    'Знання лише тестових положень, що не мають юридичної сили.',
  )
  return {
    id: input.id,
    legacyId: input.legacyId,
    title: input.title,
    state: input.state,
    categoryId: input.categoryId,
    owner: structuredClone(input.owner),
    contact: structuredClone(input.contact),
    territorialUnitId: input.territorialUnitId,
    education: 'Вигадана профільна освіта',
    experience: experience.document,
    experienceHtml: experience.html,
    experienceText: 'Досвід із повністю вигаданими муніципальними сценаріями.',
    languageProficiency: 'Українська',
    appointmentType: 'fixed-term',
    appointmentNote: 'Лише на строк тестового сценарію',
    legislationKnowledge: legislation.document,
    legislationKnowledgeHtml: legislation.html,
    legislationKnowledgeText:
      'Знання лише тестових положень, що не мають юридичної сили.',
    additionalRequirements: [
      {
        id: input.nestedId(1),
        text: 'Уважність до синтетичних даних',
        position: 0,
      },
    ],
    responsibilities: [
      {
        id: input.nestedId(2),
        text: 'Підтримувати ізоляцію тестових громад',
        position: 0,
      },
    ],
    employmentType: input.employmentType,
    civilServiceCategory: 'other',
    salaryAmount: input.salaryAmount,
    salaryNote: 'Умовна сума для перевірки точності',
    requiredDocuments: [
      {
        id: input.nestedId(3),
        text: 'Вигадана заява кандидата',
        position: 0,
      },
    ],
    applicationsCloseAt: input.closeAt,
    competitionAt: input.competitionAt,
    competitionAddress: structuredClone(input.address),
    competitionResult: structuredClone(input.result),
    revision: input.state === 'draft' ? 0 : 1,
    archivedAt: input.state === 'archived' ? input.timestamp : null,
    createdAt: input.timestamp,
    updatedAt: input.timestamp,
  }
}

const application = (input: {
  readonly id: string
  readonly legacyId: string
  readonly vacancyId: string
  readonly profile: JobMemberProfile
  readonly submittedByActorId?: string
  readonly source: JobApplicationRecord['source']
  readonly status: JobApplicationStatus
  readonly submittedAt: string
  readonly resume: JobApplicationRecord['resume']
}): JobApplicationRecord => ({
  id: input.id,
  legacyId: input.legacyId,
  vacancyId: input.vacancyId,
  applicant: applicantSnapshot(input.profile, input.submittedAt),
  submittedByActorId: input.submittedByActorId ?? input.profile.actorId,
  source: input.source,
  status: input.status,
  resume: structuredClone(input.resume),
  accompanyingText: 'Повністю вигаданий супровідний текст.',
  internalNotes: document(''),
  internalNotesHtml: '<p></p>',
  anonymizedAt: null,
  revision: input.status === 'new' ? 0 : 1,
  submittedAt: input.submittedAt,
  updatedAt: input.submittedAt,
})

const communityReference = (
  configuration: FixtureConfiguration,
  municipalityName: string,
): CommunityStructureUnitReference => ({
  id: configuration.communityStructureUnitId,
  slug: `fictional-jobs-unit-${configuration.token}`,
  kind: 'department',
  label: `Вигаданий відділ зайнятості · ${municipalityName}`,
  position: null,
})

const enterpriseReference = (
  configuration: FixtureConfiguration,
  municipalityName: string,
): EnterpriseReference => ({
  id: configuration.enterpriseId,
  slug: `testove-pidpryiemstvo-${configuration.token}`,
  title: `Тестове підприємство · ${municipalityName}`,
  status: 'active',
  publicPath: `/enterprises-registry/testove-pidpryiemstvo-${configuration.token}`,
})

/**
 * Produces repeatable rich, sparse, and disabled-retained Jobs data. The
 * caller supplies the municipality territorial-unit identity because it is
 * platform-owned, while every Jobs-owned identity is derived here.
 */
export const createJobsTestFixture = (
  municipalityId: string,
  municipalityName: string,
  territorialUnit: JobTerritorialUnit,
  seededAt: Date,
): JobsTestFixture => {
  const configuration =
    configurations[municipalityId as keyof typeof configurations]
  if (!configuration) {
    throw new Error(`No Jobs test fixture is defined for ${municipalityId}`)
  }

  const id = (suffix: number): string => fixtureId(configuration, suffix)
  const timestamp = seededAt.toISOString()
  const activeCategory = category(
    id(1),
    'Вигадане муніципальне управління',
    '#2468a2',
    true,
    timestamp,
  )
  const archivedCategory = category(
    id(2),
    'Архівна тестова категорія',
    '#777777',
    false,
    timestamp,
  )
  const unit = communityReference(configuration, municipalityName)
  const enterprise = enterpriseReference(configuration, municipalityName)
  const resultObject = storedObject(
    municipalityId,
    id(201),
    'fictional-competition-result.pdf',
    82_000,
  )
  const resumeObject = storedObject(
    municipalityId,
    id(202),
    'fictional-resume.pdf',
    64_000,
  )
  const wrongFeatureObject = storedObject(
    municipalityId,
    id(203),
    'wrong-owner.pdf',
    10_000,
    'documents',
  )
  const resultLink = fileLink(id(601), resultObject)
  const resumeLink = fileLink(id(602), resumeObject)
  const profiles = Array.from({ length: 6 }, (_, index) =>
    member(id(301 + index), id(901 + index), index + 1, configuration.token),
  )
  const owner = profiles[0]
  const otherMember = profiles[1]
  const staff = profiles[5]
  if (!owner || !otherMember || !staff) {
    throw new Error('Jobs fixture profiles are incomplete.')
  }

  const organizationOwner = {
    kind: 'community-structure-unit' as const,
    id: unit.id,
  }
  const enterpriseOwner = { kind: 'enterprise' as const, id: enterprise.id }
  const openVacancy = vacancy({
    id: id(401),
    legacyId: `legacy-open-${configuration.token}`,
    title: `Координатор вигаданих сервісів · ${municipalityName}`,
    state: 'published',
    categoryId: activeCategory.id,
    owner: organizationOwner,
    contact: enterpriseOwner,
    territorialUnitId: territorialUnit.id,
    employmentType: 'full-time',
    salaryAmount: '3000000000',
    closeAt: plusDays(seededAt, 270),
    competitionAt: plusDays(seededAt, 271),
    address: competitionAddress(configuration.token, 'photon'),
    result: null,
    timestamp,
    nestedId: (offset) => id(410 + offset),
  })
  const closedVacancy = vacancy({
    id: id(402),
    legacyId: `legacy-closed-${configuration.token}`,
    title: `Фахівець завершеного тестового конкурсу · ${municipalityName}`,
    state: 'published',
    categoryId: activeCategory.id,
    owner: enterpriseOwner,
    contact: organizationOwner,
    territorialUnitId: territorialUnit.id,
    employmentType: 'part-time',
    salaryAmount: '25000',
    closeAt: plusDays(seededAt, 30),
    competitionAt: plusDays(seededAt, 31),
    address: competitionAddress(configuration.token, 'manual'),
    result: null,
    timestamp,
    nestedId: (offset) => id(420 + offset),
  })
  const archivedVacancy = vacancy({
    id: id(403),
    legacyId: `legacy-archived-${configuration.token}`,
    title: `Архівна вигадана вакансія · ${municipalityName}`,
    state: 'archived',
    categoryId: archivedCategory.id,
    owner: enterpriseOwner,
    contact: null,
    territorialUnitId: territorialUnit.id,
    employmentType: 'remote',
    salaryAmount: '21000',
    closeAt: plusDays(seededAt, 10),
    competitionAt: plusDays(seededAt, 11),
    address: competitionAddress(configuration.token, 'manual'),
    result: resultLink,
    timestamp,
    nestedId: (offset) => id(430 + offset),
  })
  const draftVacancy = vacancy({
    id: id(404),
    legacyId: `legacy-draft-${configuration.token}`,
    title: `Чернетка вигаданої вакансії · ${municipalityName}`,
    state: 'draft',
    categoryId: activeCategory.id,
    owner: organizationOwner,
    contact: null,
    territorialUnitId: territorialUnit.id,
    employmentType: 'internship',
    salaryAmount: '18000',
    closeAt: null,
    competitionAt: null,
    address: null,
    result: null,
    timestamp,
    nestedId: (offset) => id(440 + offset),
  })

  const typedResume = rendered('Повністю вигаданий текст резюме кандидата.')
  const statusRows: readonly JobApplicationStatus[] = [
    'new',
    'in-work',
    'rejected',
    'participation',
    'winner',
  ]
  const richApplications = statusRows.map((status, index) => {
    const profile = profiles[index]
    if (!profile) throw new Error('Jobs fixture applicant is missing.')
    return application({
      id: id(501 + index),
      legacyId: `legacy-application-${index + 1}-${configuration.token}`,
      vacancyId:
        index < 2
          ? openVacancy.id
          : index < 4
            ? closedVacancy.id
            : archivedVacancy.id,
      profile,
      ...(index === 4 ? { submittedByActorId: staff.actorId } : {}),
      source: index === 4 ? 'admin' : 'citizen',
      status,
      submittedAt: plusDays(seededAt, index + 1),
      resume:
        index === 1
          ? { kind: 'file', file: resumeLink }
          : {
              kind: 'text',
              document: typedResume.document,
              html: typedResume.html,
              text: 'Повністю вигаданий текст резюме кандидата.',
            },
    })
  })
  const sparseApplication = application({
    id: id(501),
    legacyId: `legacy-application-sparse-${configuration.token}`,
    vacancyId: archivedVacancy.id,
    profile: owner,
    source: 'citizen',
    status: 'rejected',
    submittedAt: plusDays(seededAt, 2),
    resume: {
      kind: 'text',
      document: typedResume.document,
      html: typedResume.html,
      text: 'Повністю вигаданий текст резюме кандидата.',
    },
  })

  const vacancies =
    configuration.scenario === 'rich'
      ? [openVacancy, closedVacancy, archivedVacancy, draftVacancy]
      : configuration.scenario === 'sparse'
        ? [openVacancy, archivedVacancy]
        : [closedVacancy, archivedVacancy]
  const applications =
    configuration.scenario === 'rich' ? richApplications : [sparseApplication]
  if (!closedVacancy.competitionAt) {
    throw new Error('Jobs closed-vacancy fixture needs a competition date.')
  }
  const pendingReminderIdempotencyKey = jobsReminderIdempotencyKey({
    municipalityId,
    vacancyId: closedVacancy.id,
    competitionAt: closedVacancy.competitionAt,
  })

  return {
    municipalityId,
    featureEnabled: configuration.featureEnabled,
    scenario: configuration.scenario,
    ids: {
      activeCategory: activeCategory.id,
      archivedCategory: archivedCategory.id,
      openVacancy: openVacancy.id,
      closedVacancy: closedVacancy.id,
      archivedVacancy: archivedVacancy.id,
      draftVacancy: draftVacancy.id,
      textApplication: id(501),
      fileApplication: id(502),
      owner: owner.actorId,
      ownerProfile: owner.profileId,
      otherMember: otherMember.actorId,
      otherMemberProfile: otherMember.profileId,
      staff: staff.actorId,
      staffProfile: staff.profileId,
      resumeObject: resumeObject.id,
      resultObject: resultObject.id,
      wrongFeatureObject: wrongFeatureObject.id,
    },
    settings: {
      addressMode: configuration.scenario === 'sparse' ? 'none' : 'either',
      addressFields: {
        latitude: false,
        longitude: false,
        postcode: true,
        country: false,
        countryCode: false,
        locality: true,
        region: false,
        district: false,
        street: true,
        building: false,
        apartment: false,
      },
      requireBirthDate: configuration.scenario !== 'sparse',
      requirePhone: configuration.scenario !== 'sparse',
      requireEmail: true,
      revision: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    categories: [activeCategory, archivedCategory],
    vacancies,
    applications,
    members: profiles,
    storedObjects:
      configuration.scenario === 'sparse'
        ? [resultObject, wrongFeatureObject]
        : [resultObject, resumeObject, wrongFeatureObject],
    communityStructureUnits: [unit],
    enterprises: [enterprise],
    territorialUnits: [structuredClone(territorialUnit)],
    outboxIntents: [
      {
        id: id(701),
        kind: 'application-notification',
        aggregateId: applications[0]?.id ?? id(501),
        idempotencyKey: `jobs:application:${applications[0]?.id ?? id(501)}:created`,
        templateKey: 'jobs-new-application',
        availableAt: timestamp,
        createdAt: timestamp,
      },
      ...(configuration.scenario === 'sparse'
        ? []
        : [
            {
              id: id(702),
              kind: 'stale-vacancy-reminder' as const,
              aggregateId: closedVacancy.id,
              idempotencyKey: pendingReminderIdempotencyKey,
              templateKey: 'jobs-stale-vacancy-reminder',
              availableAt: plusDays(seededAt, 45),
              createdAt: plusDays(seededAt, 45),
            },
          ]),
    ],
    reminders: [
      ...(configuration.scenario === 'sparse'
        ? []
        : [
            {
              id: id(801),
              vacancyId: closedVacancy.id,
              policyVersion: JOBS_REMINDER_POLICY_VERSION,
              idempotencyKey: pendingReminderIdempotencyKey,
              state: 'pending' as const,
              dueAt: plusDays(seededAt, 45),
              deliveredAt: null,
            },
          ]),
      {
        id: id(802),
        vacancyId: archivedVacancy.id,
        policyVersion: JOBS_REMINDER_POLICY_VERSION,
        idempotencyKey: `jobs:${municipalityId}:${archivedVacancy.id}:${archivedVacancy.competitionAt}:${JOBS_REMINDER_POLICY_VERSION}`,
        state: 'delivered',
        dueAt: plusDays(seededAt, 25),
        deliveredAt: plusDays(seededAt, 25),
      },
    ],
  }
}
