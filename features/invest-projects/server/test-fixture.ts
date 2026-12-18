import type {
  InvestmentProjectAddress,
  InvestmentProjectCategory,
  InvestmentProjectFundingSource,
  InvestmentProjectStoredObject,
  InvestmentProjectTag,
} from '@dosvit/contracts/invest-projects'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import {
  createDeterministicTestObjectBody,
  deterministicTestObjectSha256,
  normalizeDeterministicTestObjectIdentity,
} from '@dosvit/stored-objects/test-fixture-content'

import type {
  InvestmentProjectRecord,
  InvestmentProjectStoredObjectSeed,
  InvestmentProjectsRepositorySeed,
} from './repository'

export type InvestmentProjectObjectFixture = {
  readonly object: InvestmentProjectStoredObjectSeed
  readonly bytesBase64: string
  readonly sha256: string
}

export type InvestmentProjectsTestFixture = InvestmentProjectsRepositorySeed & {
  readonly featureEnabled: boolean
  readonly sourceVariant:
    | 'prisma-2.1.2-beta.5'
    | 'prisma-2.1.2-beta.7'
    | 'absent'
  readonly fixtureVersion: 1
  readonly seededAuditEventId: string | null
  readonly objectFixtures: readonly InvestmentProjectObjectFixture[]
  readonly migrationCases: readonly string[]
}

const imageFixture = (
  object: InvestmentProjectStoredObjectSeed,
): InvestmentProjectObjectFixture => {
  const identity = normalizeDeterministicTestObjectIdentity({
    objectId: object.id,
    ownerFeature: object.ownerFeature,
    originalName: object.originalName,
    mediaType: object.mediaType,
    sizeBytes: object.sizeBytes,
  })
  const bytes = createDeterministicTestObjectBody(identity)

  return {
    object: { ...object, sizeBytes: identity.sizeBytes },
    bytesBase64: Buffer.from(bytes).toString('base64'),
    sha256: deterministicTestObjectSha256(identity),
  }
}

const safeDescription: TiptapDocument = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Це повністю вигаданий інвестиційний проєкт для повторюваних тестів.',
        },
      ],
    },
  ],
}

const safeKeySteps: TiptapDocument = {
  type: 'doc',
  content: [
    {
      type: 'orderedList',
      content: [
        {
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Перевірити тестові умови.' }],
            },
          ],
        },
        {
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Зафіксувати тестовий результат.' },
              ],
            },
          ],
        },
      ],
    },
  ],
}

const descriptionHtml =
  '<p>Це повністю вигаданий інвестиційний проєкт для повторюваних тестів.</p>'
const keyStepsHtml =
  '<ol><li><p>Перевірити тестові умови.</p></li><li><p>Зафіксувати тестовий результат.</p></li></ol>'

type ProjectValues = {
  readonly id: string
  readonly slug: string
  readonly title: string
  readonly projectNumber?: string | null
  readonly lifecycle: InvestmentProjectRecord['lifecycle']
  readonly category: InvestmentProjectCategory
  readonly fundingSource?: InvestmentProjectFundingSource | null
  readonly tags?: readonly InvestmentProjectTag[]
  readonly budgetAmount: string
  readonly creationOn: string | null
  readonly implementationOn: string | null
  readonly completionOn: string | null
  readonly addresses?: readonly InvestmentProjectAddress[]
  readonly cover?: InvestmentProjectStoredObject | null
  readonly galleryItems?: InvestmentProjectRecord['galleryItems']
  readonly documents?: InvestmentProjectRecord['documents']
}

const buildProject = (
  values: ProjectValues,
  timestamp: string,
): InvestmentProjectRecord => ({
  id: values.id,
  slug: values.slug,
  projectNumber: values.projectNumber ?? null,
  title: values.title,
  lifecycle: values.lifecycle,
  budgetAmount: values.budgetAmount,
  creationOn: values.creationOn,
  implementationOn: values.implementationOn,
  completionOn: values.completionOn,
  cover: values.cover ?? null,
  category: values.category,
  fundingSource: values.fundingSource ?? null,
  tags: [...(values.tags ?? [])],
  revision: 0,
  createdAt: timestamp,
  updatedAt: timestamp,
  introduction: 'Синтетичний приклад без реальних осіб, адрес або інвестицій.',
  description: structuredClone(safeDescription),
  descriptionHtml,
  keySteps: structuredClone(safeKeySteps),
  keyStepsHtml,
  profitabilityPercent: 12,
  paybackMonths: 48,
  author: 'Вигадана тестова команда',
  addresses: structuredClone([...(values.addresses ?? [])]),
  galleryItems: structuredClone([...(values.galleryItems ?? [])]),
  documents: structuredClone([...(values.documents ?? [])]),
})

const makeAddress = (
  id: string,
  position: number,
  city: string,
  territorialUnitId: string | null,
  latitude: number,
  longitude: number,
): InvestmentProjectAddress => ({
  id,
  position,
  postcode: '00000',
  country: 'Україна',
  countryCode: 'UA',
  city,
  territorialUnitId,
  region: 'Неіснуюча область',
  district: 'Вигаданий район',
  street: 'вулиця Прикладна',
  building: String(position + 1),
  apartment: null,
  latitude,
  longitude,
  revision: 0,
})

const hromadaFixture = (
  municipalityName: string,
  seededAt: Date,
): InvestmentProjectsTestFixture => {
  const municipalityId = '00000000-0000-4000-8000-000000000001'
  const territorialUnitId = '30000000-0000-4000-8000-000000000001'
  const timestamp = seededAt.toISOString()
  const energy: InvestmentProjectCategory = {
    id: '81000000-0000-4000-8000-000000000010',
    slug: 'enerhetyka',
    name: 'Вигадана енергетика',
    color: '#f2b705',
    isActive: true,
    revision: 0,
  }
  const infrastructure: InvestmentProjectCategory = {
    id: '81000000-0000-4000-8000-000000000020',
    slug: 'infrastruktura',
    name: 'Тестова інфраструктура',
    color: null,
    isActive: true,
    revision: 0,
  }
  const inactiveCategory: InvestmentProjectCategory = {
    id: '81000000-0000-4000-8000-000000000030',
    slug: 'neaktyvna-katehoriia',
    name: 'Неактивна тестова категорія',
    color: '#777777',
    isActive: false,
    revision: 0,
  }
  const localBudget: InvestmentProjectFundingSource = {
    id: '81000000-0000-4000-8000-000000000040',
    name: 'Вигаданий місцевий бюджет',
    isActive: true,
    revision: 0,
  }
  const inactiveGrant: InvestmentProjectFundingSource = {
    id: '81000000-0000-4000-8000-000000000050',
    name: 'Неактивний тестовий грант',
    isActive: false,
    revision: 0,
  }
  const green: InvestmentProjectTag = {
    id: '81000000-0000-4000-8000-000000000060',
    name: 'Зелена енергія',
    revision: 0,
  }
  const jobs: InvestmentProjectTag = {
    id: '81000000-0000-4000-8000-000000000070',
    name: 'Вигадані робочі місця',
    revision: 0,
  }
  const innovation: InvestmentProjectTag = {
    id: '81000000-0000-4000-8000-000000000080',
    name: 'Тестові інновації',
    revision: 0,
  }

  const objectFixtures: readonly InvestmentProjectObjectFixture[] = [
    imageFixture({
      id: '81000000-0000-4000-8000-000000000091',
      originalName: 'vyhadana-obkladynka.png',
      mediaType: 'image/png',
      sizeBytes: 36_000,
      downloadUrl:
        'https://objects.test-hromada.example.test/invest-projects/cover',
      imageUrl:
        'https://images.test-hromada.example.test/invest-projects/cover.webp',
      municipalityId,
      ownerFeature: 'invest-projects',
      isReady: true,
    }),
    imageFixture({
      id: '81000000-0000-4000-8000-000000000092',
      originalName: 'vyhadana-haleria-1.png',
      mediaType: 'image/png',
      sizeBytes: 36_000,
      downloadUrl:
        'https://objects.test-hromada.example.test/invest-projects/gallery-1',
      imageUrl:
        'https://images.test-hromada.example.test/invest-projects/gallery-1.webp',
      municipalityId,
      ownerFeature: 'invest-projects',
      isReady: true,
    }),
    imageFixture({
      id: '81000000-0000-4000-8000-000000000093',
      originalName: 'vyhadana-haleria-2.png',
      mediaType: 'image/png',
      sizeBytes: 36_000,
      downloadUrl:
        'https://objects.test-hromada.example.test/invest-projects/gallery-2',
      imageUrl:
        'https://images.test-hromada.example.test/invest-projects/gallery-2.webp',
      municipalityId,
      ownerFeature: 'invest-projects',
      isReady: true,
    }),
    {
      object: {
        id: '81000000-0000-4000-8000-000000000094',
        originalName: 'vyhadanyi-pasport.txt',
        mediaType: 'text/plain',
        sizeBytes: 50,
        downloadUrl:
          'https://objects.test-hromada.example.test/invest-projects/passport',
        imageUrl: null,
        municipalityId,
        ownerFeature: 'invest-projects',
        isReady: true,
      },
      bytesBase64:
        'iuVbuJ7uZHddUBDh7py5+KrTeU3Ys2suSQIOt7V5FtGK5Vu4nu5kd11QEOHunLn4qtM=',
      sha256:
        'a05f466f1d0274e38b03d03a37cf9ac78565473d19f712b924d70b7facaf64db',
    },
    {
      object: {
        id: '81000000-0000-4000-8000-000000000095',
        originalName: 'vyhadane-obgruntuvannia.txt',
        mediaType: 'text/plain',
        sizeBytes: 62,
        downloadUrl:
          'https://objects.test-hromada.example.test/invest-projects/rationale',
        imageUrl: null,
        municipalityId,
        ownerFeature: 'invest-projects',
        isReady: true,
      },
      bytesBase64:
        'KlqqU0OTjypzyvqkIMMEH8s4pQnKlvYs5a+pOlJ9E5EqWqpTQ5OPKnPK+qQgwwQfyzilCcqW9izlr6k6Un0=',
      sha256:
        'fe32bf2fd03b869a04faa9d8822aa1370aaed71b3326139c21aaa43390e8675f',
    },
  ]
  const objectById = new Map(
    objectFixtures.map((fixture) => [fixture.object.id, fixture.object]),
  )
  const requireObject = (id: string): InvestmentProjectStoredObject => {
    const object = objectById.get(id)
    if (!object) {
      throw new Error(`Missing Investment Projects object fixture ${id}.`)
    }
    return {
      id: object.id,
      originalName: object.originalName,
      mediaType: object.mediaType,
      sizeBytes: object.sizeBytes,
      downloadUrl: object.downloadUrl,
      imageUrl: object.imageUrl,
    }
  }

  const projects: readonly InvestmentProjectRecord[] = [
    buildProject(
      {
        id: '81000000-0000-4000-8000-000000000011',
        slug: 'soniachna-stantsiia-test',
        projectNumber: 'IP-3000000000',
        title: `Сонячна тестова станція · ${municipalityName}`,
        lifecycle: 'published',
        category: energy,
        fundingSource: null,
        tags: [green, innovation],
        budgetAmount: '0',
        creationOn: null,
        implementationOn: null,
        completionOn: null,
        addresses: [
          makeAddress(
            '81000000-0000-4000-8000-000000000111',
            0,
            'Вигадане тестове місто',
            territorialUnitId,
            49.123,
            31.456,
          ),
          makeAddress(
            '81000000-0000-4000-8000-000000000112',
            1,
            'Ручне Тестове',
            null,
            0,
            0,
          ),
        ],
        cover: requireObject('81000000-0000-4000-8000-000000000091'),
        galleryItems: [
          {
            id: '81000000-0000-4000-8000-000000000121',
            object: requireObject('81000000-0000-4000-8000-000000000092'),
            caption: 'Перше вигадане зображення',
            position: 0,
          },
          {
            id: '81000000-0000-4000-8000-000000000122',
            object: requireObject('81000000-0000-4000-8000-000000000093'),
            caption: 'Друге вигадане зображення',
            position: 1,
          },
        ],
        documents: [
          {
            id: '81000000-0000-4000-8000-000000000131',
            object: requireObject('81000000-0000-4000-8000-000000000094'),
            title: 'Вигаданий паспорт проєкту',
            position: 0,
          },
          {
            id: '81000000-0000-4000-8000-000000000132',
            object: requireObject('81000000-0000-4000-8000-000000000095'),
            title: 'Вигадане технічне обґрунтування',
            position: 1,
          },
        ],
      },
      timestamp,
    ),
    buildProject(
      {
        id: '81000000-0000-4000-8000-000000000012',
        slug: 'velykyi-testovyi-tsentr',
        title: `Великий тестовий центр · ${municipalityName}`,
        lifecycle: 'published',
        category: infrastructure,
        fundingSource: localBudget,
        tags: [jobs],
        budgetAmount: '3000000000',
        creationOn: '2025-12-20',
        implementationOn: '2026-01-20',
        completionOn: '2027-01-20',
        addresses: [
          makeAddress(
            '81000000-0000-4000-8000-000000000113',
            0,
            'Вигадане тестове місто',
            territorialUnitId,
            49.2,
            31.5,
          ),
        ],
      },
      timestamp,
    ),
    buildProject(
      {
        id: '81000000-0000-4000-8000-000000000013',
        slug: 'zavershenyi-sohodni',
        title: `Завершений сьогодні тестовий проєкт · ${municipalityName}`,
        lifecycle: 'published',
        category: infrastructure,
        fundingSource: localBudget,
        tags: [innovation],
        budgetAmount: '125000',
        creationOn: '2025-01-20',
        implementationOn: '2025-06-01',
        completionOn: '2026-01-20',
      },
      timestamp,
    ),
    buildProject(
      {
        id: '81000000-0000-4000-8000-000000000014',
        slug: 'maibutnia-chernetka',
        title: `Майбутня тестова чернетка · ${municipalityName}`,
        lifecycle: 'draft',
        category: energy,
        fundingSource: null,
        tags: [green],
        budgetAmount: '900000',
        creationOn: '2026-01-01',
        implementationOn: '2026-12-01',
        completionOn: null,
      },
      timestamp,
    ),
    buildProject(
      {
        id: '81000000-0000-4000-8000-000000000015',
        slug: 'arkhivnyi-zavershenyi',
        title: `Архівний завершений проєкт · ${municipalityName}`,
        lifecycle: 'archived',
        category: infrastructure,
        fundingSource: localBudget,
        tags: [jobs],
        budgetAmount: '450000',
        creationOn: '2023-01-01',
        implementationOn: '2023-02-01',
        completionOn: '2024-01-01',
      },
      timestamp,
    ),
    buildProject(
      {
        id: '81000000-0000-4000-8000-000000000016',
        slug: 'skhovanyi-katehoriieiu',
        title: `Прихований неактивною категорією · ${municipalityName}`,
        lifecycle: 'published',
        category: inactiveCategory,
        fundingSource: null,
        budgetAmount: '700000',
        creationOn: '2026-01-02',
        implementationOn: null,
        completionOn: null,
      },
      timestamp,
    ),
    buildProject(
      {
        id: '81000000-0000-4000-8000-000000000017',
        slug: 'skhovanyi-finansuvanniam',
        title: `Прихований неактивним фінансуванням · ${municipalityName}`,
        lifecycle: 'published',
        category: energy,
        fundingSource: inactiveGrant,
        budgetAmount: '800000',
        creationOn: '2026-01-03',
        implementationOn: null,
        completionOn: null,
      },
      timestamp,
    ),
  ]

  return {
    municipalityId,
    territorialUnitIds: [territorialUnitId],
    categories: [energy, infrastructure, inactiveCategory],
    fundingSources: [localBudget, inactiveGrant],
    tags: [green, jobs, innovation],
    storedObjects: objectFixtures.map((fixture) => fixture.object),
    projects,
    featureEnabled: true,
    sourceVariant: 'prisma-2.1.2-beta.7',
    fixtureVersion: 1,
    seededAuditEventId: '81000000-0000-4000-8000-000000000099',
    objectFixtures,
    migrationCases: [
      'plural-addresses',
      'manual-address-without-territorial-unit',
      'budget-above-graphql-int',
      'inactive-dictionary-visibility',
    ],
  }
}

const veselkaFixture = (
  municipalityName: string,
  seededAt: Date,
): InvestmentProjectsTestFixture => {
  const municipalityId = '00000000-0000-4000-8000-000000000101'
  const territorialUnitId = '30000000-0000-4000-8000-000000000101'
  const category: InvestmentProjectCategory = {
    id: '82000000-0000-4000-8000-000000000010',
    slug: 'testova-spadshchyna',
    name: 'Тестова спадщина',
    color: '#6f42c1',
    isActive: true,
    revision: 0,
  }
  const tag: InvestmentProjectTag = {
    id: '82000000-0000-4000-8000-000000000060',
    name: 'Міграція beta.5',
    revision: 0,
  }
  const project = buildProject(
    {
      id: '82000000-0000-4000-8000-000000000011',
      slug: 'veselka-singular-address',
      title: `Тестовий проєкт із резервною адресою · ${municipalityName}`,
      lifecycle: 'published',
      category,
      tags: [tag],
      budgetAmount: '2147483648',
      creationOn: '2021-05-07',
      implementationOn: null,
      completionOn: null,
      addresses: [
        makeAddress(
          '82000000-0000-4000-8000-000000000111',
          0,
          'Вигадане місто Веселка',
          territorialUnitId,
          48.5,
          30.5,
        ),
      ],
    },
    seededAt.toISOString(),
  )

  return {
    municipalityId,
    territorialUnitIds: [territorialUnitId],
    categories: [category],
    fundingSources: [],
    tags: [tag],
    storedObjects: [],
    projects: [project],
    featureEnabled: false,
    sourceVariant: 'prisma-2.1.2-beta.5',
    fixtureVersion: 1,
    seededAuditEventId: '82000000-0000-4000-8000-000000000099',
    objectFixtures: [],
    migrationCases: ['singular-address-fallback', 'disabled-with-data'],
  }
}

/**
 * Extends exactly the three platform municipalities. Oбрій deliberately has
 * no feature rows, proving that an identical tenant schema does not imply an
 * installed or enabled feature.
 */
export const createInvestmentProjectsTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): InvestmentProjectsTestFixture => {
  switch (municipalityId) {
    case '00000000-0000-4000-8000-000000000001':
      return hromadaFixture(municipalityName, seededAt)
    case '00000000-0000-4000-8000-000000000101':
      return veselkaFixture(municipalityName, seededAt)
    case '00000000-0000-4000-8000-000000000201':
      return {
        municipalityId,
        territorialUnitIds: ['30000000-0000-4000-8000-000000000201'],
        categories: [],
        fundingSources: [],
        tags: [],
        storedObjects: [],
        projects: [],
        featureEnabled: false,
        sourceVariant: 'absent',
        fixtureVersion: 1,
        seededAuditEventId: null,
        objectFixtures: [],
        migrationCases: ['absent-installation'],
      }
    default:
      throw new Error(
        `No Investment Projects test fixture is defined for ${municipalityId}.`,
      )
  }
}
