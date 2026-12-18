import { describe, expect, it } from 'vitest'

import {
  jobAddressFieldRequirementsSchema,
  jobAddressSchema,
  jobApplicationCreateSchema,
  jobSalaryAmountSchema,
  jobStoredFileSchema,
  jobVacancyCreateSchema,
  jobVacancyLookupInputSchema,
  jobVacancyPublicListInputSchema,
  jobVacancyPublicPathSchema,
  jobVacancyUpdateSchema,
} from './jobs'

const ids = {
  category: '83000000-0000-4000-8000-000000000001',
  owner: '83000000-0000-4000-8000-000000000002',
  territorialUnit: '83000000-0000-4000-8000-000000000003',
  resultObject: '83000000-0000-4000-8000-000000000004',
  vacancy: '83000000-0000-4000-8000-000000000005',
  requirement: '83000000-0000-4000-8000-000000000006',
  responsibility: '83000000-0000-4000-8000-000000000007',
} as const

const emptyDocument = {
  type: 'doc' as const,
  content: [{ type: 'paragraph' as const }],
}

const address = {
  displayLabel: 'вул. Вигадана, 1, Тестове',
  country: 'Україна',
  countryCode: 'UA',
  region: 'Тестова область',
  district: null,
  locality: 'Тестове',
  street: 'вулиця Вигадана',
  building: '1',
  apartment: null,
  postcode: '00001',
  provider: 'manual' as const,
  providerPlaceId: null,
  latitude: 49.123,
  longitude: 31.456,
}

const validVacancy = {
  title: 'Координатор вигаданого молодіжного простору',
  categoryId: ids.category,
  owner: {
    kind: 'community-structure-unit' as const,
    id: ids.owner,
  },
  contact: null,
  territorialUnitId: ids.territorialUnit,
  education: 'Вища освіта',
  experience: emptyDocument,
  languageProficiency: 'Українська',
  appointmentType: 'fixed-term' as const,
  appointmentNote: 'На час повністю вигаданого проєкту',
  legislationKnowledge: emptyDocument,
  additionalRequirements: [
    {
      id: ids.requirement,
      text: 'Уважність до синтетичних даних',
      position: 0,
    },
  ],
  responsibilities: [
    {
      id: ids.responsibility,
      text: 'Координувати тестові сценарії',
      position: 0,
    },
  ],
  employmentType: 'full-time' as const,
  civilServiceCategory: 'other' as const,
  salaryAmount: '3000000000',
  salaryNote: null,
  requiredDocuments: [],
  applicationsCloseAt: '2026-08-20T18:00:00+03:00',
  competitionAt: '2026-08-21T10:00:00+03:00',
  competitionAddress: address,
  competitionResultObjectId: ids.resultObject,
}

describe('Jobs contract schemas', () => {
  it('keeps salary lossless and rejects ambiguous or out-of-range values', () => {
    expect(jobSalaryAmountSchema.parse('3000000000')).toBe('3000000000')
    expect(jobSalaryAmountSchema.safeParse('01').success).toBe(false)
    expect(jobSalaryAmountSchema.safeParse('0').success).toBe(false)
    expect(jobSalaryAmountSchema.safeParse('9223372036854775808').success).toBe(
      false,
    )
  })

  it('requires coordinate pairs and preserves valid zero coordinates', () => {
    expect(
      jobAddressSchema.safeParse({
        ...address,
        latitude: 0,
        longitude: 0,
      }).success,
    ).toBe(true)
    expect(
      jobAddressSchema.safeParse({ ...address, longitude: null }).success,
    ).toBe(false)
  })

  it('enforces ordered nested identities and competition date order', () => {
    expect(jobVacancyCreateSchema.safeParse(validVacancy).success).toBe(true)
    expect(
      jobVacancyCreateSchema.safeParse({
        ...validVacancy,
        responsibilities: [
          validVacancy.responsibilities[0],
          {
            ...validVacancy.responsibilities[0],
            text: 'Ще один обов’язок',
            position: 1,
          },
        ],
      }).success,
    ).toBe(false)
    expect(
      jobVacancyCreateSchema.safeParse({
        ...validVacancy,
        additionalRequirements: [
          validVacancy.additionalRequirements[0],
          {
            id: undefined,
            text: 'Ще одна вимога',
            position: 0,
          },
        ],
      }).success,
    ).toBe(false)
    expect(
      jobVacancyCreateSchema.safeParse({
        ...validVacancy,
        competitionAt: '2026-08-19T10:00:00+03:00',
      }).success,
    ).toBe(false)
  })

  it('models competition-result updates as preserve, remove, or replace', () => {
    const baseUpdate = {
      id: ids.vacancy,
      expectedRevision: 0,
      ...validVacancy,
    }
    const { competitionResultObjectId: _preserved, ...preserve } = baseUpdate

    expect(jobVacancyUpdateSchema.safeParse(preserve).success).toBe(true)
    expect(
      jobVacancyUpdateSchema.safeParse({
        ...baseUpdate,
        competitionResultObjectId: null,
      }).success,
    ).toBe(true)
    expect(jobVacancyUpdateSchema.safeParse(baseUpdate).success).toBe(true)
  })

  it('does not accept tenant, actor, lifecycle, count, or storage authority', () => {
    expect(
      jobVacancyCreateSchema.safeParse({
        ...validVacancy,
        municipalityId: ids.vacancy,
        state: 'published',
        applicationCount: 99,
      }).success,
    ).toBe(false)
    expect(
      jobApplicationCreateSchema.safeParse({
        vacancyId: ids.vacancy,
        resume: { kind: 'text', document: emptyDocument },
        accompanyingText: null,
        actorId: ids.owner,
        source: 'admin',
        status: 'winner',
      }).success,
    ).toBe(false)
  })

  it('requires exactly one explicit resume representation', () => {
    expect(
      jobApplicationCreateSchema.safeParse({
        vacancyId: ids.vacancy,
        resume: { kind: 'text', document: emptyDocument },
        accompanyingText: 'Синтетичний супровідний текст',
      }).success,
    ).toBe(true)
    expect(
      jobApplicationCreateSchema.safeParse({
        vacancyId: ids.vacancy,
        resume: {
          kind: 'file',
          objectId: ids.resultObject,
          document: emptyDocument,
        },
        accompanyingText: null,
      }).success,
    ).toBe(false)
  })

  it('defaults bounded filters and rejects duplicates or reversed ranges', () => {
    expect(jobVacancyPublicListInputSchema.parse({})).toMatchObject({
      page: 1,
      pageSize: 24,
      categoryIds: [],
      employmentTypes: [],
      states: [],
    })
    expect(
      jobVacancyPublicListInputSchema.safeParse({ pageSize: 51 }).success,
    ).toBe(false)
    expect(
      jobVacancyPublicListInputSchema.safeParse({
        categoryIds: [ids.category, ids.category],
      }).success,
    ).toBe(false)
    expect(
      jobVacancyPublicListInputSchema.safeParse({
        salaryMin: '10000',
        salaryMax: '9999',
      }).success,
    ).toBe(false)
  })

  it('keeps coordinate eligibility requirements consistent', () => {
    const requirements = {
      latitude: true,
      longitude: true,
      postcode: false,
      country: false,
      countryCode: false,
      locality: true,
      region: false,
      district: false,
      street: false,
      building: false,
      apartment: false,
    }
    expect(
      jobAddressFieldRequirementsSchema.safeParse(requirements).success,
    ).toBe(true)
    expect(
      jobAddressFieldRequirementsSchema.safeParse({
        ...requirements,
        longitude: false,
      }).success,
    ).toBe(false)
  })

  it('uses canonical vacancy paths and bounded PDF descriptors', () => {
    expect(jobVacancyPublicPathSchema.parse(`/jobs/show/${ids.vacancy}`)).toBe(
      `/jobs/show/${ids.vacancy}`,
    )
    expect(
      jobVacancyPublicPathSchema.safeParse(
        `/jobs/show/${ids.vacancy}?draft=true`,
      ).success,
    ).toBe(false)
    expect(jobVacancyLookupInputSchema.parse({ id: 'legacy-job-42' })).toEqual({
      id: 'legacy-job-42',
    })
    expect(
      jobVacancyLookupInputSchema.safeParse({ id: '../private' }).success,
    ).toBe(false)
    expect(
      jobStoredFileSchema.safeParse({
        relationId: ids.resultObject,
        originalName: 'result.pdf',
        mediaType: 'application/pdf',
        byteSize: 10 * 1024 * 1024 + 1,
      }).success,
    ).toBe(false)
  })
})
