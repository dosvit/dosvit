import { describe, expect, it } from 'vitest'

import {
  citizenServiceWriteSchema,
  emptyServicesDocument,
  serviceCatalogSettingsWriteSchema,
  serviceSectionWriteSchema,
  servicesExternalUrlSchema,
  servicesSlugSchema,
} from './services'

const ids = {
  section: '81000000-0000-4000-8000-000000000001',
  provider: '81000000-0000-4000-8000-000000000002',
  document: '81000000-0000-4000-8000-000000000003',
  object: '81000000-0000-4000-8000-000000000004',
  relation: '81000000-0000-4000-8000-000000000005',
  link: '81000000-0000-4000-8000-000000000006',
} as const

const validInternalService = {
  kind: 'internal',
  sectionId: ids.section,
  slug: 'administratyvna-posluha',
  externalUrl: null,
  title: 'Адміністративна послуга',
  sortOrder: 0,
  body: emptyServicesDocument,
  instructions: emptyServicesDocument,
  serviceTerm: 'До десяти робочих днів',
  refusal: emptyServicesDocument,
  resultText: 'Витяг з тестового реєстру',
  mapUrl: 'https://maps.example.test/service',
  onlineLinks: [
    {
      id: ids.link,
      title: 'Подати заяву',
      url: 'https://services.example.test/apply',
      sortOrder: 0,
    },
  ],
  regulatoryLinks: [],
  rates: [
    {
      title: 'Видача витягу',
      unit: 'одна заява',
      rateText: 'Безоплатно',
      note: null,
      sortOrder: 0,
    },
  ],
  providerIds: [ids.provider],
  relatedDocumentIds: [ids.document],
  rateRegulationDocumentIds: [],
  templates: [
    {
      id: ids.relation,
      objectId: ids.object,
      title: 'Тестова форма',
      sortOrder: 0,
    },
  ],
} as const

describe('Services contract', () => {
  it('normalizes a valid internal service while preserving display strings', () => {
    const parsed = citizenServiceWriteSchema.parse({
      ...validInternalService,
      slug: '  ADMINISTRATYVNA-POSLUHA  ',
      title: '  Адміністративна послуга  ',
      rates: [
        {
          ...validInternalService.rates[0],
          rateText: '  Безоплатно  ',
        },
      ],
    })

    expect(parsed.slug).toBe('administratyvna-posluha')
    expect(parsed.title).toBe('Адміністративна послуга')
    expect(parsed.rates[0]?.rateText).toBe('Безоплатно')
  })

  it('requires the destination belonging to each service kind', () => {
    expect(
      citizenServiceWriteSchema.safeParse({
        ...validInternalService,
        slug: null,
      }).success,
    ).toBe(false)

    expect(
      citizenServiceWriteSchema.safeParse({
        ...validInternalService,
        kind: 'external',
        slug: null,
        externalUrl: null,
      }).success,
    ).toBe(false)

    expect(
      citizenServiceWriteSchema.parse({
        ...validInternalService,
        kind: 'external',
        slug: null,
        externalUrl: 'https://external.example.test/start',
      }).externalUrl,
    ).toBe('https://external.example.test/start')
  })

  it('accepts only absolute HTTP(S) URLs without embedded credentials', () => {
    expect(
      servicesExternalUrlSchema.parse('https://services.example.test/path'),
    ).toBe('https://services.example.test/path')
    expect(
      servicesExternalUrlSchema.safeParse('javascript:alert(1)').success,
    ).toBe(false)
    expect(
      servicesExternalUrlSchema.safeParse(
        'https://editor:secret@services.example.test/path',
      ).success,
    ).toBe(false)
  })

  it('rejects duplicate provider, document, object, and nested relation IDs', () => {
    const duplicate = citizenServiceWriteSchema.safeParse({
      ...validInternalService,
      providerIds: [ids.provider, ids.provider],
      relatedDocumentIds: [ids.document, ids.document],
      templates: [
        validInternalService.templates[0],
        {
          ...validInternalService.templates[0],
          sortOrder: 1,
        },
      ],
      onlineLinks: [
        validInternalService.onlineLinks[0],
        {
          ...validInternalService.onlineLinks[0],
          sortOrder: 1,
        },
      ],
    })

    expect(duplicate.success).toBe(false)
    if (!duplicate.success) {
      const paths = duplicate.error.issues.map((issue) => issue.path[0])
      expect(paths).toEqual(
        expect.arrayContaining([
          'onlineLinks',
          'templates',
          'providerIds',
          'relatedDocumentIds',
        ]),
      )
    }
  })

  it('bounds and validates the fixed section icon language', () => {
    const section = {
      slug: 'sotsialnyi-zakhyst',
      title: 'Соціальний захист',
      welcome: emptyServicesDocument,
      iconKey: 15,
      sortOrder: 0,
      parentId: null,
      responsible: {
        kind: 'community-structure-unit',
        id: ids.provider,
      },
      newsTagId: null,
      documentTagId: null,
    } as const

    expect(serviceSectionWriteSchema.parse(section).iconKey).toBe(15)
    expect(
      serviceSectionWriteSchema.safeParse({ ...section, iconKey: 16 }).success,
    ).toBe(false)
  })

  it('keeps strict object boundaries for settings, sections, and services', () => {
    expect(
      serviceCatalogSettingsWriteSchema.safeParse({
        about: emptyServicesDocument,
        legacyHtml: '<script />',
      }).success,
    ).toBe(false)
    expect(
      serviceSectionWriteSchema.safeParse({
        slug: 'test',
        title: 'Тест',
        welcome: emptyServicesDocument,
        iconKey: 1,
        sortOrder: 0,
        parentId: null,
        responsible: null,
        newsTagId: null,
        documentTagId: null,
        status: 'ACTIVE',
      }).success,
    ).toBe(false)
    expect(
      citizenServiceWriteSchema.safeParse({
        ...validInternalService,
        copiedEnterprise: { title: 'Не повинно прийматися' },
      }).success,
    ).toBe(false)
  })

  it('normalizes slugs but rejects route separators and Unicode lookalikes', () => {
    expect(servicesSlugSchema.parse('  TEST-SERVICE_2 ')).toBe('test-service_2')
    expect(servicesSlugSchema.safeParse('section/service').success).toBe(false)
    expect(servicesSlugSchema.safeParse('послуга').success).toBe(false)
  })
})
