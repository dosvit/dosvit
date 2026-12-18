import type { CommunityStructureDictionary } from '@dosvit/contracts/community-structure'
import {
  deterministicTestObjectSha256,
  normalizeDeterministicTestObjectIdentity,
} from '@dosvit/stored-objects/test-fixture-content'

import type { CommunityStructureStoredObjectSeed } from './repository'
import type {
  StoredCommunityStructureUnit,
  StoredDepartment,
  StoredElectedTerm,
  StoredPerson,
} from './unit-model'

type FixtureIds = {
  readonly head: string
  readonly executive: string
  readonly services: string
  readonly specialist: string
  readonly council: string
  readonly deputy: string
  readonly formerDeputy: string
  readonly inactive: string
  readonly headTerm: string
  readonly deputyTerm: string
  readonly formerDeputyTerm: string
  readonly party: string
  readonly commission: string
  readonly photoObject: string
  readonly fileObject: string
  readonly reportObject: string
  readonly fileRelation: string
  readonly reportRelation: string
  readonly relatedDocument: string
}

const fixtureIdsByMunicipality = {
  '00000000-0000-4000-8000-000000000001': {
    head: '21000000-0000-4000-8000-000000000001',
    executive: '21000000-0000-4000-8000-000000000002',
    services: '21000000-0000-4000-8000-000000000003',
    specialist: '21000000-0000-4000-8000-000000000004',
    council: '21000000-0000-4000-8000-000000000005',
    deputy: '21000000-0000-4000-8000-000000000006',
    formerDeputy: '21000000-0000-4000-8000-000000000007',
    inactive: '21000000-0000-4000-8000-000000000008',
    headTerm: '21000000-0000-4000-8000-000000000011',
    deputyTerm: '21000000-0000-4000-8000-000000000012',
    formerDeputyTerm: '21000000-0000-4000-8000-000000000013',
    party: '21000000-0000-4000-8000-000000000021',
    commission: '21000000-0000-4000-8000-000000000022',
    photoObject: '3a100000-0000-4000-8000-000000000001',
    fileObject: '3a100000-0000-4000-8000-000000000002',
    reportObject: '3a100000-0000-4000-8000-000000000003',
    fileRelation: '21000000-0000-4000-8000-000000000032',
    reportRelation: '21000000-0000-4000-8000-000000000033',
    relatedDocument: '61000000-0000-4000-8000-000000000101',
  },
  '00000000-0000-4000-8000-000000000101': {
    head: '22000000-0000-4000-8000-000000000001',
    executive: '22000000-0000-4000-8000-000000000002',
    services: '22000000-0000-4000-8000-000000000003',
    specialist: '22000000-0000-4000-8000-000000000004',
    council: '22000000-0000-4000-8000-000000000005',
    deputy: '22000000-0000-4000-8000-000000000006',
    formerDeputy: '22000000-0000-4000-8000-000000000007',
    inactive: '22000000-0000-4000-8000-000000000008',
    headTerm: '22000000-0000-4000-8000-000000000011',
    deputyTerm: '22000000-0000-4000-8000-000000000012',
    formerDeputyTerm: '22000000-0000-4000-8000-000000000013',
    party: '22000000-0000-4000-8000-000000000021',
    commission: '22000000-0000-4000-8000-000000000022',
    photoObject: '3a200000-0000-4000-8000-000000000001',
    fileObject: '3a200000-0000-4000-8000-000000000002',
    reportObject: '3a200000-0000-4000-8000-000000000003',
    fileRelation: '22000000-0000-4000-8000-000000000032',
    reportRelation: '22000000-0000-4000-8000-000000000033',
    relatedDocument: '62000000-0000-4000-8000-000000000101',
  },
  '00000000-0000-4000-8000-000000000201': {
    head: '23000000-0000-4000-8000-000000000001',
    executive: '23000000-0000-4000-8000-000000000002',
    services: '23000000-0000-4000-8000-000000000003',
    specialist: '23000000-0000-4000-8000-000000000004',
    council: '23000000-0000-4000-8000-000000000005',
    deputy: '23000000-0000-4000-8000-000000000006',
    formerDeputy: '23000000-0000-4000-8000-000000000007',
    inactive: '23000000-0000-4000-8000-000000000008',
    headTerm: '23000000-0000-4000-8000-000000000011',
    deputyTerm: '23000000-0000-4000-8000-000000000012',
    formerDeputyTerm: '23000000-0000-4000-8000-000000000013',
    party: '23000000-0000-4000-8000-000000000021',
    commission: '23000000-0000-4000-8000-000000000022',
    photoObject: '3a300000-0000-4000-8000-000000000001',
    fileObject: '3a300000-0000-4000-8000-000000000002',
    reportObject: '3a300000-0000-4000-8000-000000000003',
    fileRelation: '23000000-0000-4000-8000-000000000032',
    reportRelation: '23000000-0000-4000-8000-000000000033',
    relatedDocument: '63000000-0000-4000-8000-000000000101',
  },
} as const satisfies Readonly<Record<string, FixtureIds>>

export type CommunityStructureTestFixture = {
  readonly municipalityId: string
  readonly units: readonly StoredCommunityStructureUnit[]
  readonly parties: readonly CommunityStructureDictionary[]
  readonly commissions: readonly CommunityStructureDictionary[]
  readonly storedObjects: readonly (CommunityStructureStoredObjectSeed & {
    readonly objectKey: string
    readonly sha256: string
  })[]
}

const common = (
  id: string,
  seededAt: Date,
  parentId: string | null,
  sortOrder: number,
) => ({
  id,
  status: 'active' as const,
  displayInStructure: true,
  sortOrder,
  parentId,
  phones: [],
  emails: [],
  websites: [],
  address: null,
  addressData: null,
  schedule: [],
  photo: null,
  files: [],
  reports: [],
  relatedDocumentIds: [],
  createdAt: seededAt.toISOString(),
  updatedAt: seededAt.toISOString(),
})

const electedTerm = (term: StoredElectedTerm): StoredElectedTerm => ({
  ...term,
  districtAddresses: [...term.districtAddresses],
})

const buildUnits = (
  ids: FixtureIds,
  municipalityName: string,
  seededAt: Date,
  storedObjects: readonly CommunityStructureStoredObjectSeed[],
): readonly StoredCommunityStructureUnit[] => {
  const object = (id: string) => {
    const value = storedObjects.find((candidate) => candidate.id === id)
    if (!value) throw new Error(`Missing Community Structure object ${id}`)
    return {
      id: value.id,
      originalName: value.originalName,
      mediaType: value.mediaType,
      sizeBytes: value.sizeBytes,
      downloadUrl: value.downloadUrl,
      imageUrl: value.imageUrl,
    }
  }
  const head: StoredPerson = {
    ...common(ids.head, seededAt, null, 10),
    kind: 'person',
    slug: 'holova-vyhadanoi-hromady',
    familyName: 'Прикладенко',
    givenName: 'Олена',
    patronymic: 'Тестівна',
    position: `Голова — ${municipalityName}`,
    officeStatus: 'current',
    departedOn: null,
    displayAfterDeparture: false,
    education: 'Вигадана освіта для перевірки відображення.',
    birthDate: null,
    showBirthDate: false,
    activities: [
      {
        title: 'Тестова діяльність',
        description:
          'Керує лише вигаданими процесами в ізольованому тестовому середовищі.',
      },
    ],
    authorities: [
      'Представляє виключно вигадану громаду у тестових сценаріях.',
    ],
    phones: ['+380 00 000 20 01'],
    emails: ['head@example.test'],
    electedTerms: [
      electedTerm({
        id: ids.headTerm,
        role: 'community-head',
        title: 'Голова громади',
        officeStatus: 'current',
        startsOn: '2025-01-01',
        endsOn: null,
        displayAfterEnd: false,
        convocation: null,
        districtNumber: null,
        districtAddresses: [],
        partyId: null,
        commissionId: null,
      }),
    ],
    photo: object(ids.photoObject),
    files: [
      {
        id: ids.fileRelation,
        object: object(ids.fileObject),
        title: 'Біографічна довідка',
        sortOrder: 0,
      },
    ],
    relatedDocumentIds: [ids.relatedDocument],
  }

  const executive: StoredDepartment = {
    ...common(ids.executive, seededAt, ids.head, 20),
    kind: 'department',
    slug: 'vykonavchyi-komitet',
    title: 'Вигаданий виконавчий комітет',
    description:
      'Тестовий структурний підрозділ без зв’язку з реальною установою.',
    staffLabel: 'Посадові особи',
    edrpou: '00000000',
    managerId: ids.head,
    address: 'вул. Прикладна, 1, неіснуючий населений пункт',
    schedule: [{ label: 'Пн–Пт', hours: '09:00–17:00' }],
    reports: [
      {
        id: ids.reportRelation,
        object: object(ids.reportObject),
        title: 'Тестовий річний звіт',
        sortOrder: 0,
      },
    ],
  }

  const services: StoredDepartment = {
    ...common(ids.services, seededAt, ids.executive, 30),
    kind: 'department',
    slug: 'viddil-testovykh-posluh',
    title: 'Відділ тестових послуг',
    description:
      'Опрацьовує тільки автоматизовані тестові звернення та довідки.',
    staffLabel: 'Тестові спеціалісти',
    edrpou: null,
    managerId: ids.specialist,
    phones: ['+380 00 000 20 02'],
    emails: ['services@example.test'],
  }

  const specialist: StoredPerson = {
    ...common(ids.specialist, seededAt, ids.services, 40),
    kind: 'person',
    slug: 'spetsialist-testovykh-posluh',
    familyName: 'Даних',
    givenName: 'Марко',
    patronymic: null,
    position: 'Начальник відділу тестових послуг',
    officeStatus: 'current',
    departedOn: null,
    displayAfterDeparture: false,
    education: null,
    birthDate: null,
    showBirthDate: false,
    activities: [],
    authorities: ['Перевіряє повторюваність тестових сценаріїв.'],
    phones: ['+380 00 000 20 03'],
    emails: ['specialist@example.test'],
    electedTerms: [],
  }

  const council: StoredDepartment = {
    ...common(ids.council, seededAt, ids.head, 50),
    kind: 'department',
    slug: 'deputatskyi-korpus',
    title: 'Вигаданий депутатський корпус',
    description:
      'Тестова група для перевірки скликань, округів та завершених каденцій.',
    staffLabel: 'Депутати',
    edrpou: null,
    managerId: ids.head,
  }

  const deputy: StoredPerson = {
    ...common(ids.deputy, seededAt, ids.council, 60),
    kind: 'person',
    slug: 'deputatka-testovoho-okruhu',
    familyName: 'Модельна',
    givenName: 'Ірина',
    patronymic: 'Данилівна',
    position: 'Депутатка вигаданого округу',
    officeStatus: 'current',
    departedOn: null,
    displayAfterDeparture: false,
    education: null,
    birthDate: null,
    showBirthDate: false,
    activities: [],
    authorities: [],
    electedTerms: [
      electedTerm({
        id: ids.deputyTerm,
        role: 'deputy',
        title: 'Депутатка громади',
        officeStatus: 'current',
        startsOn: '2025-01-01',
        endsOn: null,
        displayAfterEnd: false,
        convocation: 'I тестове скликання',
        districtNumber: 7,
        districtAddresses: ['вул. Макетна, 7'],
        partyId: ids.party,
        commissionId: ids.commission,
      }),
    ],
  }

  const formerDeputy: StoredPerson = {
    ...common(ids.formerDeputy, seededAt, ids.council, 70),
    kind: 'person',
    slug: 'zavershena-testova-kadentsiia',
    familyName: 'Архівна',
    givenName: 'Софія',
    patronymic: null,
    position: 'Депутатка попереднього тестового скликання',
    officeStatus: 'former',
    departedOn: '2024-12-31',
    displayAfterDeparture: true,
    education: null,
    birthDate: null,
    showBirthDate: false,
    activities: [],
    authorities: [],
    electedTerms: [
      electedTerm({
        id: ids.formerDeputyTerm,
        role: 'deputy',
        title: 'Депутатка громади',
        officeStatus: 'former',
        startsOn: '2020-01-01',
        endsOn: '2024-12-31',
        displayAfterEnd: true,
        convocation: 'Архівне тестове скликання',
        districtNumber: 3,
        districtAddresses: ['вул. Архівна, 3'],
        partyId: null,
        commissionId: null,
      }),
    ],
  }

  const inactive: StoredDepartment = {
    ...common(ids.inactive, seededAt, ids.executive, 90),
    kind: 'department',
    slug: 'neaktyvnyi-testovyi-pidrozdil',
    status: 'inactive',
    displayInStructure: false,
    title: 'Неактивний тестовий підрозділ',
    description: null,
    staffLabel: null,
    edrpou: null,
    managerId: null,
  }

  return [
    head,
    executive,
    services,
    specialist,
    council,
    deputy,
    formerDeputy,
    inactive,
  ]
}

/**
 * Every municipality gets the same scenario shape with tenant-unique stable
 * UUIDs. Rerunning the fleet seeder can replace these rows without growth.
 */
export const createCommunityStructureTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): CommunityStructureTestFixture => {
  const ids =
    fixtureIdsByMunicipality[
      municipalityId as keyof typeof fixtureIdsByMunicipality
    ]
  if (!ids) {
    throw new Error(
      `No Community Structure test fixture is defined for ${municipalityId}`,
    )
  }
  const timestamp = seededAt.toISOString()
  const objectFixture = (
    id: string,
    originalName: string,
    mediaType: string,
    extension: string,
    sizeBytes: number,
  ) => {
    const identity = normalizeDeterministicTestObjectIdentity({
      objectId: id,
      ownerFeature: 'community-structure',
      originalName,
      mediaType,
      sizeBytes,
    })
    return {
      id,
      municipalityId,
      ownerFeature: 'community-structure',
      objectKey: `originals/${municipalityId}/community-structure/${id}.${extension}`,
      originalName,
      mediaType,
      sizeBytes: identity.sizeBytes,
      sha256: deterministicTestObjectSha256(identity),
      state: 'ready' as const,
      downloadUrl: `https://objects.example.test/${id}`,
      imageUrl: mediaType.startsWith('image/')
        ? `https://images.example.test/${id}`
        : null,
    }
  }
  const storedObjects = [
    objectFixture(
      ids.photoObject,
      'голова-тестової-громади.jpg',
      'image/jpeg',
      'jpg',
      6_000,
    ),
    objectFixture(
      ids.fileObject,
      'біографічна-довідка.pdf',
      'application/pdf',
      'pdf',
      1_024,
    ),
    objectFixture(
      ids.reportObject,
      'річний-звіт.pdf',
      'application/pdf',
      'pdf',
      1_536,
    ),
  ]
  return {
    municipalityId,
    parties: [
      {
        id: ids.party,
        title: 'Вигадана тестова партія',
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    commissions: [
      {
        id: ids.commission,
        title: 'Комісія з тестових даних',
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    storedObjects,
    units: buildUnits(ids, municipalityName, seededAt, storedObjects),
  }
}
